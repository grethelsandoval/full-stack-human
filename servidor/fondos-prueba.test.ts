// Fondos de prueba en testnet: Friendbot, 1.000 USDC y un pedido por minuto.
import { onTestFinished, describe, expect, it, vi } from "vitest";
import { crearEntorno, type Entorno } from "../pruebas/entorno.ts";
import { crearPersona } from "../pruebas/semillas.ts";
import type { Activo } from "./comun/red-stellar.ts";
import { redSimulada } from "./comun/red-stellar.ts";
import type { Identidad } from "./comun/tipos.ts";
import { usarRed } from "./fondos-prueba.rutas.ts";

const AHORA = "2026-12-17T12:00:00.000Z";
const EMISOR = "GEMISORPUBLICOPRUEBA117";
const CLAVE = "CLAVE-SECRETA-EMISOR-PRUEBA-117";
const BILLETERA = "GBUILDERPUBLICOPRUEBA117";
const ACTIVO: Activo = { codigo: "USDC", emisor: EMISOR };
const MINUTO = 60_000;

interface Opciones {
  red?: string;
  emisor?: string | null;
  clave?: string | null;
  /** Sin fila en `cuentas_pollar`. */
  sinFila?: boolean;
  /** Fila con billetera nula. */
  sinBilletera?: boolean;
  /** La cuenta del builder ya existe en la red simulada. */
  conCuenta?: boolean;
  /** La cuenta ya tiene línea de USDC. Implica que existe. */
  conLinea?: boolean;
}

function aplicarEntorno(opciones: Opciones) {
  const previo = {
    red: process.env.STELLAR_RED,
    emisor: process.env.FSH_USDC_EMISOR,
    clave: process.env.FSH_USDC_EMISOR_CLAVE,
  };
  const poner = (nombre: string, valor: string | undefined) => {
    if (valor === undefined) delete process.env[nombre];
    else process.env[nombre] = valor;
  };
  poner("STELLAR_RED", opciones.red ?? "testnet");
  poner(
    "FSH_USDC_EMISOR",
    opciones.emisor === null ? undefined : (opciones.emisor ?? EMISOR),
  );
  poner(
    "FSH_USDC_EMISOR_CLAVE",
    opciones.clave === null ? undefined : (opciones.clave ?? CLAVE),
  );
  return () => {
    poner("STELLAR_RED", previo.red);
    poner("FSH_USDC_EMISOR", previo.emisor);
    poner("FSH_USDC_EMISOR_CLAVE", previo.clave);
  };
}

async function preparar(opciones: Opciones = {}) {
  const restaurar = aplicarEntorno(opciones);
  const red = redSimulada();
  usarRed(red);
  await red.financiarConFriendbot(EMISOR);
  if (opciones.conCuenta || opciones.conLinea) {
    await red.financiarConFriendbot(BILLETERA);
  }
  if (opciones.conLinea) red.abrirLinea(BILLETERA, ACTIVO);

  let base: Entorno;
  try {
    base = await crearEntorno({ ahora: AHORA });
  } catch (error) {
    usarRed(null);
    restaurar();
    throw error;
  }
  onTestFinished(async () => {
    usarRed(null);
    restaurar();
    await base.cerrar();
  });

  const persona = await crearPersona(base.contexto.db);
  if (!opciones.sinFila) {
    await base.contexto.db.consultar(
      `insert into cuentas_pollar (pollar_id, persona_id, billetera, actualizada_en)
       values ($1, $2, $3, $4)`,
      [
        `pollar-${persona.id}`,
        persona.id,
        opciones.sinBilletera ? null : BILLETERA,
        AHORA,
      ],
    );
  }
  const identidad: Identidad = {
    id: persona.id,
    correo: persona.correo ?? "builder@ejemplo.com",
    rol: "builder",
  };
  const entorno = base.como(identidad);
  return {
    red,
    entorno,
    pedir: () => entorno.pedir("POST", "/api/fondos-prueba"),
  };
}

function sinClave(cuerpo: unknown) {
  expect(JSON.stringify(cuerpo)).not.toContain(CLAVE);
}

describe("fondos de prueba en testnet", () => {
  it("financia con Friendbot una cuenta que no existe y, ya con línea, envía 1.000", async () => {
    const p = await preparar();
    const primero = await p.pedir();
    expect(primero.estado).toBe(409);
    expect(primero.cuerpo.error.codigo).toBe("sin_linea");
    expect(await p.red.existe(BILLETERA)).toBe(true);
    expect(p.red.saldo(BILLETERA, ACTIVO)).toBe(0);
    sinClave(primero.cuerpo);

    p.red.abrirLinea(BILLETERA, ACTIVO);
    const segundo = await p.pedir();
    expect(segundo.estado).toBe(200);
    expect(segundo.cuerpo.monto).toBe(1000);
    expect(p.red.saldo(BILLETERA, ACTIVO)).toBe(1000);
    sinClave(segundo.cuerpo);
  });

  it("envía 1.000 si la cuenta ya tiene línea", async () => {
    const p = await preparar({ conLinea: true });
    const respuesta = await p.pedir();
    expect(respuesta.estado).toBe(200);
    expect(respuesta.cuerpo.monto).toBe(1000);
    expect(p.red.saldo(BILLETERA, ACTIVO)).toBe(1000);
    sinClave(respuesta.cuerpo);
  });

  it("responde 409 sin_linea y no envía nada si la cuenta no tiene línea", async () => {
    const p = await preparar({ conCuenta: true });
    const respuesta = await p.pedir();
    expect(respuesta.estado).toBe(409);
    expect(respuesta.cuerpo.error.codigo).toBe("sin_linea");
    expect(await p.red.existe(BILLETERA)).toBe(true);
    expect(p.red.saldo(BILLETERA, ACTIVO)).toBe(0);
    sinClave(respuesta.cuerpo);
  });

  it("rechaza otro pedido antes de 60 segundos y a los 60 exactos vuelve a aceptar", async () => {
    const p = await preparar({ conLinea: true });
    const primero = await p.pedir();
    expect(primero.estado).toBe(200);
    sinClave(primero.cuerpo);

    const seguido = await p.pedir();
    expect(seguido.estado).toBe(429);
    expect(seguido.cuerpo.error.segundos).toBe(60);
    expect(p.red.saldo(BILLETERA, ACTIVO)).toBe(1000);
    sinClave(seguido.cuerpo);

    p.entorno.avanzar(MINUTO - 1_000);
    const casi = await p.pedir();
    expect(casi.estado).toBe(429);
    expect(casi.cuerpo.error.segundos).toBe(1);
    expect(p.red.saldo(BILLETERA, ACTIVO)).toBe(1000);
    sinClave(casi.cuerpo);

    p.entorno.avanzar(1_000);
    const otra = await p.pedir();
    expect(otra.estado).toBe(200);
    expect(p.red.saldo(BILLETERA, ACTIVO)).toBe(2000);
    sinClave(otra.cuerpo);
  });

  it("responde 404 si la red no es testnet o falta el emisor", async () => {
    const p = await preparar();
    process.env.STELLAR_RED = "public";
    const publica = await p.pedir();
    expect(publica.estado).toBe(404);
    expect(p.red.saldo(BILLETERA, ACTIVO)).toBe(0);
    sinClave(publica.cuerpo);

    process.env.STELLAR_RED = "testnet";
    delete process.env.FSH_USDC_EMISOR;
    const sinEmisor = await p.pedir();
    expect(sinEmisor.estado).toBe(404);
    sinClave(sinEmisor.cuerpo);

    process.env.FSH_USDC_EMISOR = EMISOR;
    delete process.env.FSH_USDC_EMISOR_CLAVE;
    const sinClaveEmisor = await p.pedir();
    expect(sinClaveEmisor.estado).toBe(404);
    sinClave(sinClaveEmisor.cuerpo);

    process.env.FSH_USDC_EMISOR_CLAVE = "   ";
    const claveVacia = await p.pedir();
    expect(claveVacia.estado).toBe(404);
    sinClave(claveVacia.cuerpo);
  });

  it("responde 409 si no hay billetera", async () => {
    const sinFila = await preparar({ sinFila: true });
    const vacia = await sinFila.pedir();
    expect(vacia.estado).toBe(409);
    expect(vacia.cuerpo.error.codigo).toBe("sin_billetera");
    expect(await sinFila.red.existe(BILLETERA)).toBe(false);
    sinClave(vacia.cuerpo);

    const nula = await preparar({ sinBilletera: true });
    const respuesta = await nula.pedir();
    expect(respuesta.estado).toBe(409);
    expect(respuesta.cuerpo.error.codigo).toBe("sin_billetera");
    expect(await nula.red.existe(BILLETERA)).toBe(false);
    expect(nula.red.saldo(BILLETERA, ACTIVO)).toBe(0);
    sinClave(respuesta.cuerpo);
  });

  it("no devuelve ni registra la clave del emisor si el envío falla", async () => {
    const p = await preparar({ conLinea: true });
    const enviar = p.red.enviar.bind(p.red);
    p.red.enviar = async (envio) => {
      await enviar(envio);
      throw new Error(`fallo con ${CLAVE}`);
    };
    const registrados: unknown[] = [];
    const espia = vi.spyOn(console, "error").mockImplementation((...datos) => {
      registrados.push(datos);
    });
    try {
      const respuesta = await p.pedir();
      expect(respuesta.estado).toBe(500);
      sinClave(respuesta.cuerpo);
      expect(JSON.stringify(registrados)).not.toContain(CLAVE);
    } finally {
      espia.mockRestore();
    }
  });
});
