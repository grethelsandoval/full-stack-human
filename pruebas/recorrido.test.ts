// End-to-end walk of the four parts, with both servers in memory.
// A builder can hold only one open session: the next one is booked once
// the previous session is confirmed or released without a reply.
import {
  createLocalJWKSet,
  exportJWK,
  exportPKCS8,
  exportSPKI,
  generateKeyPair,
  SignJWT,
} from "jose";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { VARIABLE_PRIVADA, VARIABLE_PUBLICA } from "../compartido/pase.ts";
import {
  crearEntorno as crearEntornoPacientes,
  profesional as sesionDePacientes,
  type Entorno as EntornoPacientes,
} from "../pacientes/pruebas/entorno.ts";
import { crearClienteCheck } from "../src/cliente/check.ts";
import { CHECK_VERSION } from "../src/dapp/humanStackCheck.ts";
import { VARIABLE_ORIGEN } from "../pacientes/servidor/check.rutas.ts";
import { crearEntorno, type Entorno, type Respuesta } from "./entorno.ts";
import {
  identificar,
  rolDe,
  verificarToken,
} from "../servidor/comun/identidad.ts";
import { crearEnrutador } from "../servidor/comun/rutas.ts";
import type { Db } from "../servidor/comun/db.ts";
import { rutas } from "../servidor/modulos.ts";
import { consultarEstadoPruebas } from "../servidor/pacientes-enlace.ts";

const INICIO = "2026-12-17T12:00:00.000Z";
const URL_APP = "https://app.ejemplo.com";
const URL_PACIENTES = "https://pacientes.ejemplo.com";
const CLAVE_APP = "clave-de-prueba-app-a-pacientes-0001";
const CLAVE_PACIENTES = "clave-de-prueba-pacientes-a-app-0003";
const CLAVE_TRABAJOS = "clave-de-prueba-trabajos-00000001";
const EMISOR = "https://proyecto.ejemplo.com/auth/v1";
const NOTA = "Seguimiento de la sesion de ejemplo.";
const RESPUESTAS = [5, 1, 4, 2, 3, 3, 2, 4, 1, 5];
const MINUTO = 60_000;
const HORA = 60 * MINUTO;

const ID_ADMIN = "00000000-0000-4000-8000-0000000000a1";
const ID_PROFESIONAL = "00000000-0000-4000-8000-0000000000c1";
const ID_UNO = "00000000-0000-4000-8000-0000000000b1";
const ID_DOS = "00000000-0000-4000-8000-0000000000b2";
const ID_TRES = "00000000-0000-4000-8000-0000000000b3";

const PRECIO_BOB = 15_000;
const PRECIO_ARS = 1_500_000;
const PAGO_PROFESIONAL = 10_000;

/** PNG de 1×1, el mismo de las pruebas de perfil. */
const PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

const PERFIL = {
  nombre: "Profesional 1",
  biografia: "Acompaño a builders en sesiones individuales.",
  idiomas: ["Español"],
  foto: { nombre: "foto.png", contenido: PNG },
};

const MODULO = {
  nombre: "Modulo de tres sesiones",
  sesiones: 3,
  minutos: 50,
  capa: "runtime" as const,
  descripcion: "Tres sesiones individuales de ejemplo.",
  pautas: "Sesion 1. Llegar a tiempo.",
  enviar: true,
};

/** Hora local de La Paz (UTC−4 en diciembre) escrita en UTC. */
function enLaPaz(dia: string, hora: number): string {
  const [anio, mes, d] = dia.split("-").map(Number);
  return new Date(Date.UTC(anio, mes - 1, d, hora + 4, 0, 0)).toISOString();
}

function mas(iso: string, ms: number): string {
  return new Date(Date.parse(iso) + ms).toISOString();
}

interface VistaPrecios {
  monedas: {
    moneda: string;
    centavos: number | null;
    activa: boolean;
    actualizadoEn: string | null;
  }[];
  profesional: { centavos: number | null; actualizadoEn: string | null };
}

interface Cubeta {
  pagado: number;
  liberado: number;
  protegido: number;
  devuelto: number;
}

interface Cobros {
  disponible: number;
  porLiberar: number;
  congelado: number;
}

interface Vistos {
  precioAntes: number;
  precioDespues: number;
  horarioAbierto: boolean;
  horarioCerrado: boolean;
  nombreAntes: string | null;
  nombreDespues: string | null;
  cobros: Cobros;
}

interface Cierre {
  publicado: string;
  certificado: string;
  pagoArs: string;
  abandono: string;
  nota: string;
  rolTrasBaja: string;
}

interface Mundo {
  app: Entorno;
  pacientes: EntornoPacientes;
  uno: Entorno;
  vistos: Vistos;
  cierre: Cierre;
}

function dato(respuesta: Respuesta, estado: number) {
  expect(respuesta.estado, JSON.stringify(respuesta.cuerpo)).toBe(estado);
  return respuesta.cuerpo;
}

async function volcar(db: Db): Promise<string> {
  const tablas = await db.consultar<{ tabla: string }>(
    `select table_name as tabla from information_schema.tables
      where table_schema = 'public' and table_type = 'BASE TABLE'
      order by 1`,
  );
  const trozos: string[] = [];
  for (const { tabla } of tablas) {
    const filas = await db.consultar<Record<string, unknown>>(
      `select * from ${tabla}`,
    );
    trozos.push(JSON.stringify(filas));
  }
  return trozos.join("\n");
}

describe("recorrido completo de las cuatro partes", () => {
  let mundo: Mundo;

  beforeAll(async () => {
    const par = await generateKeyPair("ES256", { extractable: true });
    vi.stubEnv(VARIABLE_PRIVADA, await exportPKCS8(par.privateKey));
    vi.stubEnv(VARIABLE_PUBLICA, await exportSPKI(par.publicKey));
    vi.stubEnv(VARIABLE_ORIGEN, URL_APP);
    vi.stubEnv("FSH_FIRMA_APP_A_PACIENTES", CLAVE_APP);
    vi.stubEnv("FSH_FIRMA_PACIENTES_A_APP", CLAVE_PACIENTES);
    vi.stubEnv("FSH_URL_PACIENTES", URL_PACIENTES);
    vi.stubEnv("FSH_URL_APP", URL_APP);
    vi.stubEnv("FSH_CLAVE_TRABAJOS", CLAVE_TRABAJOS);

    const app = await crearEntorno({ ahora: INICIO });
    const pacientes = await crearEntornoPacientes({ ahora: INICIO });
    vi.stubGlobal("fetch", (async (input: RequestInfo | URL, init?: RequestInit) => {
      const solicitud = new Request(input, init);
      const origen = new URL(solicitud.url).origin;
      if (origen === URL_APP) return app.atender(solicitud);
      if (origen === URL_PACIENTES) return pacientes.atender(solicitud);
      return new Response(null, { status: 502 });
    }) as typeof fetch);

    let marca = Date.parse(INICIO);
    const irA = (iso: string) => {
      const destino = Date.parse(iso);
      const delta = destino - marca;
      if (delta < 0) throw new Error(`El reloj no retrocede: ${iso}`);
      app.avanzar(delta);
      pacientes.avanzar(delta);
      marca = destino;
    };

    const sincronizar = async () => {
      const cabeceras = { authorization: `Bearer ${CLAVE_TRABAJOS}` };
      const deLaApp = dato(await app.pedir("POST", "/api/trabajos", {}, cabeceras), 200);
      const delSitio = dato(
        await pacientes.pedir("POST", "/api/trabajos", {}, cabeceras),
        200,
      );
      const fallos = [...deLaApp, ...delSitio].filter(
        (informe: { resultado: string }) => informe.resultado === "fallo",
      );
      expect(fallos).toEqual([]);
    };

    const db = app.contexto.db;
    await db.consultar(
      "insert into administradores (correo, agregado_en) values ($1, $2)",
      ["admin@ejemplo.com", new Date(INICIO)],
    );
    const admin = app.como(
      await rolDe(db, { id: ID_ADMIN, correo: "admin@ejemplo.com" }),
    );

    const alta = dato(
      await admin.pedir("POST", "/api/admin/profesionales", {
        correo: "profesional1@ejemplo.com",
      }),
      200,
    );
    const profesionalId = alta.id as string;
    const profesional = app.como(
      await rolDe(db, {
        id: ID_PROFESIONAL,
        correo: "profesional1@ejemplo.com",
      }),
    );
    expect(profesional.contexto.identidad?.rol).toBe("profesional");
    dato(await profesional.pedir("PUT", "/api/profesional/perfil", PERFIL), 200);
    await sincronizar();

    const leerPrecios = async () =>
      dato(await admin.pedir("GET", "/api/admin/precios"), 200) as VistaPrecios;
    const vistoDe = (vista: VistaPrecios, moneda: string) => {
      const fila = vista.monedas.find((item) => item.moneda === moneda);
      if (!fila) throw new Error(`Sin moneda ${moneda}`);
      return {
        centavos: fila.centavos,
        activa: fila.activa,
        actualizadoEn: fila.actualizadoEn,
      };
    };
    const ponerPrecio = async (moneda: string, texto: string) => {
      const vista = await leerPrecios();
      dato(
        await admin.pedir("POST", `/api/admin/precios/${moneda}`, {
          texto,
          visto: vistoDe(vista, moneda),
        }),
        200,
      );
    };
    const activar = async (moneda: string) => {
      const vista = await leerPrecios();
      dato(
        await admin.pedir("POST", `/api/admin/precios/${moneda}/activa`, {
          activa: true,
          visto: vistoDe(vista, moneda),
        }),
        200,
      );
    };

    await ponerPrecio("BOB", "100");
    await activar("BOB");
    const creado = dato(
      await profesional.pedir("POST", "/api/profesional/modulos", MODULO),
      200,
    );
    expect(creado.estado).toBe("en_revision");
    const moduloId = creado.moduloId as string;
    const publicado = dato(
      await admin.pedir(
        "POST",
        `/api/admin/modulos/versiones/${creado.id}/publicar`,
      ),
      200,
    );

    const entrar = async (id: string, correo: string, nombre: string) => {
      const identidad = await rolDe(db, { id, correo });
      expect(identidad.rol).toBe("builder");
      const quien = app.como(identidad);
      dato(
        await quien.pedir("POST", "/api/yo/primer-acceso", {
          nombre,
          profesion: "Desarrolladora",
          edad: 30,
          versionTerminos: "2026-12",
        }),
        200,
      );
      return quien;
    };

    const uno = await entrar(ID_UNO, "builder.uno@ejemplo.com", "Builder Provisional");
    const preciosAntes = dato(
      await uno.pedir("GET", `/api/precios?modulo=${moduloId}`),
      200,
    );
    const bobAntes = preciosAntes.opciones.find(
      (opcion: { moneda: string }) => opcion.moneda === "BOB",
    );
    await ponerPrecio("BOB", "150");
    const preciosDespues = dato(
      await uno.pedir("GET", `/api/precios?modulo=${moduloId}`),
      200,
    );
    const bobDespues = preciosDespues.opciones.find(
      (opcion: { moneda: string }) => opcion.moneda === "BOB",
    );
    await ponerPrecio("ARS", "15000");
    await activar("ARS");
    const vistaProfesional = await leerPrecios();
    dato(
      await admin.pedir("POST", "/api/admin/precios/profesional", {
        texto: "100",
        visto: vistaProfesional.profesional,
      }),
      200,
    );

    const viernes = enLaPaz("2026-12-18", 10);
    dato(
      await profesional.pedir("PUT", "/api/profesional/casillas", {
        iniciaEn: viernes,
        abierta: true,
      }),
      200,
    );
    const conHorario = dato(
      await uno.pedir("GET", `/api/modulos/${moduloId}/horarios`),
      200,
    );
    dato(
      await profesional.pedir("PUT", "/api/profesional/casillas", {
        iniciaEn: viernes,
        abierta: false,
      }),
      200,
    );
    const sinHorario = dato(
      await uno.pedir("GET", `/api/modulos/${moduloId}/horarios`),
      200,
    );

    const horas = [
      enLaPaz("2026-12-21", 10),
      enLaPaz("2026-12-21", 14),
      enLaPaz("2026-12-21", 15),
      enLaPaz("2026-12-22", 10),
      enLaPaz("2026-12-22", 11),
      enLaPaz("2026-12-23", 10),
      enLaPaz("2026-12-23", 14),
      enLaPaz("2026-12-24", 10),
    ];
    for (const iniciaEn of horas) {
      dato(
        await profesional.pedir("PUT", "/api/profesional/casillas", {
          iniciaEn,
          abierta: true,
        }),
        200,
      );
    }

    const reservar = async (quien: Entorno, iniciaEn: string) => {
      const respuesta = dato(
        await quien.pedir("POST", "/api/reservas", { moduloId, iniciaEn }),
        201,
      );
      return respuesta.sesion as { id: string; numero: number; estado: string };
    };
    const pagar = async (
      quien: Entorno,
      sesionId: string,
      alcance: "sesion" | "completo",
      moneda: "BOB" | "ARS",
      clave: string,
    ) =>
      dato(
        await quien.pedir("POST", "/api/pagos", {
          clave,
          moneda,
          alcance,
          sesionId,
        }),
        200,
      );

    const catalogo = dato(await uno.pedir("GET", "/api/catalogo"), 200);
    expect(catalogo).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: moduloId, nombre: MODULO.nombre }),
      ]),
    );

    const cliente = crearClienteCheck({
      urlPacientes: URL_PACIENTES,
      cuenta: ID_UNO,
      pedirPase: async () => dato(await uno.pedir("POST", "/api/pase-check"), 200),
      fetch: async (url, opciones) => {
        const solicitud = new Request(url, opciones);
        const cabeceras = new Headers(solicitud.headers);
        cabeceras.set("origin", URL_APP);
        return pacientes.atender(new Request(solicitud, { headers: cabeceras }));
      },
      almacen: {
        getItem: () => null,
        setItem: () => undefined,
        removeItem: () => undefined,
      },
    });
    expect((await cliente.enviar(RESPUESTAS)).estado).toBe("guardado");
    await sincronizar();

    const dos = await entrar(ID_DOS, "builder.dos@ejemplo.com", "Builder Dos");
    const tres = await entrar(ID_TRES, "builder.tres@ejemplo.com", "Builder Tres");

    const deDos = await reservar(dos, enLaPaz("2026-12-21", 14));
    const pagoDos = await pagar(dos, deDos.id, "sesion", "ARS", "pago-ars-sesion-01");
    expect(pagoDos.pago).toMatchObject({
      moneda: "ARS",
      monto: PRECIO_ARS,
      estado: "protegido",
      alcance: "sesion",
    });
    const caso = dato(
      await dos.pedir("POST", "/api/casos", {
        sesionId: deDos.id,
        motivo: "falla_tecnica",
        comentario: "La sesion no pudo hacerse.",
      }),
      200,
    );
    const devuelto = dato(
      await admin.pedir("POST", `/api/admin/casos/${caso.id}/resolver`, {
        decision: "devolver",
        motivo: "Se devuelve el pago de la sesion.",
      }),
      200,
    );
    expect(devuelto.pagoEstado).toBe("devuelto");

    const s1 = await reservar(uno, enLaPaz("2026-12-21", 10));
    const pagoUno = await pagar(uno, s1.id, "completo", "BOB", "pago-bob-modulo-01");
    expect(pagoUno.pago).toMatchObject({
      moneda: "BOB",
      monto: PRECIO_BOB * 3,
      estado: "protegido",
      alcance: "completo",
    });
    const fichaAntes = dato(
      await profesional.pedir("GET", `/api/profesional/builders/${ID_UNO}`),
      200,
    );
    dato(
      await uno.pedir("PUT", "/api/yo", {
        nombre: "Builder Uno",
        profesion: "Desarrolladora",
        edad: 30,
      }),
      200,
    );
    const fichaDespues = dato(
      await profesional.pedir("GET", `/api/profesional/builders/${ID_UNO}`),
      200,
    );

    const deTres = await reservar(tres, enLaPaz("2026-12-21", 15));
    const pagoTres = await pagar(tres, deTres.id, "completo", "BOB", "pago-bob-modulo-02");
    expect(pagoTres.pago.monto).toBe(PRECIO_BOB * 3);

    const empezar = async (quien: Entorno, id: string, hora: string) => {
      irA(hora);
      const iniciada = dato(await quien.pedir("POST", `/api/sesiones/${id}/iniciar`), 200);
      expect(iniciada.estado).toBe("iniciada");
    };
    const faltar = async (quien: Entorno, id: string, hora: string) => {
      irA(mas(hora, 15 * MINUTO));
      return dato(await quien.pedir("POST", `/api/sesiones/${id}/falta`), 200);
    };

    await empezar(profesional, s1.id, enLaPaz("2026-12-21", 10));
    expect(
      (await uno.pedir("POST", `/api/sesiones/${s1.id}/confirmar`)).estado,
    ).toBe(200);

    const s2 = await reservar(uno, enLaPaz("2026-12-22", 10));
    await pagar(uno, s2.id, "completo", "BOB", "pago-bob-modulo-01b");
    await empezar(profesional, deTres.id, enLaPaz("2026-12-21", 15));
    expect(
      (await faltar(profesional, deTres.id, enLaPaz("2026-12-21", 15))).estado,
    ).toBe("falta");
    dato(
      await tres.pedir("POST", `/api/sesiones/${deTres.id}/reprogramar`, {
        iniciaEn: enLaPaz("2026-12-22", 11),
      }),
      200,
    );

    await empezar(profesional, s2.id, enLaPaz("2026-12-22", 10));
    expect(
      (await faltar(profesional, s2.id, enLaPaz("2026-12-22", 10))).estado,
    ).toBe("falta");
    dato(
      await uno.pedir("POST", `/api/sesiones/${s2.id}/reprogramar`, {
        iniciaEn: enLaPaz("2026-12-23", 10),
      }),
      200,
    );
    await empezar(profesional, deTres.id, enLaPaz("2026-12-22", 11));
    dato(await tres.pedir("POST", `/api/sesiones/${deTres.id}/confirmar`), 200);
    const segundaDeTres = await reservar(tres, enLaPaz("2026-12-23", 14));
    await pagar(tres, segundaDeTres.id, "completo", "BOB", "pago-bob-modulo-02b");

    await empezar(profesional, s2.id, enLaPaz("2026-12-23", 10));
    dato(await uno.pedir("POST", `/api/sesiones/${s2.id}/confirmar`), 200);
    const s3 = await reservar(uno, enLaPaz("2026-12-24", 10));
    await pagar(uno, s3.id, "completo", "BOB", "pago-bob-modulo-01c");

    await empezar(profesional, segundaDeTres.id, enLaPaz("2026-12-23", 14));
    expect(
      (await faltar(profesional, segundaDeTres.id, enLaPaz("2026-12-23", 14)))
        .estado,
    ).toBe("perdida");
    const [abandono] = await db.consultar<{ estado: string }>(
      `select i.estado from inscripciones i
        join sesiones s on s.inscripcion_id = i.id
       where s.id = $1`,
      [segundaDeTres.id],
    );
    expect(abandono.estado).toBe("abandonado");

    await empezar(profesional, s3.id, enLaPaz("2026-12-24", 10));
    expect(
      (await uno.pedir("POST", "/api/certificados", { moduloId })).estado,
    ).toBe(409);
    irA(mas(enLaPaz("2026-12-24", 10), 48 * HORA));
    await sincronizar();
    const [sinRespuesta] = await db.consultar<{ estado: string }>(
      "select estado from sesiones where id = $1",
      [s3.id],
    );
    expect(sinRespuesta.estado).toBe("sin_respuesta");
    const certificado = dato(
      await uno.pedir("POST", "/api/certificados", { moduloId }),
      200,
    );
    const enlace = new URL(certificado.enlace, URL_APP);
    const verificado = dato(
      await app.como(null).pedir(
        "GET",
        `/api/verificar/${enlace.pathname.split("/").pop()}?c=${enlace.searchParams.get("c")}`,
      ),
      200,
    );
    expect(verificado.estado).toBe("valido");
    expect(verificado.nombre).toBe("Builder Uno");

    await sincronizar();
    const enPacientes = pacientes.como(
      sesionDePacientes(profesionalId, "profesional1@ejemplo.com"),
    );
    const carpetas = dato(await enPacientes.pedir("GET", "/api/builders"), 200);
    expect(carpetas.builders.length).toBeGreaterThanOrEqual(3);
    const [codigoDeUno] = await db.consultar<{ codigo: string }>(
      "select codigo_paciente as codigo from personas where id = $1",
      [ID_UNO],
    );
    const carpeta = dato(
      await enPacientes.pedir("GET", `/api/carpeta/${codigoDeUno.codigo}`),
      200,
    );
    expect(carpeta.check.estado).toBe("completado");
    expect(carpeta.nombre).toBe("Builder Uno");
    const nota = dato(
      await enPacientes.pedir("POST", `/api/carpetas/${codigoDeUno.codigo}/notas`, {
        sesion_id: s1.id,
        texto: NOTA,
      }),
      200,
    );
    expect(nota.nota.texto).toBe(NOTA);

    const cobros = dato(
      await profesional.pedir("GET", "/api/profesional/cobros"),
      200,
    );
    const baja = await admin.pedir(
      "POST",
      `/api/admin/profesionales/${profesionalId}/baja`,
    );
    expect(baja.estado).toBe(204);
    await sincronizar();
    const rolBaja = await rolDe(db, {
      id: ID_PROFESIONAL,
      correo: "profesional1@ejemplo.com",
    });
    expect(rolBaja.rol).toBe("builder");
    expect(
      (await app.como(rolBaja).pedir("GET", "/api/profesional/perfil")).estado,
    ).toBe(403);

    mundo = {
      app,
      pacientes,
      uno,
      vistos: {
        precioAntes: bobAntes.precioPorSesion,
        precioDespues: bobDespues.precioPorSesion,
        horarioAbierto: (conHorario.horarios as string[]).includes(viernes),
        horarioCerrado: (sinHorario.horarios as string[]).includes(viernes),
        nombreAntes: fichaAntes.nombre,
        nombreDespues: fichaDespues.nombre,
        cobros,
      },
      cierre: {
        publicado: publicado.estado,
        certificado: verificado.estado,
        pagoArs: devuelto.pagoEstado,
        abandono: abandono.estado,
        nota: nota.nota.texto,
        rolTrasBaja: rolBaja.rol,
      },
    };
  }, 120_000);

  afterAll(async () => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    await mundo?.app.cerrar();
    await mundo?.pacientes.cerrar();
  });

  it("CP-N-26 · los mismos datos en las tres partes", () => {
    expect(mundo.vistos.precioAntes).toBe(10_000);
    expect(mundo.vistos.precioDespues).toBe(PRECIO_BOB);
    expect(mundo.vistos.horarioAbierto).toBe(true);
    expect(mundo.vistos.horarioCerrado).toBe(false);
    expect(mundo.vistos.nombreAntes).toBe("Builder Provisional");
    expect(mundo.vistos.nombreDespues).toBe("Builder Uno");
  });

  it("CP-M-04 · cada rol ve solo lo suyo", async () => {
    const { privateKey, publicKey } = await generateKeyPair("ES256", {
      extractable: true,
    });
    const publica = {
      ...(await exportJWK(publicKey)),
      kid: "recorrido",
      alg: "ES256",
    };
    const ahora = mundo.app.contexto.reloj();
    const token = await new SignJWT({
      email: "ajena@ejemplo.com",
      app_metadata: { provider: "google", providers: ["google"] },
      user_metadata: { email_verified: true },
    })
      .setProtectedHeader({ alg: "ES256", kid: "recorrido" })
      .setSubject(crypto.randomUUID())
      .setIssuer(EMISOR)
      .setAudience("authenticated")
      .setIssuedAt(Math.floor(ahora.getTime() / 1000) - 60)
      .setExpirationTime(Math.floor(ahora.getTime() / 1000) + 3600)
      .sign(privateKey);
    const atender = crearEnrutador(rutas, async (solicitud) => ({
      ...mundo.app.contexto,
      identidad: await identificar(
        mundo.app.contexto.db,
        solicitud,
        (token, hora) =>
          verificarToken(
            token,
            {
              claves: createLocalJWKSet({ keys: [publica] }),
              emisor: EMISOR,
              audiencia: "authenticated",
            },
            hora,
          ),
        mundo.app.contexto.reloj(),
      ),
    }));
    const pedir = async (camino: string) => {
      const respuesta = await atender(
        new Request(`https://app.ejemplo.com${camino}`, {
          headers: { authorization: `Bearer ${token}` },
        }),
      );
      const texto = await respuesta.text();
      return {
        estado: respuesta.status,
        cuerpo: texto === "" ? undefined : JSON.parse(texto),
      };
    };

    const yo = await pedir("/api/yo");
    expect(yo.estado).toBe(200);
    expect(yo.cuerpo).toMatchObject({ rol: "builder", profesional: null });
    for (const camino of [
      "/api/profesional/perfil",
      "/api/profesional/modulos",
      "/api/profesional/cobros",
      "/api/admin/profesionales",
      "/api/admin/precios",
      "/api/admin/metricas",
    ]) {
      const respuesta = await pedir(camino);
      expect(respuesta.estado, camino).toBe(403);
      const texto = JSON.stringify(respuesta.cuerpo);
      expect(texto).not.toContain("Profesional 1");
      expect(texto).not.toContain(PERFIL.biografia);
      expect(texto).not.toContain("profesional1@ejemplo.com");
    }
  });

  it("CP-Q-12 · solo información del paciente", async () => {
    const db = mundo.pacientes.contexto.db;
    const columnas = await db.consultar<{ tabla: string; columna: string }>(
      `select table_name as tabla, column_name as columna
         from information_schema.columns
        where table_schema = 'public'`,
    );
    const prohibido =
      /nombre|apellido|correo|mail|telefono|edad|direccion|pago|precio|monto|moneda|cobro|bs$|agenda|horario|reserva|inicia_en|minutos|casilla|certificado|inscripcion|modulo/;
    expect(
      columnas.filter(
        ({ tabla, columna }) =>
          prohibido.test(tabla) ||
          (prohibido.test(columna) &&
            !(tabla === "profesionales" && columna === "correo")),
      ),
    ).toEqual([]);
    const datos = await volcar(db);
    expect(datos).not.toContain("Builder Uno");
    expect(datos).not.toContain("Builder Dos");
    expect(datos).not.toContain("Builder Tres");
    expect(datos).not.toContain("Builder Provisional");
    expect(datos).not.toContain("Profesional 1");
    expect(datos).not.toContain("builder.uno@ejemplo.com");
    expect(datos).not.toContain("BOB");
    expect(datos).not.toContain("ARS");
    expect(datos).toContain(NOTA);
  });

  it("CP-Q-13 · la app solo sabe el estado y la fecha, y los totales cuadran", async () => {
    const db = mundo.app.contexto.db;
    const estados = await consultarEstadoPruebas(db, ID_UNO);
    expect(estados).toEqual([
      {
        prueba: "check",
        estado: "completado",
        fecha: expect.any(String),
      },
    ]);
    for (const estado of estados) {
      expect(["pendiente", "completado"]).toContain(estado.estado);
      expect(Object.keys(estado).sort()).toEqual(["estado", "fecha", "prueba"]);
    }
    const copia = dato(await mundo.uno.pedir("GET", "/api/yo/copia"), 200);
    expect(copia.pruebas.estados).toEqual([
      expect.objectContaining({ prueba: "check", estado: "completada" }),
    ]);
    for (const estado of copia.pruebas.estados) {
      expect(Object.keys(estado).sort()).toEqual([
        "completadaEn",
        "estado",
        "prueba",
      ]);
    }
    expect(JSON.stringify(copia)).not.toContain(NOTA);
    expect(JSON.stringify(copia)).not.toContain(CHECK_VERSION);
    expect(JSON.stringify(copia)).not.toContain(RESPUESTAS.join(","));

    const enLaApp = await volcar(db);
    expect(enLaApp).not.toContain(NOTA);
    expect(enLaApp).not.toContain(CHECK_VERSION);
    expect(enLaApp).not.toContain(RESPUESTAS.join(","));

    const pagos = await db.consultar<{
      moneda: string;
      monto: number;
      estado: string;
    }>(
      `select moneda, monto::int as monto, estado from pagos
        where estado <> 'creado'`,
    );
    const liberaciones = await db.consultar<{
      moneda: string;
      monto: number;
      motivo: string;
      profesional: number;
    }>(
      `select moneda, monto::int as monto, motivo,
              pago_profesional_bs::int as profesional
         from liberaciones where estado = 'liberada'`,
    );
    const cubetas = (moneda: string): Cubeta => {
      const pagado = pagos
        .filter((pago) => pago.moneda === moneda)
        .reduce((suma, pago) => suma + pago.monto, 0);
      const deLaMoneda = liberaciones.filter((fila) => fila.moneda === moneda);
      const devuelto = deLaMoneda
        .filter((fila) => fila.motivo.startsWith("devolver:"))
        .reduce((suma, fila) => suma + fila.monto, 0);
      const liberado = deLaMoneda
        .filter((fila) => !fila.motivo.startsWith("devolver:"))
        .reduce((suma, fila) => suma + fila.monto, 0);
      return {
        pagado,
        liberado,
        protegido: pagado - liberado - devuelto,
        devuelto,
      };
    };
    const bob = cubetas("BOB");
    const ars = cubetas("ARS");
    expect(bob).toEqual({
      pagado: PRECIO_BOB * 3 * 2,
      liberado: PRECIO_BOB * 3 * 2,
      protegido: 0,
      devuelto: 0,
    });
    expect(ars).toEqual({
      pagado: PRECIO_ARS,
      liberado: 0,
      protegido: 0,
      devuelto: PRECIO_ARS,
    });
    expect(bob.pagado).toBe(bob.liberado + bob.protegido + bob.devuelto);
    expect(ars.pagado).toBe(ars.liberado + ars.protegido + ars.devuelto);

    const metricas = dato(
      await mundo.app
        .como(
          await rolDe(db, { id: ID_ADMIN, correo: "admin@ejemplo.com" }),
        )
        .pedir("GET", "/api/admin/metricas"),
      200,
    );
    expect(metricas.dinero).toEqual({
      BOB: { protegido: bob.protegido, liberado: bob.liberado },
      ARS: { protegido: ars.protegido, liberado: ars.liberado },
      USDC: { protegido: 0, liberado: 0 },
    });
    expect(metricas.certificados).toBe(1);
    expect(metricas.modulosAbandonados).toBe(1);
    expect(mundo.cierre).toEqual({
      publicado: "publicada",
      certificado: "valido",
      pagoArs: "devuelto",
      abandono: "abandonado",
      nota: NOTA,
      rolTrasBaja: "builder",
    });

    const listas = await Promise.all(
      [ID_UNO, ID_DOS, ID_TRES].map(async (id) => {
        const [persona] = await db.consultar<{ correo: string }>(
          "select correo from personas where id = $1",
          [id],
        );
        const quien = mundo.app.como(
          await rolDe(db, { id, correo: persona.correo }),
        );
        return dato(await quien.pedir("GET", "/api/pagos"), 200).pagos as {
          moneda: string;
          monto: number;
          estado: string;
        }[];
      }),
    );
    const vistos = listas.flat();
    for (const moneda of ["BOB", "ARS"] as const) {
      const enLaLista = vistos
        .filter((pago) => pago.moneda === moneda && pago.estado !== "creado")
        .reduce((suma, pago) => suma + pago.monto, 0);
      expect(enLaLista).toBe(cubetas(moneda).pagado);
    }
    expect(vistos).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ moneda: "ARS", estado: "devuelto", monto: PRECIO_ARS }),
        expect.objectContaining({
          moneda: "BOB",
          estado: "liberado",
          monto: PRECIO_BOB * 3,
        }),
      ]),
    );

    const aFavor = liberaciones
      .filter((fila) => !fila.motivo.startsWith("devolver:"))
      .reduce((suma, fila) => suma + fila.profesional, 0);
    const cobros = mundo.vistos.cobros;
    expect(cobros.disponible).toBe(aFavor);
    expect(cobros.porLiberar).toBe(0);
    expect(cobros.congelado).toBe(0);
    expect(aFavor).toBe(PAGO_PROFESIONAL * 6);
  });
});
