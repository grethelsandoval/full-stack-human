/**
 * Horarios de la profesional: abrir y cerrar casillas de una hora.
 * La pantalla se prueba en `calendario.test.tsx`; aquí, el servidor.
 */
import { onTestFinished, describe, expect, it } from "vitest";
import { crearEntorno, type Entorno } from "../pruebas/entorno.ts";
import {
  crearModuloPublicado,
  crearPersona,
  crearProfesional,
} from "../pruebas/semillas.ts";
import type { Identidad } from "./comun/tipos.ts";
import type { Persona, Profesional } from "./comun/tablas.ts";

// Jueves 17 de diciembre de 2026, 8:00 en La Paz (UTC−4).
const AHORA = "2026-12-17T12:00:00.000Z";
const HORA = 60 * 60 * 1000;

/** Viernes 18, 10:00 en La Paz. */
const VIERNES_10 = "2026-12-18T14:00:00.000Z";
const VIERNES_1030 = "2026-12-18T14:30:00.000Z";
const VIERNES_08 = "2026-12-18T12:00:00.000Z";
const VIERNES_20 = "2026-12-19T00:00:00.000Z";
const VIERNES_07 = "2026-12-18T11:00:00.000Z";
const VIERNES_21 = "2026-12-19T01:00:00.000Z";
const SABADO_10 = "2026-12-19T14:00:00.000Z";
/** Jueves 17, 8:00: la hora en curso ya no se toca. */
const HOY_08 = AHORA;
/** Lunes 21, 10:00 y 11:00 en La Paz. Una sesión de 90 min ocupa las dos. */
const LUNES_10 = "2026-12-21T14:00:00.000Z";
const LUNES_11 = "2026-12-21T15:00:00.000Z";

const identidadProfesional = (profesional: Profesional): Identidad => ({
  id: profesional.persona_id ?? "",
  correo: profesional.correo,
  rol: "profesional",
  profesionalId: profesional.id,
});

const identidadBuilder = (persona: Persona): Identidad => ({
  id: persona.id,
  correo: persona.correo ?? "builder@ejemplo.com",
  rol: "builder",
});

async function preparar(zona = "America/La_Paz") {
  const base = await crearEntorno({ ahora: AHORA });
  onTestFinished(() => base.cerrar());
  const db = base.contexto.db;
  const profesional = await crearProfesional(db, { zona });
  const version = await crearModuloPublicado(db, profesional.id);
  const persona = await crearPersona(db);
  const prof = base.como(identidadProfesional(profesional));
  const builder = base.como(identidadBuilder(persona));

  const abrir = (iniciaEn: string, abierta = true, quien: Entorno = prof) =>
    quien.pedir("PUT", "/api/profesional/casillas", { iniciaEn, abierta });

  const horarios = async (quien: Entorno = builder) => {
    const respuesta = await quien.pedir(
      "GET",
      `/api/modulos/${version.modulo_id}/horarios`,
    );
    expect(respuesta.estado).toBe(200);
    return respuesta.cuerpo.horarios as string[];
  };

  const contar = async (tabla: "casillas" | "sesiones", iniciaEn: string) => {
    const filtro =
      tabla === "sesiones"
        ? "and estado in ('retenida', 'reservada', 'iniciada', 'confirmada', 'sin_respuesta')"
        : "";
    return (
      await db.consultar<{ n: number }>(
        `select count(*)::int as n from ${tabla}
         where profesional_id = $1 and inicia_en = $2 ${filtro}`,
        [profesional.id, iniciaEn],
      )
    )[0].n;
  };

  return {
    base,
    db,
    profesional,
    version,
    persona,
    prof,
    builder,
    abrir,
    horarios,
    contar,
  };
}

/** Lunes 21 a las 8:00 en La Paz, y las horas siguientes. */
const lunesEnPunto = (horaLocal: number) =>
  new Date(Date.parse("2026-12-21T12:00:00.000Z") + (horaLocal - 8) * HORA).toISOString();

describe("Disponibilidad de la profesional", () => {
  it("abre y cierra casillas de una hora en su zona, de lunes a viernes entre las 8:00 y las 20:00", async () => {
    const p = await preparar();
    const abierta = await p.abrir(VIERNES_10);
    expect(abierta.estado).toBe(200);
    expect(abierta.cuerpo).toEqual({ iniciaEn: VIERNES_10, abierta: true });
    expect(await p.horarios()).toContain(VIERNES_10);

    const otraVez = await p.abrir(VIERNES_10);
    expect(otraVez.estado).toBe(200);
    expect(await p.contar("casillas", VIERNES_10)).toBe(1);

    for (const hora of [VIERNES_08, VIERNES_20]) {
      expect((await p.abrir(hora)).estado).toBe(200);
    }

    const semana = await p.prof.pedir("GET", "/api/profesional/calendario");
    expect(semana.estado).toBe(200);
    expect(semana.cuerpo).toMatchObject({
      zona: "America/La_Paz",
      ahora: AHORA,
      lunes: "2026-12-14",
      dias: [
        "2026-12-14",
        "2026-12-15",
        "2026-12-16",
        "2026-12-17",
        "2026-12-18",
      ],
      anterior: null,
      siguiente: "2026-12-21",
    });
    expect(semana.cuerpo.horas).toEqual([
      "08:00",
      "09:00",
      "10:00",
      "11:00",
      "12:00",
      "13:00",
      "14:00",
      "15:00",
      "16:00",
      "17:00",
      "18:00",
      "19:00",
      "20:00",
    ]);
    expect(semana.cuerpo.casillas).toHaveLength(5 * 13);
    expect(
      semana.cuerpo.casillas.find(
        (casilla: { iniciaEn: string }) => casilla.iniciaEn === VIERNES_10,
      ),
    ).toMatchObject({
      iniciaEn: VIERNES_10,
      dia: "2026-12-18",
      hora: "10:00",
      abierta: true,
      pasada: false,
      sesion: null,
    });

    const cerrada = await p.abrir(VIERNES_10, false);
    expect(cerrada.estado).toBe(200);
    expect(cerrada.cuerpo).toEqual({ iniciaEn: VIERNES_10, abierta: false });
    expect(await p.horarios()).not.toContain(VIERNES_10);
    expect(await p.contar("casillas", VIERNES_10)).toBe(0);

    const rechazos: [string, string][] = [
      [VIERNES_1030, "Los horarios son de una hora en punto."],
      [SABADO_10, "Los horarios son de lunes a viernes."],
      [VIERNES_07, "Los horarios van de las 8:00 a las 20:00."],
      [VIERNES_21, "Los horarios van de las 8:00 a las 20:00."],
      [HOY_08, "Ese horario ya pasó. Solo puedes abrir horarios futuros."],
    ];
    for (const [hora, mensaje] of rechazos) {
      const respuesta = await p.abrir(hora);
      expect(respuesta.estado).toBe(422);
      expect(respuesta.cuerpo.error.mensaje).toBe(mensaje);
      expect(await p.contar("casillas", hora)).toBe(0);
    }
  });

  it("cuenta las horas en la zona de la profesional, no en UTC", async () => {
    const p = await preparar("America/Mexico_City");
    // 10:00 en Ciudad de México.
    const diez = "2026-12-18T16:00:00.000Z";
    expect((await p.abrir(diez)).estado).toBe(200);
    // 7:00 allá: es una hora en punto en UTC, pero queda fuera de su día.
    const siete = "2026-12-18T13:00:00.000Z";
    const respuesta = await p.abrir(siete);
    expect(respuesta.estado).toBe(422);
    expect(respuesta.cuerpo.error.mensaje).toBe(
      "Los horarios van de las 8:00 a las 20:00.",
    );

    const semana = await p.prof.pedir(
      "GET",
      "/api/profesional/calendario?semana=2026-12-18",
    );
    expect(semana.estado).toBe(200);
    expect(semana.cuerpo.zona).toBe("America/Mexico_City");
    expect(
      semana.cuerpo.casillas.find(
        (casilla: { iniciaEn: string }) => casilla.iniciaEn === diez,
      ),
    ).toMatchObject({ hora: "10:00", dia: "2026-12-18", abierta: true });
  });

  it("no deja cambiar una casilla reservada ni una hora pasada", async () => {
    const p = await preparar();
    expect((await p.abrir(VIERNES_10)).estado).toBe(200);
    const reserva = await p.builder.pedir("POST", "/api/reservas", {
      moduloId: p.version.modulo_id,
      iniciaEn: VIERNES_10,
    });
    expect(reserva.estado).toBe(201);

    const cierre = await p.abrir(VIERNES_10, false);
    expect(cierre.estado).toBe(409);
    expect(cierre.cuerpo.error.mensaje).toBe(
      "Esa casilla tiene una sesión. No se puede cambiar.",
    );
    expect(await p.contar("casillas", VIERNES_10)).toBe(1);
    expect(await p.contar("sesiones", VIERNES_10)).toBe(1);

    await p.db.consultar(
      "insert into casillas (profesional_id, inicia_en) values ($1, $2)",
      [p.profesional.id, "2026-12-16T14:00:00.000Z"],
    );
    const pasada = await p.abrir("2026-12-16T14:00:00.000Z", false);
    expect(pasada.estado).toBe(422);
    expect(pasada.cuerpo.error.mensaje).toBe(
      "Ese horario ya pasó. Solo puedes abrir horarios futuros.",
    );
    expect(await p.contar("casillas", "2026-12-16T14:00:00.000Z")).toBe(1);
  });

  it("una sesión larga ocupa todas las casillas de hora que cubre", async () => {
    const p = await preparar();
    // Una versión publicada no se edita: el módulo largo nace con 90 minutos.
    const larga = await crearModuloPublicado(p.db, p.profesional.id, {
      minutos: 90,
      nombre: "Módulo largo",
    });
    expect((await p.abrir(LUNES_10)).estado).toBe(200);
    expect((await p.abrir(LUNES_11)).estado).toBe(200);
    const reserva = await p.builder.pedir("POST", "/api/reservas", {
      moduloId: larga.modulo_id,
      iniciaEn: LUNES_10,
    });
    expect(reserva.estado).toBe(201);

    const semana = await p.prof.pedir(
      "GET",
      "/api/profesional/calendario?semana=2026-12-21",
    );
    expect(semana.estado).toBe(200);
    const cubiertas = semana.cuerpo.casillas.filter(
      (casilla: { sesion: { id: string } | null }) => casilla.sesion,
    );
    expect(cubiertas.map((casilla: { iniciaEn: string }) => casilla.iniciaEn)).toEqual([
      LUNES_10,
      LUNES_11,
    ]);
    expect(new Set(cubiertas.map((casilla: { sesion: { id: string } }) => casilla.sesion.id)).size).toBe(1);

    const cierre = await p.abrir(LUNES_11, false);
    expect(cierre.estado).toBe(409);
    expect(await p.contar("casillas", LUNES_11)).toBe(1);
  });

  it("cerrar una casilla mientras alguien la reserva: gana una de las dos y nunca queda una sesión sin casilla", async () => {
    const p = await preparar();
    for (const horaLocal of [8, 9, 10, 11, 12]) {
      const hora = lunesEnPunto(horaLocal);
      const alumno = await crearPersona(p.db);
      const quien = p.base.como(identidadBuilder(alumno));
      expect((await p.abrir(hora)).estado).toBe(200);

      const [cierre, reserva] = await Promise.all([
        p.abrir(hora, false),
        quien.pedir("POST", "/api/reservas", {
          moduloId: p.version.modulo_id,
          iniciaEn: hora,
        }),
      ]);
      const exitos = [cierre.estado, reserva.estado].filter(
        (estado) => estado < 300,
      );
      expect(exitos).toHaveLength(1);

      const sesiones = await p.contar("sesiones", hora);
      const casillas = await p.contar("casillas", hora);
      if (reserva.estado < 300) {
        expect(sesiones).toBe(1);
        expect(casillas).toBe(1);
      } else {
        expect(sesiones).toBe(0);
        expect(casillas).toBe(0);
      }
    }
  });

  it("solo la profesional cambia sus propias casillas", async () => {
    const p = await preparar();
    expect((await p.abrir(VIERNES_10, true, p.builder)).estado).toBe(403);
    expect(await p.contar("casillas", VIERNES_10)).toBe(0);

    const otra = await crearProfesional(p.db);
    const ajena = p.base.como(identidadProfesional(otra));
    expect((await p.abrir(VIERNES_10, true, ajena)).estado).toBe(200);
    expect(await p.horarios()).not.toContain(VIERNES_10);
    expect(await p.contar("casillas", VIERNES_10)).toBe(0);
  });
});
