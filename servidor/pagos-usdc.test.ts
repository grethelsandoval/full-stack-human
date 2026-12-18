// Pagar una sesión en USDC: queda creado hasta que el escrow se fondea.
import { onTestFinished, describe, expect, it } from "vitest";
import { crearEntorno, type Entorno } from "../pruebas/entorno.ts";
import {
  crearModuloPublicado,
  crearPersona,
  crearProfesional,
} from "../pruebas/semillas.ts";
import type { Identidad } from "./comun/tipos.ts";
import type { Persona, Profesional } from "./comun/tablas.ts";
import { trabajos } from "./pagos.rutas.ts";

const AHORA = "2026-12-17T12:00:00.000Z";
const HORA = 60 * 60 * 1000;
const LUNES_10 = "2026-12-21T14:00:00.000Z";
const LUNES_11 = "2026-12-21T15:00:00.000Z";
const LUNES_12 = "2026-12-21T16:00:00.000Z";

const PRECIO_USDC = 300;
const COMISION = 2.5;
const BILLETERA_BUILDER = "GBILLERATEST0000000000000000000001";
const BILLETERA_PROFESIONAL = "GPROFESIONALTEST000000000000000001";

const SIN_MONTO =
  "No se puede cobrar hasta que administración fije el monto de la profesional.";
const NO_DISPONIBLE = "Este pago no está disponible para esta sesión.";

interface PagoFila {
  id: string;
  monto: number;
  moneda: string;
  estado: string;
  alcance: string;
  sesion_id: string | null;
  pago_profesional_bs: number;
  persona_id: string | null;
  clave: string;
  escrow: string | null;
  referencia: string | null;
}

const identidadDe = (persona: Persona): Identidad => ({
  id: persona.id,
  correo: persona.correo ?? "builder@ejemplo.com",
  rol: "builder",
});

async function preparar() {
  const base = await crearEntorno({ ahora: AHORA });
  onTestFinished(() => base.cerrar());
  const db = base.contexto.db;
  const profesional = await crearProfesional(db);
  const version = await crearModuloPublicado(db, profesional.id);
  const persona = await crearPersona(db);
  const entorno = base.como(identidadDe(persona));

  await db.consultar(
    `insert into precios (moneda, monto, activa, actualizado_en)
     values ('USDC', $1, true, $2), ('BOB', 15000, true, $2)`,
    [PRECIO_USDC, AHORA],
  );
  await db.consultar(
    `insert into ajustes (pago_profesional_bs, comision_usdc_pct, actualizado_en)
     values (10000, $1, $2)`,
    [COMISION, AHORA],
  );
  for (const hora of [LUNES_10, LUNES_11, LUNES_12]) {
    await db.consultar(
      "insert into casillas (profesional_id, inicia_en) values ($1, $2)",
      [profesional.id, hora],
    );
  }
  await cuenta(db, persona.id, BILLETERA_BUILDER);
  await cuenta(db, profesional.persona_id!, BILLETERA_PROFESIONAL);

  const reservar = (e: Entorno, iniciaEn: string) =>
    e.pedir("POST", "/api/reservas", {
      moduloId: version.modulo_id,
      iniciaEn,
    });

  return { base, db, entorno, profesional, version, persona, reservar };
}

function cuenta(
  db: Entorno["contexto"]["db"],
  personaId: string,
  billetera: string | null,
) {
  return db.consultar(
    `insert into cuentas_pollar (pollar_id, persona_id, billetera, actualizada_en)
     values ($1, $2, $3, $4)`,
    [`pollar-${personaId}`, personaId, billetera, AHORA],
  );
}

async function pagosDe(db: Entorno["contexto"]["db"]) {
  return db.consultar<PagoFila>(
    `select id, monto, moneda, estado, alcance, sesion_id, pago_profesional_bs,
            persona_id, clave, escrow, referencia
     from pagos order by creado_en, clave`,
  );
}

function cobrarDe(base: Entorno) {
  return base.contexto.pasarela.operaciones.filter((o) => o.tipo === "cobrar");
}

function pagar(
  e: Entorno,
  sesionId: string,
  extra: Record<string, unknown> = {},
) {
  return e.pedir("POST", "/api/pagos", {
    clave: "intento-usdc-01",
    moneda: "USDC",
    alcance: "sesion",
    sesionId,
    ...extra,
  });
}

async function reservarYpagar(
  p: Awaited<ReturnType<typeof preparar>>,
  extra: Record<string, unknown> = {},
  hora = LUNES_10,
  quien: Entorno = p.entorno,
) {
  const reserva = await p.reservar(quien, hora);
  expect(reserva.estado).toBe(201);
  const sesionId = reserva.cuerpo.sesion.id as string;
  const pago = await pagar(quien, sesionId, extra);
  return { sesionId, pago };
}

async function otroBuilder(p: Awaited<ReturnType<typeof preparar>>) {
  const persona = await crearPersona(p.db);
  await cuenta(p.db, persona.id, `GBILLERA${persona.id.replace(/-/g, "").slice(0, 8)}`);
  return { persona, entorno: p.base.como(identidadDe(persona)) };
}

function profesionalDe(p: Awaited<ReturnType<typeof preparar>>, quien: Profesional) {
  return p.base.como({
    id: quien.persona_id!,
    correo: quien.correo,
    rol: "profesional",
    profesionalId: quien.id,
  });
}

describe("pagar una sesión en USDC", () => {
  it("queda creado con la transacción a firmar y, al fondearse, protegido", async () => {
    const p = await preparar();
    p.base.contexto.pasarela.programar("pendiente");
    const { sesionId, pago } = await reservarYpagar(p);

    expect(pago.estado).toBe(200);
    expect(pago.cuerpo.pago).toMatchObject({
      estado: "creado",
      moneda: "USDC",
      monto: PRECIO_USDC,
      alcance: "sesion",
      sesionId,
    });
    expect(pago.cuerpo.firmar).toEqual({
      xdr: "simulada:intento-usdc-01",
      red: "testnet",
    });
    expect(pago.cuerpo.sesion).toEqual({ id: sesionId, estado: "retenida" });
    expect(cobrarDe(p.base)).toEqual([
      expect.objectContaining({
        clave: "intento-usdc-01",
        monto: PRECIO_USDC,
        moneda: "USDC",
        pagador: BILLETERA_BUILDER,
        destino: BILLETERA_PROFESIONAL,
        comisionPct: COMISION,
        estado: "pendiente",
      }),
    ]);

    const [fila] = await pagosDe(p.db);
    expect(fila).toMatchObject({
      estado: "creado",
      pago_profesional_bs: 0,
      escrow: "sim_intento-usdc-01",
    });

    const repetido = await pagar(p.entorno, sesionId);
    expect(repetido.estado).toBe(200);
    expect(repetido.cuerpo.pago.id).toBe(pago.cuerpo.pago.id);
    expect(repetido.cuerpo.firmar).toEqual(pago.cuerpo.firmar);
    expect(await pagosDe(p.db)).toHaveLength(1);
    expect(cobrarDe(p.base)).toHaveLength(1);

    const otro = await otroBuilder(p);
    const ajeno = await otro.entorno.pedir("GET", `/api/pagos/${fila.id}`);
    expect(ajeno.estado).toBe(404);
    expect(JSON.stringify(ajeno.cuerpo)).not.toContain("simulada:intento-usdc-01");
    const listaAjena = await otro.entorno.pedir("GET", "/api/pagos");
    expect(JSON.stringify(listaAjena.cuerpo)).not.toContain("simulada:");

    p.base.contexto.pasarela.resolver("intento-usdc-01", "hecha");
    const detalle = await p.entorno.pedir("GET", `/api/pagos/${fila.id}`);
    expect(detalle.estado).toBe(200);
    expect(detalle.cuerpo.firmar).toBeUndefined();
    expect(detalle.cuerpo.pago).toMatchObject({
      id: fila.id,
      estado: "protegido",
      monto: PRECIO_USDC,
      moneda: "USDC",
    });
    expect(detalle.cuerpo.sesion).toEqual({ id: sesionId, estado: "reservada" });
    expect((await pagosDe(p.db))[0].pago_profesional_bs).toBe(0);
    expect(cobrarDe(p.base)).toHaveLength(1);
  });

  it("el módulo completo en USDC no se cobra", async () => {
    const p = await preparar();
    const { pago } = await reservarYpagar(p, {
      clave: "intento-usdc-completo",
      alcance: "completo",
    });
    expect(pago.estado).toBe(422);
    expect(pago.cuerpo.error.mensaje).toBe("Elige pagar por sesión.");
    expect(await pagosDe(p.db)).toEqual([]);
    expect(cobrarDe(p.base)).toEqual([]);
  });

  it("sin la billetera del builder o de la profesional no se cobra", async () => {
    const p = await preparar();
    await p.db.consultar(
      "update cuentas_pollar set billetera = null where persona_id = $1",
      [p.profesional.persona_id],
    );
    const reserva = await p.reservar(p.entorno, LUNES_10);
    expect(reserva.estado).toBe(201);
    const sesionId = reserva.cuerpo.sesion.id as string;

    const sinProfesional = await pagar(p.entorno, sesionId, {
      clave: "intento-usdc-sin-prof",
    });
    expect(sinProfesional.estado).toBe(409);
    expect(sinProfesional.cuerpo.error.mensaje).toBe(NO_DISPONIBLE);

    await p.db.consultar(
      "update cuentas_pollar set billetera = $2 where persona_id = $1",
      [p.profesional.persona_id, BILLETERA_PROFESIONAL],
    );
    await p.db.consultar(
      "update cuentas_pollar set billetera = null where persona_id = $1",
      [p.persona.id],
    );
    const sinBuilder = await pagar(p.entorno, sesionId, {
      clave: "intento-usdc-sin-builder",
    });
    expect(sinBuilder.estado).toBe(409);
    expect(sinBuilder.cuerpo.error.mensaje).toBe(NO_DISPONIBLE);
    expect(await pagosDe(p.db)).toEqual([]);
    expect(cobrarDe(p.base)).toEqual([]);
    const [sesion] = await p.db.consultar<{ estado: string }>(
      "select estado from sesiones where id = $1",
      [sesionId],
    );
    expect(sesion.estado).toBe("retenida");
  });

  it("sin la comisión responde el mismo aviso que sin el monto de la profesional", async () => {
    const p = await preparar();
    await p.db.consultar(
      "update ajustes set comision_usdc_pct = null",
    );
    const { pago } = await reservarYpagar(p, { clave: "intento-usdc-sin-comision" });
    expect(pago.estado).toBe(409);
    expect(pago.cuerpo.error).toEqual({
      codigo: "sin_monto_profesional",
      mensaje: SIN_MONTO,
    });
    expect(await pagosDe(p.db)).toEqual([]);
    expect(cobrarDe(p.base)).toEqual([]);
  });

  it("el trabajo protege los fondeados y devuelve los de más de 24 h, una sola vez", async () => {
    const p = await preparar();
    const trabajo = trabajos.find((t) => t.nombre === "revisar-pagos-usdc");
    expect(trabajo).toBeDefined();

    p.base.contexto.pasarela.programar("pendiente", "pendiente", "pendiente");
    const fondeado = await reservarYpagar(p, { clave: "usdc-fondeado" });
    const vencidoQuien = await otroBuilder(p);
    const vencido = await reservarYpagar(
      p,
      { clave: "usdc-vencido" },
      LUNES_11,
      vencidoQuien.entorno,
    );
    const recienteQuien = await otroBuilder(p);
    const reciente = await reservarYpagar(
      p,
      { clave: "usdc-reciente" },
      LUNES_12,
      recienteQuien.entorno,
    );
    expect(fondeado.pago.estado).toBe(200);
    expect(vencido.pago.estado).toBe(200);
    expect(reciente.pago.estado).toBe(200);

    p.base.contexto.pasarela.resolver("usdc-fondeado", "hecha");
    await p.db.consultar("update pagos set creado_en = $2 where clave = $1", [
      "usdc-vencido",
      new Date(Date.parse(AHORA) - 25 * HORA).toISOString(),
    ]);

    const movimientos = () =>
      p.base.contexto.pasarela.operaciones.filter(
        (o) => o.tipo === "liberar" || o.tipo === "devolver",
      );
    expect(movimientos()).toEqual([]);

    await trabajo!.ejecutar(p.base.contexto);
    await trabajo!.ejecutar(p.base.contexto);

    const filas = await pagosDe(p.db);
    expect(filas.find((f) => f.clave === "usdc-fondeado")).toMatchObject({
      estado: "protegido",
      pago_profesional_bs: 0,
    });
    expect(filas.find((f) => f.clave === "usdc-vencido")).toMatchObject({
      estado: "devuelto",
      pago_profesional_bs: 0,
    });
    expect(filas.find((f) => f.clave === "usdc-reciente")).toMatchObject({
      estado: "creado",
    });
    expect(movimientos()).toEqual([]);
    expect(cobrarDe(p.base)).toHaveLength(3);

    const estados = await p.db.consultar<{ id: string; estado: string }>(
      "select id, estado from sesiones",
    );
    const estadoDe = (id: string) => estados.find((s) => s.id === id)?.estado;
    expect(estadoDe(fondeado.sesionId)).toBe("reservada");
    expect(estadoDe(vencido.sesionId)).toBe("cancelada");
    expect(estadoDe(reciente.sesionId)).toBe("retenida");
  });

  it("no vence un pago de más de 24 h si no se puede leer su escrow", async () => {
    const p = await preparar();
    const trabajo = trabajos.find((t) => t.nombre === "revisar-pagos-usdc");
    p.base.contexto.pasarela.programar("pendiente");
    const { sesionId } = await reservarYpagar(p, { clave: "usdc-sin-lectura" });
    await p.db.consultar("update pagos set creado_en = $1", [
      new Date(Date.parse(AHORA) - 25 * HORA).toISOString(),
    ]);
    const [antes] = await pagosDe(p.db);
    const pedidos: unknown[] = [];
    const real = p.base.contexto.pasarela;

    await trabajo!.ejecutar({
      ...p.base.contexto,
      pasarela: {
        ...real,
        async consultar(clave, cobroId) {
          pedidos.push([clave, cobroId]);
          throw new Error("No se pudo leer el escrow guardado.");
        },
      },
    });

    expect(pedidos).toEqual([["usdc-sin-lectura", antes.escrow]]);
    expect((await pagosDe(p.db))[0].estado).toBe("creado");
    const [sesion] = await p.db.consultar<{ estado: string }>(
      "select estado from sesiones where id = $1",
      [sesionId],
    );
    expect(sesion.estado).toBe("retenida");
  });

  it("la sesión confirmada se libera por la pasarela con la clave del pago", async () => {
    const p = await preparar();
    p.base.contexto.pasarela.programar("pendiente");
    const { sesionId, pago } = await reservarYpagar(p);
    const id = pago.cuerpo.pago.id as string;
    p.base.contexto.pasarela.resolver("intento-usdc-01", "hecha");
    const detalle = await p.entorno.pedir("GET", `/api/pagos/${id}`);
    expect(detalle.cuerpo.pago.estado).toBe("protegido");

    const inicio = Date.parse(LUNES_10);
    p.base.avanzar(inicio - p.base.contexto.reloj().getTime());
    const iniciada = await profesionalDe(p, p.profesional).pedir(
      "POST",
      `/api/sesiones/${sesionId}/iniciar`,
    );
    expect(iniciada.estado).toBe(200);

    const confirmada = await p.entorno.pedir(
      "POST",
      `/api/sesiones/${sesionId}/confirmar`,
    );
    expect(confirmada.estado).toBe(200);
    expect(confirmada.cuerpo.estado).toBe("confirmada");

    const [fila] = await pagosDe(p.db);
    const liberaciones = p.base.contexto.pasarela.operaciones.filter(
      (o) => o.tipo === "liberar",
    );
    expect(liberaciones).toEqual([
      expect.objectContaining({
        moneda: "USDC",
        monto: PRECIO_USDC,
        cobroId: fila.referencia ?? fila.clave,
      }),
    ]);
    expect(liberaciones[0].clave).toMatch(/^liberacion-/);

    const otra = await p.entorno.pedir(
      "POST",
      `/api/sesiones/${sesionId}/confirmar`,
    );
    expect(otra.estado).toBe(200);
    expect(
      p.base.contexto.pasarela.operaciones.filter((o) => o.tipo === "liberar"),
    ).toHaveLength(1);
    expect((await pagosDe(p.db))[0]).toMatchObject({
      estado: "liberado",
      pago_profesional_bs: 0,
    });
  });
});
