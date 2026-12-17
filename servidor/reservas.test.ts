import { describe, expect, it, onTestFinished } from "vitest";
import { crearEntorno, type Entorno } from "../pruebas/entorno.ts";
import {
  crearInscripcion,
  crearModuloPublicado,
  crearPago,
  crearPersona,
  crearProfesional,
  crearSesion,
} from "../pruebas/semillas.ts";
import type { Identidad } from "./comun/tipos.ts";
import type { Persona, Sesion } from "./comun/tablas.ts";
import { trabajos } from "./reservas.rutas.ts";
import { cruceDeLaBase } from "./reservas.ts";

// Jueves 17 de diciembre de 2026, 8:00 en La Paz (UTC−4).
const AHORA = "2026-12-17T12:00:00.000Z";
const MINUTO = 60_000;
const HORA = 60 * MINUTO;

// Casillas de la profesional, en UTC. 14:00Z son las 10:00 en La Paz.
const HOY = "2026-12-17T14:00:00.000Z";
const VIERNES = "2026-12-18T14:00:00.000Z";
const SABADO = "2026-12-19T14:00:00.000Z";
const LUNES_10 = "2026-12-21T14:00:00.000Z";
const LUNES_11 = "2026-12-21T15:00:00.000Z";
const LUNES_12 = "2026-12-21T16:00:00.000Z";
const LUNES_13 = "2026-12-21T17:00:00.000Z";
const LUNES_14 = "2026-12-21T18:00:00.000Z";
const MARTES_10 = "2026-12-22T14:00:00.000Z";
const MARTES_11 = "2026-12-22T15:00:00.000Z";

const identidadDe = (persona: Persona): Identidad => ({
  id: persona.id,
  correo: persona.correo ?? "builder@ejemplo.com",
  rol: "builder",
});

async function preparar() {
  const base = await crearEntorno({ ahora: AHORA });
  // Cada prueba tiene su base: se libera al terminar para no agotar la memoria.
  onTestFinished(() => base.cerrar());
  const db = base.contexto.db;
  const profesional = await crearProfesional(db);
  const version = await crearModuloPublicado(db, profesional.id);
  const persona = await crearPersona(db);
  const entorno = base.como(identidadDe(persona));

  async function abrir(profesionalId: string, ...horas: string[]) {
    for (const hora of horas) {
      await db.consultar(
        "insert into casillas (profesional_id, inicia_en) values ($1, $2)",
        [profesionalId, hora],
      );
    }
  }
  await abrir(
    profesional.id,
    HOY,
    VIERNES,
    SABADO,
    LUNES_10,
    LUNES_11,
    LUNES_12,
    LUNES_13,
    LUNES_14,
    MARTES_10,
    MARTES_11,
  );

  async function otroBuilder() {
    const otra = await crearPersona(db);
    return { persona: otra, entorno: base.como(identidadDe(otra)) };
  }

  /** Una sesión ya pagada del builder, con su pago protegido. */
  async function sesionPagada(
    cambios: Partial<Sesion> = {},
    modalidad: "sesion" | "completo" = "sesion",
  ) {
    const inscripcion = await crearInscripcion(db, persona.id, version.id, {
      modalidad,
    });
    const sesion = await crearSesion(db, inscripcion, profesional.id, {
      inicia_en: new Date(LUNES_10),
      ...cambios,
    });
    const pago = await crearPago(db, sesion);
    return { inscripcion, sesion, pago };
  }

  const leerSesion = async (id: string) =>
    (
      await db.consultar<Sesion>("select * from sesiones where id = $1", [id])
    )[0];

  const reservar = (
    e: Entorno,
    iniciaEn: string,
    moduloId = version.modulo_id,
  ) => e.pedir("POST", "/api/reservas", { moduloId, iniciaEn });

  const horarios = async (
    e: Entorno = entorno,
    moduloId = version.modulo_id,
  ) => {
    const r = await e.pedir("GET", `/api/modulos/${moduloId}/horarios`);
    expect(r.estado).toBe(200);
    return r.cuerpo.horarios as string[];
  };

  return {
    base,
    db,
    entorno,
    profesional,
    version,
    persona,
    abrir,
    otroBuilder,
    sesionPagada,
    leerSesion,
    reservar,
    horarios,
  };
}

const reprogramar = (
  e: Entorno,
  sesionId: string,
  iniciaEn: string,
  aceptaFalta?: boolean,
) =>
  e.pedir("POST", `/api/sesiones/${sesionId}/reprogramar`, {
    iniciaEn,
    ...(aceptaFalta === undefined ? {} : { aceptaFalta }),
  });

describe("Reservar un horario", () => {
  it("CP-F-01 · dos builders reservan a la vez el mismo horario: solo uno lo consigue y el otro recibe otros horarios", async () => {
    const p = await preparar();
    const otro = await p.otroBuilder();

    const [a, b] = await Promise.all([
      p.reservar(p.entorno, LUNES_12),
      p.reservar(otro.entorno, LUNES_12),
    ]);
    const estados = [a.estado, b.estado].sort();
    expect(estados).toEqual([201, 409]);

    const perdio = a.estado === 409 ? a : b;
    expect(perdio.cuerpo.error.codigo).toBe("horario_ocupado");
    expect(perdio.cuerpo.error.cercanos).toEqual([
      LUNES_11,
      LUNES_13,
      LUNES_10,
    ]);

    const [{ n }] = await p.db.consultar<{ n: number }>(
      "select count(*)::int as n from sesiones where inicia_en = $1",
      [LUNES_12],
    );
    expect(n).toBe(1);
  });

  it("CP-F-10 · solo se eligen casillas abiertas, desde mañana y de lunes a viernes, en UTC para mostrarlas en la zona de cada uno", async () => {
    const p = await preparar();
    const respuesta = await p.entorno.pedir(
      "GET",
      `/api/modulos/${p.version.modulo_id}/horarios`,
    );
    expect(respuesta.estado).toBe(200);
    expect(respuesta.cuerpo).toEqual({
      zonaProfesional: "America/La_Paz",
      minutos: 50,
      horarios: [
        VIERNES,
        LUNES_10,
        LUNES_11,
        LUNES_12,
        LUNES_13,
        LUNES_14,
        MARTES_10,
        MARTES_11,
      ],
    });

    // Hoy, sábado o una hora sin casilla no se pueden reservar.
    for (const hora of [
      HOY,
      SABADO,
      "2026-12-21T14:30:00.000Z",
      "2026-12-23T14:00:00.000Z",
    ]) {
      const r = await p.reservar(p.entorno, hora);
      expect(r.estado).toBe(409);
      expect(r.cuerpo.error.codigo).toBe("horario_no_disponible");
    }
    expect((await p.reservar(p.entorno, "mañana")).estado).toBe(422);

    // Dos reservas simultáneas: una gana y la otra recibe 3 horarios.
    const otro = await p.otroBuilder();
    const [a, b] = await Promise.all([
      p.reservar(p.entorno, MARTES_10),
      p.reservar(otro.entorno, MARTES_10),
    ]);
    const perdio = a.estado === 409 ? a : b;
    expect([a.estado, b.estado].sort()).toEqual([201, 409]);
    expect(perdio.cuerpo.error.cercanos).toHaveLength(3);
    expect(await p.horarios(otro.entorno)).not.toContain(MARTES_10);
  });

  it("crea la inscripción con la última versión publicada y deja la sesión retenida 15 minutos", async () => {
    const p = await preparar();
    // Una versión nueva publicada después.
    const [nueva] = await p.db.consultar<{ id: string }>(
      `insert into versiones_modulo (modulo_id, numero, nombre, sesiones, minutos, capa, estado, publicada_en)
       values ($1, 2, 'Módulo de ejemplo', 4, 50, 'runtime', 'publicada', $2) returning id`,
      [p.version.modulo_id, AHORA],
    );
    const r = await p.reservar(p.entorno, LUNES_10);
    expect(r.estado).toBe(201);
    expect(r.cuerpo.sesion).toMatchObject({
      numero: 1,
      total: 4,
      iniciaEn: LUNES_10,
      estado: "retenida",
      retenidaHasta: "2026-12-17T12:15:00.000Z",
    });
    const [inscripcion] = await p.db.consultar<{
      version_id: string;
      persona_id: string;
    }>(
      "select version_id, persona_id from inscripciones where persona_id = $1",
      [p.persona.id],
    );
    expect(inscripcion.version_id).toBe(nueva.id);
  });

  it("la retención vence a los 15 minutos exactos y la hora vuelve a estar libre", async () => {
    const p = await preparar();
    const otro = await p.otroBuilder();
    expect((await p.reservar(p.entorno, LUNES_10)).estado).toBe(201);

    p.base.avanzar(15 * MINUTO - 1000);
    expect(await p.horarios(otro.entorno)).not.toContain(LUNES_10);
    expect((await p.reservar(otro.entorno, LUNES_10)).estado).toBe(409);

    p.base.avanzar(1000);
    expect(await p.horarios(otro.entorno)).toContain(LUNES_10);
    expect((await p.reservar(otro.entorno, LUNES_10)).estado).toBe(201);
  });

  it("el trabajo libera las retenidas vencidas y se puede repetir", async () => {
    const p = await preparar();
    const r = await p.reservar(p.entorno, LUNES_10);
    const trabajo = trabajos.find((t) => t.nombre === "liberar-retenidas");
    expect(trabajo).toBeDefined();

    await trabajo!.ejecutar(p.base.contexto);
    expect((await p.leerSesion(r.cuerpo.sesion.id)).estado).toBe("retenida");

    p.base.avanzar(15 * MINUTO);
    await trabajo!.ejecutar(p.base.contexto);
    await trabajo!.ejecutar(p.base.contexto);
    expect((await p.leerSesion(r.cuerpo.sesion.id)).estado).toBe("cancelada");
  });

  it("solo la sesión siguiente: no si la anterior sigue pendiente", async () => {
    const p = await preparar();
    expect((await p.reservar(p.entorno, LUNES_10)).estado).toBe(201);
    const r = await p.reservar(p.entorno, MARTES_10);
    expect(r.estado).toBe(409);
    expect(r.cuerpo.error.codigo).toBe("sesion_pendiente");

    // Confirmada la primera, la segunda lleva el número 2.
    await p.db.consultar(
      "update sesiones set estado = 'confirmada' where persona_id = $1",
      [p.persona.id],
    );
    const segunda = await p.reservar(p.entorno, MARTES_10);
    expect(segunda.estado).toBe(201);
    expect(segunda.cuerpo.sesion.numero).toBe(2);
  });

  it("no reserva en un módulo abandonado ni con una profesional de baja", async () => {
    const p = await preparar();
    await crearInscripcion(p.db, p.persona.id, p.version.id, {
      estado: "abandonado",
    });
    const abandonado = await p.reservar(p.entorno, LUNES_10);
    expect(abandonado.estado).toBe(409);
    expect(abandonado.cuerpo.error.codigo).toBe("modulo_abandonado");

    const otro = await p.otroBuilder();
    await p.db.consultar(
      "update profesionales set estado = 'baja' where id = $1",
      [p.profesional.id],
    );
    const baja = await p.reservar(otro.entorno, LUNES_10);
    expect(baja.estado).toBe(409);
    expect(baja.cuerpo.error.codigo).toBe("profesional_baja");
  });

  it("no reserva más sesiones que las del módulo", async () => {
    const p = await preparar();
    const inscripcion = await crearInscripcion(
      p.db,
      p.persona.id,
      p.version.id,
    );
    for (let numero = 1; numero <= 5; numero++) {
      await crearSesion(p.db, inscripcion, p.profesional.id, {
        numero,
        estado: "confirmada",
        inicia_en: new Date(
          Date.parse("2026-11-02T14:00:00Z") + numero * 24 * HORA,
        ),
      });
    }
    const r = await p.reservar(p.entorno, LUNES_10);
    expect(r.estado).toBe(409);
    expect(r.cuerpo.error.codigo).toBe("modulo_completo");
  });

  it("avisa a la profesional y, la primera vez con ella, deja la asignación para el sitio de pacientes", async () => {
    const p = await preparar();
    const r = await p.reservar(p.entorno, LUNES_10);
    const avisos = await p.db.consultar<{
      persona_id: string;
      tipo: string;
      datos: Record<string, unknown>;
    }>("select persona_id, tipo, datos from avisos");
    expect(avisos).toEqual([
      {
        persona_id: p.profesional.persona_id,
        tipo: "nueva_reserva",
        datos: {
          sesionId: r.cuerpo.sesion.id,
          builder: "Builder Ejemplo",
          modulo: "Módulo de ejemplo",
          iniciaEn: LUNES_10,
          numero: 1,
          total: 5,
        },
      },
    ]);

    const mensajes = await p.db.consultar<{ tipo: string; datos: unknown }>(
      "select tipo, datos from mensajes_salida",
    );
    expect(mensajes).toEqual([
      {
        tipo: "asignacion",
        datos: {
          tipo: "asignacion",
          codigo: p.persona.codigo_paciente,
          profesional: p.profesional.id,
        },
      },
    ]);

    // Otra reserva con la misma profesional no repite la asignación.
    p.base.avanzar(15 * MINUTO);
    expect((await p.reservar(p.entorno, LUNES_11)).estado).toBe(201);
    const [{ n }] = await p.db.consultar<{ n: number }>(
      "select count(*)::int as n from mensajes_salida",
    );
    expect(n).toBe(1);
  });

  it("solo un builder reserva, y un módulo que no existe responde 404", async () => {
    const p = await preparar();
    const profesional = p.base.como({
      id: p.profesional.persona_id!,
      correo: p.profesional.correo,
      rol: "profesional",
      profesionalId: p.profesional.id,
    });
    expect((await p.reservar(profesional, LUNES_10)).estado).toBe(403);
    expect((await p.reservar(p.base, LUNES_10)).estado).toBe(401);
    expect(
      (
        await p.reservar(
          p.entorno,
          LUNES_10,
          "00000000-0000-4000-8000-000000000000",
        )
      ).estado,
    ).toBe(404);
    expect((await p.reservar(p.entorno, LUNES_10, "no-es-un-id")).estado).toBe(
      404,
    );
  });
});

describe("Reprogramar", () => {
  it("CP-F-02 · con más de 24 h el cambio es gratis y el pago pasa a la nueva fecha", async () => {
    const p = await preparar();
    const { sesion, pago } = await p.sesionPagada();

    const r = await reprogramar(p.entorno, sesion.id, MARTES_10);
    expect(r.estado).toBe(200);
    expect(r.cuerpo.sesion).toMatchObject({
      id: sesion.id,
      iniciaEn: MARTES_10,
      estado: "reservada",
    });

    const movida = await p.leerSesion(sesion.id);
    expect(movida.inicia_en).toEqual(new Date(MARTES_10));
    expect(movida.faltas).toBe(0);
    const pagos = await p.db.consultar<{
      id: string;
      sesion_id: string;
      estado: string;
    }>("select id, sesion_id, estado from pagos");
    expect(pagos).toEqual([
      { id: pago.id, sesion_id: sesion.id, estado: "protegido" },
    ]);
  });

  it("CP-F-02 · a 24 h exactas todavía es gratis", async () => {
    const p = await preparar();
    const { sesion } = await p.sesionPagada();
    p.base.avanzar(Date.parse(LUNES_10) - Date.parse(AHORA) - 24 * HORA);
    const r = await reprogramar(p.entorno, sesion.id, MARTES_10);
    expect(r.estado).toBe(200);
    expect((await p.leerSesion(sesion.id)).faltas).toBe(0);
  });

  it("CP-F-03 · con menos de 24 h avisa antes que cuenta como su primera falta y la cambia sin cobrar de nuevo", async () => {
    const p = await preparar();
    const { sesion, inscripcion } = await p.sesionPagada();
    p.base.avanzar(Date.parse(LUNES_10) - Date.parse(AHORA) - 24 * HORA + 1000);

    const aviso = await reprogramar(p.entorno, sesion.id, MARTES_10);
    expect(aviso.estado).toBe(409);
    expect(aviso.cuerpo.error.codigo).toBe("cuenta_como_falta");
    expect(aviso.cuerpo.error.mensaje).toMatch(/primera falta/);
    expect((await p.leerSesion(sesion.id)).inicia_en).toEqual(
      new Date(LUNES_10),
    );

    const r = await reprogramar(p.entorno, sesion.id, MARTES_10, true);
    expect(r.estado).toBe(200);
    const movida = await p.leerSesion(sesion.id);
    expect(movida.inicia_en).toEqual(new Date(MARTES_10));
    expect(movida.faltas).toBe(1);
    const [insc] = await p.db.consultar<{ faltas: number }>(
      "select faltas from inscripciones where id = $1",
      [inscripcion.id],
    );
    expect(insc.faltas).toBe(1);
    const [{ n }] = await p.db.consultar<{ n: number }>(
      "select count(*)::int as n from pagos",
    );
    expect(n).toBe(1);
  });

  it("CP-F-07 · desde otro dispositivo se ve el horario nuevo", async () => {
    const p = await preparar();
    const { sesion } = await p.sesionPagada();
    expect((await reprogramar(p.entorno, sesion.id, MARTES_10)).estado).toBe(
      200,
    );

    // Otro dispositivo: la misma cuenta, sin nada guardado en el navegador.
    const otroDispositivo = p.base.como(identidadDe(p.persona));
    const r = await otroDispositivo.pedir("GET", "/api/mis-sesiones");
    expect(r.estado).toBe(200);
    expect(r.cuerpo.sesiones).toHaveLength(1);
    expect(r.cuerpo.sesiones[0]).toMatchObject({
      id: sesion.id,
      iniciaEn: MARTES_10,
    });
  });

  it("CP-F-08 · con la oportunidad ya usada y menos de 24 h no se puede, ni con la dirección directa, y explica por qué", async () => {
    const p = await preparar();
    const { sesion } = await p.sesionPagada({ faltas: 1 });
    p.base.avanzar(Date.parse(LUNES_10) - Date.parse(AHORA) - 2 * HORA);

    const r = await reprogramar(p.entorno, sesion.id, MARTES_10, true);
    expect(r.estado).toBe(409);
    expect(r.cuerpo.error.codigo).toBe("oportunidad_usada");
    expect(r.cuerpo.error.mensaje).toMatch(/asistir a la hora prevista/);
    expect(await p.leerSesion(sesion.id)).toMatchObject({
      inicia_en: new Date(LUNES_10),
      estado: "reservada",
      faltas: 1,
    });

    const lista = await p.entorno.pedir("GET", "/api/mis-sesiones");
    expect(lista.cuerpo.sesiones[0].reprogramar).toEqual({
      puede: false,
      motivo: "oportunidad_usada",
    });
  });

  it("CP-F-08 · con el módulo completo las faltas se cuentan en todo el módulo", async () => {
    const p = await preparar();
    const { sesion, inscripcion } = await p.sesionPagada({}, "completo");
    await p.db.consultar("update inscripciones set faltas = 1 where id = $1", [
      inscripcion.id,
    ]);
    p.base.avanzar(Date.parse(LUNES_10) - Date.parse(AHORA) - 2 * HORA);
    const r = await reprogramar(p.entorno, sesion.id, MARTES_10, true);
    expect(r.estado).toBe(409);
    expect(r.cuerpo.error.codigo).toBe("oportunidad_usada");
  });

  it("CP-F-09 · no deja dos módulos a la misma hora, al reservar ni al reprogramar; el mismo día a otra hora sí", async () => {
    const p = await preparar();
    const { sesion } = await p.sesionPagada();

    // Otro módulo, con otra profesional y las mismas horas abiertas.
    const otra = await crearProfesional(p.db);
    const otroModulo = await crearModuloPublicado(p.db, otra.id);
    await p.abrir(otra.id, LUNES_10, LUNES_11, MARTES_10);

    expect(await p.horarios(p.entorno, otroModulo.modulo_id)).toEqual([
      LUNES_11,
      MARTES_10,
    ]);
    const choque = await p.reservar(p.entorno, LUNES_10, otroModulo.modulo_id);
    expect(choque.estado).toBe(409);
    expect(choque.cuerpo.error.codigo).toBe("choque_propio");
    expect(choque.cuerpo.error.sesion).toEqual({
      id: sesion.id,
      iniciaEn: LUNES_10,
      modulo: "Módulo de ejemplo",
    });

    const otraHora = await p.reservar(
      p.entorno,
      LUNES_11,
      otroModulo.modulo_id,
    );
    expect(otraHora.estado).toBe(201);

    // Reprogramar el primero a la hora del segundo tampoco.
    const r = await reprogramar(p.entorno, sesion.id, LUNES_11);
    expect(r.estado).toBe(409);
    expect(r.cuerpo.error.codigo).toBe("choque_propio");
    expect(r.cuerpo.error.sesion.id).toBe(otraHora.cuerpo.sesion.id);
    expect((await p.leerSesion(sesion.id)).inicia_en).toEqual(
      new Date(LUNES_10),
    );
  });

  it("CP-H-13 · pasados 5 minutos sin que la profesional la inicie, se ve «no realizada» y no se puede confirmar", async () => {
    const p = await preparar();
    const { sesion } = await p.sesionPagada();
    p.base.avanzar(Date.parse(LUNES_10) - Date.parse(AHORA) + 5 * MINUTO);
    let r = await p.entorno.pedir("GET", "/api/mis-sesiones");
    expect(r.cuerpo.sesiones[0]).toMatchObject({
      estado: "reservada",
      puedeConfirmar: false,
    });

    p.base.avanzar(1000);
    r = await p.entorno.pedir("GET", "/api/mis-sesiones");
    expect(r.cuerpo.sesiones[0]).toMatchObject({
      id: sesion.id,
      estado: "no_iniciada",
      puedeConfirmar: false,
      reprogramar: { puede: true, cuentaComoFalta: false },
    });

    // Iniciada por la profesional, sí puede confirmar.
    await p.db.consultar(
      "update sesiones set estado = 'iniciada', iniciada_en = $2 where id = $1",
      [sesion.id, LUNES_10],
    );
    r = await p.entorno.pedir("GET", "/api/mis-sesiones");
    expect(r.cuerpo.sesiones[0]).toMatchObject({
      estado: "iniciada",
      puedeConfirmar: true,
    });
  });

  it("CP-H-14 · tras la primera falta, repone dentro de las 48 h sin pagar de nuevo y se borra la fecha de la falta", async () => {
    const p = await preparar();
    const faltaEn = new Date(Date.parse(LUNES_10) + 20 * MINUTO);
    const { sesion, pago } = await p.sesionPagada({
      estado: "falta",
      faltas: 1,
      falta_en: faltaEn,
      reponer_hasta: new Date(faltaEn.getTime() + 48 * HORA),
    });
    p.base.avanzar(faltaEn.getTime() - Date.parse(AHORA) + HORA);

    const r = await reprogramar(
      p.entorno,
      sesion.id,
      "2026-12-23T14:00:00.000Z",
    );
    expect(r.estado).toBe(409); // el miércoles no está abierto
    await p.abrir(p.profesional.id, "2026-12-23T14:00:00.000Z");
    const ok = await reprogramar(
      p.entorno,
      sesion.id,
      "2026-12-23T14:00:00.000Z",
    );
    expect(ok.estado).toBe(200);
    expect(await p.leerSesion(sesion.id)).toMatchObject({
      estado: "reservada",
      inicia_en: new Date("2026-12-23T14:00:00.000Z"),
      faltas: 1,
      falta_en: null,
      reponer_hasta: null,
    });
    const pagos = await p.db.consultar<{ id: string }>("select id from pagos");
    expect(pagos).toEqual([{ id: pago.id }]);
  });

  it("CP-I-02 · si la profesional no la inició, reprograma sin pagar de nuevo, sin falta y sin plazo", async () => {
    const p = await preparar();
    const { sesion } = await p.sesionPagada({ estado: "no_iniciada" });
    await p.abrir(p.profesional.id, "2027-01-04T14:00:00.000Z");
    // Una semana después sigue pudiendo.
    p.base.avanzar(Date.parse(LUNES_10) - Date.parse(AHORA) + 7 * 24 * HORA);
    const r = await reprogramar(
      p.entorno,
      sesion.id,
      "2027-01-04T14:00:00.000Z",
    );
    expect(r.estado).toBe(200);
    expect(await p.leerSesion(sesion.id)).toMatchObject({
      estado: "reservada",
      faltas: 0,
    });
  });

  it("CP-I-02 · una reservada que nadie inició pasados 5 minutos también se reprograma sin falta", async () => {
    const p = await preparar();
    const { sesion } = await p.sesionPagada();
    p.base.avanzar(
      Date.parse(LUNES_10) - Date.parse(AHORA) + 5 * MINUTO + 1000,
    );
    const r = await reprogramar(p.entorno, sesion.id, MARTES_10);
    expect(r.estado).toBe(200);
    expect(await p.leerSesion(sesion.id)).toMatchObject({
      estado: "reservada",
      faltas: 0,
    });
  });

  it("CP-M-23 · la casilla anterior vuelve a estar disponible y la nueva queda ocupada", async () => {
    const p = await preparar();
    const { sesion } = await p.sesionPagada();
    const otro = await p.otroBuilder();
    expect(await p.horarios(otro.entorno)).not.toContain(LUNES_10);
    expect(await p.horarios(otro.entorno)).toContain(MARTES_10);

    expect((await reprogramar(p.entorno, sesion.id, MARTES_10)).estado).toBe(
      200,
    );
    const libres = await p.horarios(otro.entorno);
    expect(libres).toContain(LUNES_10);
    expect(libres).not.toContain(MARTES_10);
  });

  it("CP-M-23 · el plazo de 48 h para reponer es exacto", async () => {
    const p = await preparar();
    const faltaEn = new Date(Date.parse(LUNES_10) + 20 * MINUTO);
    const datos = {
      estado: "falta" as const,
      faltas: 1,
      falta_en: faltaEn,
      reponer_hasta: new Date(faltaEn.getTime() + 48 * HORA),
    };
    const { sesion } = await p.sesionPagada(datos);
    await p.abrir(p.profesional.id, "2026-12-28T14:00:00.000Z");
    p.base.avanzar(faltaEn.getTime() + 48 * HORA - Date.parse(AHORA) + 1000);

    const tarde = await reprogramar(
      p.entorno,
      sesion.id,
      "2026-12-28T14:00:00.000Z",
    );
    expect(tarde.estado).toBe(409);
    expect(tarde.cuerpo.error.codigo).toBe("reposicion_vencida");

    p.base.avanzar(-1000);
    const justo = await reprogramar(
      p.entorno,
      sesion.id,
      "2026-12-28T14:00:00.000Z",
    );
    expect(justo.estado).toBe(200);
  });

  it("nadie puede reprogramar la sesión de otra persona (404)", async () => {
    const p = await preparar();
    const { sesion } = await p.sesionPagada();
    const otro = await p.otroBuilder();
    const r = await reprogramar(otro.entorno, sesion.id, MARTES_10);
    expect(r.estado).toBe(404);
    expect((await p.leerSesion(sesion.id)).inicia_en).toEqual(
      new Date(LUNES_10),
    );
    expect(
      (await reprogramar(otro.entorno, "no-es-un-id", MARTES_10)).estado,
    ).toBe(404);
    const lista = await otro.entorno.pedir("GET", "/api/mis-sesiones");
    expect(lista.cuerpo.sesiones).toEqual([]);
  });

  it("no reprograma en un módulo abandonado, una sesión sin pagar ni una que ya empezó", async () => {
    const p = await preparar();
    const { sesion, inscripcion } = await p.sesionPagada();
    await p.db.consultar(
      "update inscripciones set estado = 'abandonado' where id = $1",
      [inscripcion.id],
    );
    const abandonado = await reprogramar(p.entorno, sesion.id, MARTES_10);
    expect(abandonado.estado).toBe(409);
    expect(abandonado.cuerpo.error.codigo).toBe("modulo_abandonado");

    const otro = await p.otroBuilder();
    const retenida = await p.reservar(otro.entorno, LUNES_12);
    const sinPagar = await reprogramar(
      otro.entorno,
      retenida.cuerpo.sesion.id,
      MARTES_10,
    );
    expect(sinPagar.estado).toBe(409);
    expect(sinPagar.cuerpo.error.codigo).toBe("no_reprogramable");

    await p.db.consultar(
      "update inscripciones set estado = 'en_curso' where id = $1",
      [inscripcion.id],
    );
    p.base.avanzar(Date.parse(LUNES_10) - Date.parse(AHORA) + MINUTO);
    const empezo = await reprogramar(p.entorno, sesion.id, MARTES_10, true);
    expect(empezo.estado).toBe(409);
    expect(empezo.cuerpo.error.codigo).toBe("ya_empezo");
  });

  it("avisa a la profesional y al builder, y deja constancia en el historial", async () => {
    const p = await preparar();
    const { sesion } = await p.sesionPagada();
    expect((await reprogramar(p.entorno, sesion.id, MARTES_10)).estado).toBe(
      200,
    );
    const avisos = await p.db.consultar<{ persona_id: string; tipo: string }>(
      "select persona_id, tipo from avisos order by tipo",
    );
    expect(avisos).toEqual([
      { persona_id: p.profesional.persona_id, tipo: "nueva_reserva" },
      { persona_id: p.persona.id, tipo: "sesion_pagada" },
    ]);
    const cambios = await p.db.consultar<{
      accion: string;
      objeto: string;
      quien: string;
    }>("select accion, objeto, quien from cambios");
    expect(cambios).toEqual([
      {
        accion: "sesion.reprogramar",
        objeto: `sesiones/${sesion.id}`,
        quien: p.persona.id,
      },
    ]);
  });
});

describe("Cruce que detecta la base", () => {
  it("reconoce la restricción de cada lado, con PGlite y con postgres.js", async () => {
    const p = await preparar();
    const inscripcion = await crearInscripcion(
      p.db,
      p.persona.id,
      p.version.id,
    );
    await crearSesion(p.db, inscripcion, p.profesional.id, {
      inicia_en: new Date(LUNES_10),
    });
    const otro = await p.otroBuilder();
    const otra = await crearInscripcion(p.db, otro.persona.id, p.version.id);
    const error = await crearSesion(p.db, otra, p.profesional.id, {
      inicia_en: new Date(LUNES_10),
    }).catch((e: unknown) => e);
    expect(cruceDeLaBase(error)).toBe("profesional");

    expect(
      cruceDeLaBase({
        code: "23P01",
        constraint_name: "sesiones_builder_sin_cruce",
      }),
    ).toBe("builder");
    expect(
      cruceDeLaBase({
        code: "23505",
        constraint: "sesiones_builder_sin_cruce",
      }),
    ).toBeNull();
    expect(cruceDeLaBase(new Error("otra cosa"))).toBeNull();
  });

  it("los horarios usan la duración de la versión en la que ya está inscrito", async () => {
    const p = await preparar();
    // Inscrito en una versión de 2 horas; después se publica otra de 50 minutos.
    const [larga] = await p.db.consultar<{ id: string }>(
      `insert into versiones_modulo (modulo_id, numero, nombre, sesiones, minutos, capa, estado, publicada_en)
       values ($1, 2, 'Módulo de ejemplo', 5, 120, 'runtime', 'publicada', $2) returning id`,
      [p.version.modulo_id, AHORA],
    );
    await crearInscripcion(p.db, p.persona.id, larga.id);
    await p.db.consultar(
      `insert into versiones_modulo (modulo_id, numero, nombre, sesiones, minutos, capa, estado, publicada_en)
       values ($1, 3, 'Módulo de ejemplo', 5, 50, 'runtime', 'publicada', $2)`,
      [p.version.modulo_id, AHORA],
    );
    const r = await p.entorno.pedir(
      "GET",
      `/api/modulos/${p.version.modulo_id}/horarios`,
    );
    expect(r.cuerpo.minutos).toBe(120);
    // Una sesión de 2 horas necesita dos casillas seguidas: el viernes solo hay una.
    expect(r.cuerpo.horarios).not.toContain(VIERNES);
    expect(r.cuerpo.horarios).toContain(LUNES_10);
    const viernes = await p.reservar(p.entorno, VIERNES);
    expect(viernes.cuerpo.error.codigo).toBe("horario_no_disponible");
  });
});
