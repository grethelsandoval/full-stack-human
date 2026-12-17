// Cobrar y proteger el pago: una sola vez, con el precio del servidor (P2, P3).
import { onTestFinished, describe, expect, it } from "vitest";
import { firmarPeticion } from "../compartido/firma.ts";
import { crearEntorno, type Entorno } from "../pruebas/entorno.ts";
import {
  crearModuloPublicado,
  crearPersona,
  crearProfesional,
} from "../pruebas/semillas.ts";
import type { Identidad } from "./comun/tipos.ts";
import type { Persona } from "./comun/tablas.ts";
import { pasarelaApagada } from "./comun/conectores.ts";
import { liberarRetenidas } from "./reservas.ts";
import { cobrar } from "./pagos.ts";

// Jueves 17 de diciembre de 2026, 8:00 en La Paz (UTC−4).
const AHORA = "2026-12-17T12:00:00.000Z";
const MINUTO = 60_000;
const LUNES_10 = "2026-12-21T14:00:00.000Z";
const LUNES_11 = "2026-12-21T15:00:00.000Z";
const LUNES_12 = "2026-12-21T16:00:00.000Z";
const MARTES_10 = "2026-12-22T14:00:00.000Z";

const PRECIO_BOB = 15_000;
const PRECIO_ARS = 1_500_000;
const PAGO_PROFESIONAL = 10_000;
/** Clave ficticia: no abre ningún proveedor. */
const CLAVE_AVISO = "prueba-avisos-pagos-clave-ficticia-0001";

const RECHAZO =
  "El pago fue rechazado. La sesión no quedó reservada. Elige el horario otra vez e inténtalo de nuevo.";
const ELEGIR_OTRA =
  "Tu pago quedó protegido, pero esa hora ya está ocupada. Elige otra.";
const PAUSA = "Los pagos están en pausa. No se cobró nada.";

interface PagoFila {
  id: string;
  monto: number;
  moneda: string;
  estado: string;
  alcance: string;
  sesion_id: string | null;
  pago_profesional_bs: number;
  persona_id: string | null;
  error: string | null;
  clave: string;
  inscripcion_id: string;
}

const identidadDe = (persona: Persona): Identidad => ({
  id: persona.id,
  correo: persona.correo ?? "builder@ejemplo.com",
  rol: "builder",
});

async function preparar() {
  const base = await crearEntorno({ ahora: AHORA });
  onTestFinished(() => base.cerrar());
  const previa = process.env.PAGOS_AVISO_CLAVE;
  process.env.PAGOS_AVISO_CLAVE = CLAVE_AVISO;
  onTestFinished(() => {
    if (previa === undefined) delete process.env.PAGOS_AVISO_CLAVE;
    else process.env.PAGOS_AVISO_CLAVE = previa;
  });

  const db = base.contexto.db;
  const profesional = await crearProfesional(db);
  const version = await crearModuloPublicado(db, profesional.id);
  const persona = await crearPersona(db);
  const entorno = base.como(identidadDe(persona));

  await db.consultar(
    `insert into precios (moneda, monto, activa, actualizado_en) values
       ('BOB', $1, true, $3), ('ARS', $2, true, $3)`,
    [PRECIO_BOB, PRECIO_ARS, AHORA],
  );
  await db.consultar(
    `insert into ajustes (pago_profesional_bs, actualizado_en) values ($1, $2)`,
    [PAGO_PROFESIONAL, AHORA],
  );
  for (const hora of [LUNES_10, LUNES_11, LUNES_12, MARTES_10]) {
    await db.consultar(
      "insert into casillas (profesional_id, inicia_en) values ($1, $2)",
      [profesional.id, hora],
    );
  }

  const reservar = (e: Entorno, iniciaEn: string, moduloId = version.modulo_id) =>
    e.pedir("POST", "/api/reservas", { moduloId, iniciaEn });

  const otroBuilder = async () => {
    const otra = await crearPersona(db);
    return { persona: otra, entorno: base.como(identidadDe(otra)) };
  };

  return { base, db, entorno, profesional, version, persona, reservar, otroBuilder };
}

async function pagosDe(db: Entorno["contexto"]["db"]) {
  return db.consultar<PagoFila>(
    `select id, monto, moneda, estado, alcance, sesion_id, pago_profesional_bs,
            persona_id, error, clave, inscripcion_id
     from pagos order by creado_en, clave`,
  );
}

function cobros(base: Entorno) {
  return base.contexto.pasarela.operaciones.filter((o) => o.tipo === "cobrar");
}

function pagar(
  e: Entorno,
  sesionId: string,
  extra: Record<string, unknown> = {},
) {
  return e.pedir("POST", "/api/pagos", {
    clave: "intento-pago-01",
    moneda: "BOB",
    alcance: "sesion",
    sesionId,
    ...extra,
  });
}

async function reservarYpagar(
  p: Awaited<ReturnType<typeof preparar>>,
  extra: Record<string, unknown> = {},
  hora = LUNES_10,
) {
  const reserva = await p.reservar(p.entorno, hora);
  expect(reserva.estado).toBe(201);
  const sesionId = reserva.cuerpo.sesion.id as string;
  const pago = await pagar(p.entorno, sesionId, extra);
  return { sesionId, pago };
}

async function avisar(
  base: Entorno,
  cuerpo: unknown,
  opciones: { clave?: string; texto?: string } = {},
) {
  const texto = opciones.texto ?? JSON.stringify(cuerpo);
  const cabeceras = await firmarPeticion(
    { metodo: "POST", ruta: "/api/pagos/aviso", cuerpo: texto },
    opciones.clave ?? CLAVE_AVISO,
    base.contexto.reloj().getTime(),
  );
  return base.pedir("POST", "/api/pagos/aviso", texto, cabeceras);
}

describe("CP-G-01 · no cobrar dos veces", () => {
  it("repetir la clave, o recargar, cobra una sola vez y devuelve el mismo pago", async () => {
    const p = await preparar();
    const { sesionId, pago } = await reservarYpagar(p);
    expect(pago.estado).toBe(200);
    expect(pago.cuerpo.pago).toMatchObject({
      estado: "protegido",
      monto: PRECIO_BOB,
      moneda: "BOB",
      alcance: "sesion",
      sesionId,
      error: null,
    });
    expect(pago.cuerpo.elegirOtra).toBe(false);
    expect(pago.cuerpo.sesion).toEqual({ id: sesionId, estado: "reservada" });

    const otraVez = await pagar(p.entorno, sesionId);
    const recarga = await p.entorno.pedir("GET", `/api/pagos/${pago.cuerpo.pago.id}`);
    expect(otraVez.estado).toBe(200);
    expect(otraVez.cuerpo.pago.id).toBe(pago.cuerpo.pago.id);
    expect(recarga.cuerpo.pago).toMatchObject({
      id: pago.cuerpo.pago.id,
      estado: "protegido",
      monto: PRECIO_BOB,
      moneda: "BOB",
    });

    expect(cobros(p.base)).toEqual([
      expect.objectContaining({
        clave: "intento-pago-01",
        monto: PRECIO_BOB,
        moneda: "BOB",
        estado: "hecha",
      }),
    ]);
    expect(await pagosDe(p.db)).toHaveLength(1);
    const sesiones = await p.db.consultar<{ id: string }>(
      "select id from sesiones",
    );
    expect(sesiones).toEqual([{ id: sesionId }]);

    const cambios = await p.db.consultar<{ accion: string; objeto: string }>(
      "select accion, objeto from cambios",
    );
    expect(cambios).toEqual([
      { accion: "pago.proteger", objeto: `pagos/${pago.cuerpo.pago.id}` },
    ]);
  });

  it("otra clave para la misma sesión tampoco cobra de nuevo", async () => {
    const p = await preparar();
    const { sesionId, pago } = await reservarYpagar(p);
    const segunda = await pagar(p.entorno, sesionId, { clave: "intento-pago-02" });
    expect(segunda.estado).toBe(200);
    expect(segunda.cuerpo.pago.id).toBe(pago.cuerpo.pago.id);
    expect(cobros(p.base)).toHaveLength(1);
    expect(await pagosDe(p.db)).toHaveLength(1);
  });
});

describe("CP-G-02 · pago rechazado", () => {
  it("no reserva la sesión, explica qué hacer y deja el horario libre", async () => {
    const p = await preparar();
    p.base.contexto.pasarela.programar("rechazada");
    const { sesionId, pago } = await reservarYpagar(p);

    expect(pago.estado).toBe(409);
    expect(pago.cuerpo.error).toMatchObject({
      codigo: "pago_rechazado",
      mensaje: RECHAZO,
    });
    const [sesion] = await p.db.consultar<{ estado: string }>(
      "select estado from sesiones where id = $1",
      [sesionId],
    );
    expect(sesion.estado).toBe("cancelada");
    expect((await pagosDe(p.db))[0]).toMatchObject({
      estado: "creado",
      error: RECHAZO,
      monto: PRECIO_BOB,
    });

    const detalle = await p.entorno.pedir(
      "GET",
      `/api/pagos/${pago.cuerpo.error.pagoId}`,
    );
    expect(detalle.estado).toBe(200);
    expect(detalle.cuerpo.pago.error).toBe(RECHAZO);
    expect(detalle.cuerpo.sesion.estado).not.toBe("reservada");

    // La misma clave no vuelve a llamar a la pasarela.
    const repite = await pagar(p.entorno, sesionId);
    expect(repite.estado).toBe(409);
    expect(cobros(p.base)).toHaveLength(1);

    // El horario volvió a estar libre: otra persona puede tomarlo.
    const otro = await p.otroBuilder();
    expect((await p.reservar(otro.entorno, LUNES_10)).estado).toBe(201);
  });
});

describe("CP-G-04 · retomar un pago a medias", () => {
  it("si se corta antes de llegar a la pasarela, el reintento completa el mismo pago", async () => {
    const p = await preparar();
    p.base.contexto.pasarela.programar("corte_antes");
    const { sesionId, pago } = await reservarYpagar(p);

    expect(pago.estado).toBe(200);
    expect(pago.cuerpo.pago.estado).toBe("creado");
    expect(pago.cuerpo.sesion).toEqual({ id: sesionId, estado: "retenida" });
    expect(cobros(p.base)).toHaveLength(0);
    expect(pago.cuerpo.mensaje).toMatch(/mismo pago/);

    const seguido = await pagar(p.entorno, sesionId);
    expect(seguido.estado).toBe(200);
    expect(seguido.cuerpo.pago).toMatchObject({
      id: pago.cuerpo.pago.id,
      estado: "protegido",
      monto: PRECIO_BOB,
    });
    expect(seguido.cuerpo.sesion).toEqual({ id: sesionId, estado: "reservada" });
    expect(cobros(p.base)).toHaveLength(1);
    expect(await p.db.consultar("select id from sesiones")).toHaveLength(1);
  });

  it("si se pierde la respuesta, consultar completa ese pago sin cobrar otra vez", async () => {
    const p = await preparar();
    p.base.contexto.pasarela.programar("corte_despues");
    const { sesionId, pago } = await reservarYpagar(p);

    expect(pago.estado).toBe(200);
    expect(pago.cuerpo.pago).toMatchObject({ estado: "protegido", sesionId });
    expect(pago.cuerpo.sesion.estado).toBe("reservada");
    expect(cobros(p.base)).toEqual([
      expect.objectContaining({ estado: "hecha", monto: PRECIO_BOB }),
    ]);

    const otra = await pagar(p.entorno, sesionId);
    expect(otra.cuerpo.pago.id).toBe(pago.cuerpo.pago.id);
    expect(cobros(p.base)).toHaveLength(1);
    expect(await pagosDe(p.db)).toHaveLength(1);
  });

  it("una demora deja el pago en curso y el aviso lo protege una sola vez", async () => {
    const p = await preparar();
    p.base.contexto.pasarela.programar("pendiente");
    const { sesionId, pago } = await reservarYpagar(p);
    expect(pago.cuerpo.pago.estado).toBe("creado");
    expect(pago.cuerpo.sesion.estado).toBe("retenida");
    expect(cobros(p.base)[0].estado).toBe("pendiente");

    const aviso = await avisar(p.base, {
      clave: "intento-pago-01",
      estado: "hecha",
      monto: 1,
    });
    expect(aviso.estado).toBe(200);
    expect(aviso.cuerpo).toEqual({ aplicado: true });

    const [fila] = await pagosDe(p.db);
    expect(fila).toMatchObject({
      estado: "protegido",
      monto: PRECIO_BOB,
      sesion_id: sesionId,
    });
    const [sesion] = await p.db.consultar<{ estado: string }>(
      "select estado from sesiones where id = $1",
      [sesionId],
    );
    expect(sesion.estado).toBe("reservada");
    expect(cobros(p.base)).toHaveLength(1);

    const repetido = await avisar(p.base, {
      clave: "intento-pago-01",
      estado: "hecha",
    });
    expect(repetido.cuerpo).toEqual({ aplicado: true });
    expect(await pagosDe(p.db)).toHaveLength(1);
    expect(await p.db.consultar("select id from sesiones")).toHaveLength(1);
  });
});

describe("CP-G-08 · pagar la sesión o el módulo completo", () => {
  it("muestra el total de cada opción y cobra el que elige, sin descuento", async () => {
    const p = await preparar();
    const precios = await p.entorno.pedir(
      "GET",
      `/api/precios?modulo=${p.version.modulo_id}`,
    );
    expect(precios.estado).toBe(200);
    expect(precios.cuerpo).toEqual({
      sesiones: 5,
      opciones: [
        {
          moneda: "BOB",
          precioPorSesion: PRECIO_BOB,
          totalSesion: PRECIO_BOB,
          totalCompleto: PRECIO_BOB * 5,
          textoSesion: "150 Bs",
          textoCompleto: "750 Bs",
        },
        {
          moneda: "ARS",
          precioPorSesion: PRECIO_ARS,
          totalSesion: PRECIO_ARS,
          totalCompleto: PRECIO_ARS * 5,
          textoSesion: "15.000 ARS",
          textoCompleto: "75.000 ARS",
        },
      ],
    });

    const porSesion = await reservarYpagar(p);
    expect(porSesion.pago.cuerpo.pago).toMatchObject({
      alcance: "sesion",
      monto: PRECIO_BOB,
      sesionId: porSesion.sesionId,
    });

    const otro = await p.otroBuilder();
    const reserva = await p.reservar(otro.entorno, LUNES_11);
    expect(reserva.estado).toBe(201);
    const completo = await pagar(otro.entorno, reserva.cuerpo.sesion.id, {
      clave: "intento-completo-01",
      alcance: "completo",
    });
    expect(completo.estado).toBe(200);
    expect(completo.cuerpo.pago).toMatchObject({
      alcance: "completo",
      monto: PRECIO_BOB * 5,
      moneda: "BOB",
      sesionId: null,
    });
    expect(completo.cuerpo.sesion).toEqual({
      id: reserva.cuerpo.sesion.id,
      estado: "reservada",
    });
    expect(cobros(p.base).map((c) => c.monto)).toEqual([
      PRECIO_BOB,
      PRECIO_BOB * 5,
    ]);

    const [modalidad] = await p.db.consultar<{ modalidad: string }>(
      "select modalidad from inscripciones where id = $1",
      [completo.cuerpo.pago.inscripcionId],
    );
    expect(modalidad.modalidad).toBe("completo");
  });

  it("con el módulo pago, la siguiente reserva de esa inscripción no se cobra", async () => {
    const p = await preparar();
    const { sesionId, pago } = await reservarYpagar(p, {
      clave: "intento-completo-01",
      alcance: "completo",
    });
    expect(pago.cuerpo.pago.monto).toBe(PRECIO_BOB * 5);
    await p.db.consultar(
      "update sesiones set estado = 'confirmada', confirmada_en = $2, retenida_hasta = null where id = $1",
      [sesionId, AHORA],
    );

    const reserva = await p.reservar(p.entorno, LUNES_11);
    expect(reserva.estado).toBe(201);
    const segunda = await pagar(p.entorno, reserva.cuerpo.sesion.id, {
      clave: "intento-completo-02",
      alcance: "sesion",
      monto: 1,
    });
    expect(segunda.estado).toBe(200);
    expect(segunda.cuerpo.pago.id).toBe(pago.cuerpo.pago.id);
    expect(segunda.cuerpo.sesion).toEqual({
      id: reserva.cuerpo.sesion.id,
      estado: "reservada",
    });
    expect(cobros(p.base)).toHaveLength(1);
    expect(await pagosDe(p.db)).toHaveLength(1);
    expect((await pagosDe(p.db))[0].pago_profesional_bs).toBe(PAGO_PROFESIONAL);
  });
});

describe("CP-G-09 · un precio por moneda", () => {
  it("cualquier sesión de cualquier módulo cobra el precio de la moneda elegida, sin dólares ni conversión", async () => {
    const p = await preparar();
    const corto = await crearModuloPublicado(p.db, p.profesional.id, {
      nombre: "Módulo corto",
      sesiones: 4,
    });
    const precios = await p.entorno.pedir(
      "GET",
      `/api/precios?modulo=${corto.modulo_id}`,
    );
    expect(precios.cuerpo.opciones.map((o: { moneda: string }) => o.moneda)).toEqual([
      "BOB",
      "ARS",
    ]);
    expect(precios.cuerpo.opciones[1]).toMatchObject({
      moneda: "ARS",
      totalSesion: PRECIO_ARS,
      totalCompleto: PRECIO_ARS * 4,
    });
    expect(JSON.stringify(precios.cuerpo)).not.toMatch(
      /USD|USDC|d[oó]lar|escrow|wallet|conversi/i,
    );

    const reserva = await p.reservar(p.entorno, LUNES_12, corto.modulo_id);
    expect(reserva.estado).toBe(201);
    const pago = await pagar(p.entorno, reserva.cuerpo.sesion.id, {
      clave: "intento-ars-01",
      moneda: "ARS",
      monto: PRECIO_BOB,
    });
    expect(pago.estado).toBe(200);
    expect(pago.cuerpo.pago).toMatchObject({
      moneda: "ARS",
      monto: PRECIO_ARS,
      alcance: "sesion",
    });
    expect(cobros(p.base)).toEqual([
      expect.objectContaining({ moneda: "ARS", monto: PRECIO_ARS }),
    ]);
    expect((await pagosDe(p.db))[0].pago_profesional_bs).toBe(PAGO_PROFESIONAL);

    const dolares = await pagar(p.entorno, reserva.cuerpo.sesion.id, {
      clave: "intento-usd-01",
      moneda: "USD",
    });
    expect(dolares.estado).toBe(422);
    expect(await pagosDe(p.db)).toHaveLength(1);
    expect(cobros(p.base)).toHaveLength(1);
  });
});

describe("CP-G-10 · lo ya pagado conserva su precio", () => {
  it("al abrirlo o reprogramarlo no cambia el precio, la moneda ni el monto de la profesional", async () => {
    const p = await preparar();
    const { sesionId, pago } = await reservarYpagar(p);
    await p.db.consultar(
      "update precios set monto = 20000 where moneda = 'BOB'",
    );
    await p.db.consultar(
      "update ajustes set pago_profesional_bs = 12000",
    );

    const abierto = await p.entorno.pedir(
      "GET",
      `/api/pagos/${pago.cuerpo.pago.id}`,
    );
    expect(abierto.cuerpo.pago).toMatchObject({
      monto: PRECIO_BOB,
      moneda: "BOB",
      estado: "protegido",
    });

    const lista = await p.entorno.pedir("GET", "/api/pagos");
    expect(lista.cuerpo.pagos).toEqual([
      expect.objectContaining({
        id: pago.cuerpo.pago.id,
        monto: PRECIO_BOB,
        moneda: "BOB",
      }),
    ]);

    const cambio = await p.entorno.pedir(
      "POST",
      `/api/sesiones/${sesionId}/reprogramar`,
      { iniciaEn: MARTES_10 },
    );
    expect(cambio.estado).toBe(200);
    const filas = await pagosDe(p.db);
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({
      id: pago.cuerpo.pago.id,
      monto: PRECIO_BOB,
      moneda: "BOB",
      pago_profesional_bs: PAGO_PROFESIONAL,
      estado: "protegido",
      sesion_id: sesionId,
    });
    expect(cobros(p.base)).toHaveLength(1);
  });
});

describe("CP-N-11 · desactivar una moneda", () => {
  it("deja de salir en los pagos nuevos y el que ya estaba en curso sigue", async () => {
    const p = await preparar();
    p.base.contexto.pasarela.programar("pendiente");
    const enCurso = await reservarYpagar(p, {
      clave: "intento-ars-curso",
      moneda: "ARS",
    });
    expect(enCurso.pago.cuerpo.pago.moneda).toBe("ARS");

    await p.db.consultar(
      "update precios set activa = false where moneda = 'ARS'",
    );
    const precios = await p.entorno.pedir(
      "GET",
      `/api/precios?modulo=${p.version.modulo_id}`,
    );
    expect(precios.cuerpo.opciones.map((o: { moneda: string }) => o.moneda)).toEqual([
      "BOB",
    ]);

    // Otra persona: la sesión en curso sigue retenida y no deja reservar otra del mismo módulo.
    const otro = await p.otroBuilder();
    const reserva = await p.reservar(otro.entorno, LUNES_11);
    expect(reserva.estado).toBe(201);
    const nuevo = await pagar(otro.entorno, reserva.cuerpo.sesion.id, {
      clave: "intento-ars-nuevo",
      moneda: "ARS",
    });
    expect(nuevo.estado).toBe(422);
    expect(await pagosDe(p.db)).toHaveLength(1);

    await p.db.consultar(
      "update precios set monto = 900000 where moneda = 'ARS'",
    );
    const aviso = await avisar(p.base, {
      clave: "intento-ars-curso",
      estado: "hecha",
    });
    expect(aviso.cuerpo).toEqual({ aplicado: true });
    expect((await pagosDe(p.db))[0]).toMatchObject({
      estado: "protegido",
      moneda: "ARS",
      monto: PRECIO_ARS,
    });
    const [sesion] = await p.db.consultar<{ estado: string }>(
      "select estado from sesiones where id = $1",
      [enCurso.sesionId],
    );
    expect(sesion.estado).toBe("reservada");
  });
});

describe("CP-N-12 · ninguna moneda activa", () => {
  it("al llegar al pago ve la pausa y no se crea ni se cobra nada", async () => {
    const p = await preparar();
    await p.db.consultar("update precios set activa = false");
    const precios = await p.entorno.pedir(
      "GET",
      `/api/precios?modulo=${p.version.modulo_id}`,
    );
    expect(precios.estado).toBe(409);
    expect(precios.cuerpo.error).toEqual({
      codigo: "pagos_en_pausa",
      mensaje: PAUSA,
    });

    const reserva = await p.reservar(p.entorno, LUNES_10);
    const pago = await pagar(p.entorno, reserva.cuerpo.sesion.id);
    expect(pago.estado).toBe(409);
    expect(pago.cuerpo.error).toEqual({
      codigo: "pagos_en_pausa",
      mensaje: PAUSA,
    });
    expect(await pagosDe(p.db)).toEqual([]);
    expect(cobros(p.base)).toEqual([]);
    const [sesion] = await p.db.consultar<{ estado: string }>(
      "select estado from sesiones where id = $1",
      [reserva.cuerpo.sesion.id],
    );
    expect(sesion.estado).toBe("retenida");
  });

  it("un pago ya creado sigue su curso; uno nuevo no se crea", async () => {
    const p = await preparar();
    p.base.contexto.pasarela.programar("pendiente");
    const { sesionId } = await reservarYpagar(p);
    await p.db.consultar("update precios set activa = false");

    const aviso = await avisar(p.base, {
      clave: "intento-pago-01",
      estado: "hecha",
    });
    expect(aviso.cuerpo).toEqual({ aplicado: true });
    expect((await pagosDe(p.db))[0].estado).toBe("protegido");

    await p.db.consultar(
      "update sesiones set estado = 'confirmada', confirmada_en = $2, retenida_hasta = null where id = $1",
      [sesionId, AHORA],
    );
    const reserva = await p.reservar(p.entorno, LUNES_11);
    const nuevo = await pagar(p.entorno, reserva.cuerpo.sesion.id, {
      clave: "intento-pago-02",
    });
    expect(nuevo.estado).toBe(409);
    expect(nuevo.cuerpo.error.codigo).toBe("pagos_en_pausa");
    expect(await pagosDe(p.db)).toHaveLength(1);
    expect(cobros(p.base)).toHaveLength(1);
  });
});

describe("CP-M-22 · el alumno reserva (amarillo)", () => {
  it("al pagar, la casilla queda reservada y nadie más puede elegirla", async () => {
    const p = await preparar();
    const libres = await p.entorno.pedir(
      "GET",
      `/api/modulos/${p.version.modulo_id}/horarios`,
    );
    expect(libres.cuerpo.horarios).toContain(LUNES_10);

    const { sesionId, pago } = await reservarYpagar(p);
    expect(pago.cuerpo.sesion.estado).toBe("reservada");
    const despues = await p.entorno.pedir(
      "GET",
      `/api/modulos/${p.version.modulo_id}/horarios`,
    );
    expect(despues.cuerpo.horarios).not.toContain(LUNES_10);

    const otro = await p.otroBuilder();
    const toma = await p.reservar(otro.entorno, LUNES_10);
    expect(toma.estado).toBe(409);
    expect(toma.cuerpo.error.codigo).toBe("horario_ocupado");
    const [sesion] = await p.db.consultar<{ estado: string; persona_id: string }>(
      "select estado, persona_id from sesiones where id = $1",
      [sesionId],
    );
    expect(sesion).toEqual({ estado: "reservada", persona_id: p.persona.id });
  });

  it("diez envíos a la vez con la misma clave cobran una sola vez", async () => {
    const p = await preparar();
    const reserva = await p.reservar(p.entorno, LUNES_10);
    expect(reserva.estado).toBe(201);
    const sesionId = reserva.cuerpo.sesion.id as string;

    const respuestas = await Promise.all(
      Array.from({ length: 10 }, () =>
        pagar(p.entorno, sesionId, { clave: "intento-simultaneo", monto: 1 }),
      ),
    );
    expect(respuestas.every((r) => r.estado === 200)).toBe(true);
    const ids = new Set(respuestas.map((r) => r.cuerpo.pago.id as string));
    expect(ids.size).toBe(1);
    expect(respuestas[0].cuerpo.pago).toMatchObject({
      estado: "protegido",
      monto: PRECIO_BOB,
    });
    expect(cobros(p.base)).toHaveLength(1);
    expect(cobros(p.base)[0].monto).toBe(PRECIO_BOB);
    expect(await pagosDe(p.db)).toHaveLength(1);
    const [sesion] = await p.db.consultar<{ estado: string }>(
      "select estado from sesiones where id = $1",
      [sesionId],
    );
    expect(sesion.estado).toBe("reservada");
  });
});

describe("P3 · el pago llega cuando la hora ya no está", () => {
  it("queda protegido, pide elegir otra y esa elección no se cobra", async () => {
    const p = await preparar();
    p.base.contexto.pasarela.programar("pendiente");
    const { sesionId, pago } = await reservarYpagar(p);
    expect(pago.cuerpo.pago.estado).toBe("creado");

    p.base.avanzar(15 * MINUTO + 1);
    await liberarRetenidas(p.base.contexto);
    const otro = await p.otroBuilder();
    expect((await p.reservar(otro.entorno, LUNES_10)).estado).toBe(201);

    const aviso = await avisar(p.base, {
      clave: "intento-pago-01",
      estado: "hecha",
    });
    expect(aviso.estado).toBe(200);
    const [fila] = await pagosDe(p.db);
    expect(fila).toMatchObject({
      estado: "protegido",
      monto: PRECIO_BOB,
      sesion_id: sesionId,
    });
    const detalle = await p.entorno.pedir("GET", `/api/pagos/${fila.id}`);
    expect(detalle.cuerpo.elegirOtra).toBe(true);
    expect(detalle.cuerpo.mensaje).toBe(ELEGIR_OTRA);
    const [propia] = await p.db.consultar<{ estado: string }>(
      "select estado from sesiones where id = $1",
      [sesionId],
    );
    expect(propia.estado).not.toBe("reservada");

    const nueva = await p.reservar(p.entorno, LUNES_11);
    expect(nueva.estado).toBe(201);
    const elegida = await pagar(p.entorno, nueva.cuerpo.sesion.id, {
      clave: "intento-pago-01",
    });
    expect(elegida.estado).toBe(200);
    expect(elegida.cuerpo.elegirOtra).toBe(false);
    expect(elegida.cuerpo.pago).toMatchObject({
      id: fila.id,
      estado: "protegido",
      monto: PRECIO_BOB,
      sesionId: nueva.cuerpo.sesion.id,
    });
    expect(elegida.cuerpo.sesion).toEqual({
      id: nueva.cuerpo.sesion.id,
      estado: "reservada",
    });
    expect(cobros(p.base)).toHaveLength(1);
    expect(await pagosDe(p.db)).toHaveLength(1);
  });
});

describe("el navegador no fija el monto, ni el alcance, ni el pago de otra persona", () => {
  it("un monto enviado por el navegador se ignora", async () => {
    const p = await preparar();
    const { pago } = await reservarYpagar(p, {
      monto: 1,
      centavos: 1,
      total: 1,
    });
    expect(pago.cuerpo.pago.monto).toBe(PRECIO_BOB);
    expect(cobros(p.base)[0].monto).toBe(PRECIO_BOB);
    expect((await pagosDe(p.db))[0].monto).toBe(PRECIO_BOB);
  });

  it("un alcance desconocido no se cobra como una sesión", async () => {
    const p = await preparar();
    const reserva = await p.reservar(p.entorno, LUNES_10);
    const sesionId = reserva.cuerpo.sesion.id as string;
    for (const alcance of [undefined, "", "sesion ", "Completo", "modulo", 1]) {
      const r = await pagar(p.entorno, sesionId, {
        clave: `intento-mal-${String(alcance)}`,
        alcance,
      });
      expect(r.estado, String(alcance)).toBe(422);
    }
    expect(await pagosDe(p.db)).toEqual([]);
    expect(cobros(p.base)).toEqual([]);
    const [sesion] = await p.db.consultar<{ estado: string }>(
      "select estado from sesiones where id = $1",
      [sesionId],
    );
    expect(sesion.estado).toBe("retenida");
  });

  it("nadie ve ni continúa el pago de otra persona", async () => {
    const p = await preparar();
    p.base.contexto.pasarela.programar("pendiente");
    const { pago } = await reservarYpagar(p);
    const id = pago.cuerpo.pago.id as string;
    const otro = await p.otroBuilder();

    expect((await otro.entorno.pedir("GET", "/api/pagos")).cuerpo.pagos).toEqual(
      [],
    );
    expect((await otro.entorno.pedir("GET", `/api/pagos/${id}`)).estado).toBe(
      404,
    );

    const reserva = await p.reservar(otro.entorno, LUNES_11);
    const sigue = await pagar(otro.entorno, reserva.cuerpo.sesion.id, {
      clave: "intento-pago-01",
    });
    expect(sigue.estado).toBe(404);
    expect((await pagosDe(p.db))[0]).toMatchObject({
      id,
      estado: "creado",
      persona_id: p.persona.id,
    });
    expect(cobros(p.base)).toHaveLength(1);

    const ajeno = p.base.como({
      id: p.profesional.persona_id!,
      correo: p.profesional.correo,
      rol: "profesional",
      profesionalId: p.profesional.id,
    });
    expect((await ajeno.pedir("GET", "/api/pagos")).estado).toBe(403);
    expect((await p.base.pedir("POST", "/api/pagos", {})).estado).toBe(401);
  });

  it("un aviso sin firma válida no cambia nada", async () => {
    const p = await preparar();
    p.base.contexto.pasarela.programar("pendiente");
    await reservarYpagar(p);
    const antes = JSON.stringify(await pagosDe(p.db));

    const sinFirma = await p.base.pedir("POST", "/api/pagos/aviso", {
      clave: "intento-pago-01",
      estado: "hecha",
    });
    expect(sinFirma.estado).toBe(401);

    const otraClave = await avisar(
      p.base,
      { clave: "intento-pago-01", estado: "hecha" },
      { clave: "otra-clave-de-aviso-que-no-es-la-buena-00" },
    );
    expect(otraClave.estado).toBe(401);

    const texto = JSON.stringify({
      clave: "intento-pago-01",
      estado: "hecha",
    });
    const cabeceras = await firmarPeticion(
      { metodo: "POST", ruta: "/api/pagos/aviso", cuerpo: texto },
      CLAVE_AVISO,
      p.base.contexto.reloj().getTime(),
    );
    const cambiado = await p.base.pedir(
      "POST",
      "/api/pagos/aviso",
      texto.replace("hecha", "rechazada"),
      cabeceras,
    );
    expect(cambiado.estado).toBe(401);
    expect(JSON.stringify(await pagosDe(p.db))).toBe(antes);
    expect(
      (
        await p.db.consultar<{ estado: string }>(
          "select estado from sesiones",
        )
      )[0].estado,
    ).toBe("retenida");
  });

  it("un aviso repetido, tarde o desordenado no deshace un pago protegido", async () => {
    const p = await preparar();
    p.base.contexto.pasarela.programar("pendiente", "pendiente");
    const primero = await reservarYpagar(p, { clave: "intento-orden-01" });
    await avisar(p.base, { clave: "intento-orden-01", estado: "hecha" });
    await avisar(p.base, { clave: "intento-orden-01", estado: "rechazada" });
    await avisar(p.base, { clave: "intento-orden-01", estado: "pendiente" });
    await avisar(p.base, { clave: "intento-orden-01", estado: "hecha" });

    expect((await pagosDe(p.db))[0]).toMatchObject({
      estado: "protegido",
      monto: PRECIO_BOB,
      error: null,
    });
    const [sesion] = await p.db.consultar<{ estado: string }>(
      "select estado from sesiones where id = $1",
      [primero.sesionId],
    );
    expect(sesion.estado).toBe("reservada");

    const otro = await p.otroBuilder();
    const reserva = await p.reservar(otro.entorno, LUNES_11);
    await pagar(otro.entorno, reserva.cuerpo.sesion.id, {
      clave: "intento-orden-02",
    });
    const rechazo = await avisar(p.base, {
      clave: "intento-orden-02",
      estado: "rechazada",
    });
    expect(rechazo.cuerpo).toEqual({ aplicado: true });
    expect(
      (await pagosDe(p.db)).find((f) => f.clave === "intento-orden-02"),
    ).toMatchObject({ estado: "creado", error: RECHAZO });

    const tarde = await avisar(p.base, {
      clave: "intento-orden-02",
      estado: "hecha",
    });
    expect(tarde.cuerpo).toEqual({ aplicado: true });
    expect(
      (await pagosDe(p.db)).find((f) => f.clave === "intento-orden-02"),
    ).toMatchObject({ estado: "protegido", error: null, monto: PRECIO_BOB });
    expect(cobros(p.base)).toHaveLength(2);
  });

  it("sin proveedor configurado nadie queda con el pago protegido", async () => {
    const p = await preparar();
    const reserva = await p.reservar(p.entorno, LUNES_10);
    const sesionId = reserva.cuerpo.sesion.id as string;
    const identidad = p.entorno.contexto.identidad;
    if (!identidad) throw new Error("Falta la sesión de prueba.");
    const resultado = await cobrar(
      {
        db: p.entorno.contexto.db,
        reloj: p.entorno.contexto.reloj,
        identidad,
        pasarela: pasarelaApagada(),
        correo: p.entorno.contexto.correo,
        archivos: p.entorno.contexto.archivos,
      },
      {
        clave: "intento-apagado-01",
        moneda: "BOB",
        alcance: "sesion",
        sesionId,
      },
    );
    expect(resultado.pago.estado).not.toBe("protegido");
    const [sesion] = await p.db.consultar<{ estado: string }>(
      "select estado from sesiones where id = $1",
      [sesionId],
    );
    expect(sesion.estado).not.toBe("reservada");
  });
});
