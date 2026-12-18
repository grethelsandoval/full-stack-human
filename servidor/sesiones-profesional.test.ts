/**
 * La profesional solo ve sus sesiones, y la pantalla lee de aquí
 * la sala, el margen de inicio y la falta.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { crearEntorno, type Entorno } from "../pruebas/entorno.ts";
import {
  crearInscripcion,
  crearModuloPublicado,
  crearPago,
  crearPersona,
  crearProfesional,
  crearSesion,
} from "../pruebas/semillas.ts";
import type { Db } from "./comun/db.ts";
import type { Identidad } from "./comun/tipos.ts";
import type {
  Inscripcion,
  Persona,
  Profesional as DatosProfesional,
} from "./comun/tablas.ts";

const AHORA = "2026-12-17T12:00:00.000Z";
const MINUTO = 60_000;
const INICIA = "2026-12-18T15:00:00.000Z";

let entorno: Entorno;
let db: Db;
let profesional: DatosProfesional;
let inscripcion: Inscripcion;
let persona: Persona;
let prof: Entorno;
let ahora: number;

beforeEach(async () => {
  ahora = Date.parse(AHORA);
  entorno = await crearEntorno({ ahora: AHORA });
  db = entorno.contexto.db;
  profesional = await crearProfesional(db, {
    nombre: "Profesional 1",
    zona: "America/La_Paz",
    sala_meet: "https://meet.ejemplo.com/sala-1",
  });
  const version = await crearModuloPublicado(db, profesional.id, {
    nombre: "Regulación de metas",
    sesiones: 5,
    minutos: 50,
  });
  persona = await crearPersona(db, { nombre: "Builder Ejemplo" });
  inscripcion = await crearInscripcion(db, persona.id, version.id);
  prof = entorno.como(identidadDe(profesional));
});

afterEach(async () => {
  await entorno.cerrar();
});

function identidadDe(quien: DatosProfesional): Identidad {
  return {
    id: quien.persona_id ?? "",
    correo: quien.correo,
    rol: "profesional",
    profesionalId: quien.id,
  };
}

function irA(iso: string) {
  const destino = Date.parse(iso);
  entorno.avanzar(destino - ahora);
  ahora = destino;
}

async function programar(de: {
  profesional: DatosProfesional;
  inscripcion: Inscripcion;
  iniciaEn?: string;
  numero?: number;
}) {
  const sesion = await crearSesion(db, de.inscripcion, de.profesional.id, {
    numero: de.numero ?? 1,
    inicia_en: new Date(de.iniciaEn ?? INICIA),
    estado: "reservada",
    minutos: 50,
  });
  await crearPago(db, sesion);
  return sesion;
}

describe("sesiones de la profesional", () => {
  it("solo aparecen sus sesiones", async () => {
    const suya = await programar({ profesional, inscripcion, numero: 1 });
    const otraProfesional = await crearProfesional(db, { nombre: "Profesional 2" });
    const otraPersona = await crearPersona(db, { nombre: "Otra Persona" });
    const otraVersion = await crearModuloPublicado(db, otraProfesional.id, {
      nombre: "Otro módulo",
    });
    const otraInscripcion = await crearInscripcion(
      db,
      otraPersona.id,
      otraVersion.id,
    );
    const ajena = await programar({
      profesional: otraProfesional,
      inscripcion: otraInscripcion,
      iniciaEn: "2026-12-18T16:00:00.000Z",
      numero: 1,
    });

    const semana = await prof.pedir("GET", "/api/profesional/semana");
    expect(semana.estado).toBe(200);
    const ids = semana.cuerpo.dias.flatMap(
      (dia: { sesiones: { id: string }[] }) => dia.sesiones.map((s) => s.id),
    );
    expect(ids).toContain(suya.id);
    expect(ids).not.toContain(ajena.id);
    expect(JSON.stringify(semana.cuerpo)).not.toContain("Otra Persona");
    expect(JSON.stringify(semana.cuerpo)).not.toContain(otraPersona.correo);

    const detalleAjeno = await prof.pedir(
      "GET",
      `/api/profesional/sesiones/${ajena.id}`,
    );
    expect(detalleAjeno.estado).toBe(404);
    expect(
      (await prof.pedir("GET", "/api/profesional/sesiones/no-es-un-id")).estado,
    ).toBe(404);

    const comoBuilder = entorno.como({
      id: persona.id,
      correo: persona.correo ?? "builder@ejemplo.com",
      rol: "builder",
    });
    expect((await comoBuilder.pedir("GET", "/api/profesional/semana")).estado).toBe(
      403,
    );

    const detalle = await prof.pedir("GET", `/api/profesional/sesiones/${suya.id}`);
    expect(detalle.estado).toBe(200);
    expect(detalle.cuerpo).toMatchObject({
      id: suya.id,
      modulo: "Regulación de metas",
      numero: 1,
      total: 5,
      builder: "Builder Ejemplo",
    });
  });

  it("la sala se abre 10 minutos antes y el inicio solo cabe en el margen de 5", async () => {
    const sesion = await programar({ profesional, inscripcion });
    const ver = async () => {
      const respuesta = await prof.pedir(
        "GET",
        `/api/profesional/sesiones/${sesion.id}`,
      );
      expect(respuesta.estado).toBe(200);
      return respuesta.cuerpo;
    };

    irA(new Date(Date.parse(INICIA) - 10 * MINUTO - 1000).toISOString());
    expect(await ver()).toMatchObject({ salaAbierta: false, puedeIniciar: false });

    irA(new Date(Date.parse(INICIA) - 10 * MINUTO).toISOString());
    expect(await ver()).toMatchObject({
      salaAbierta: true,
      puedeIniciar: false,
      estado: "reservada",
    });

    irA(new Date(Date.parse(INICIA) - 5 * MINUTO).toISOString());
    expect(await ver()).toMatchObject({ puedeIniciar: true, estado: "reservada" });

    irA(new Date(Date.parse(INICIA) + 5 * MINUTO).toISOString());
    expect(await ver()).toMatchObject({ puedeIniciar: true, estado: "reservada" });

    irA(new Date(Date.parse(INICIA) + 5 * MINUTO + 1000).toISOString());
    expect(await ver()).toMatchObject({
      puedeIniciar: false,
      estado: "no_iniciada",
      salaAbierta: true,
    });

    irA(new Date(Date.parse(INICIA) + 50 * MINUTO).toISOString());
    expect((await ver()).salaAbierta).toBe(false);
  });

  it("la falta se ofrece desde 15 minutos después de la hora, ya iniciada", async () => {
    const sesion = await programar({ profesional, inscripcion });
    irA(INICIA);
    expect((await prof.pedir("POST", `/api/sesiones/${sesion.id}/iniciar`)).estado).toBe(
      200,
    );

    const ver = async () => {
      const respuesta = await prof.pedir(
        "GET",
        `/api/profesional/sesiones/${sesion.id}`,
      );
      expect(respuesta.estado).toBe(200);
      return respuesta.cuerpo;
    };

    irA(new Date(Date.parse(INICIA) + 15 * MINUTO - 1000).toISOString());
    expect(await ver()).toMatchObject({
      estado: "iniciada",
      puedeRegistrarFalta: false,
      puedeIniciar: false,
    });

    irA(new Date(Date.parse(INICIA) + 15 * MINUTO).toISOString());
    expect(await ver()).toMatchObject({
      estado: "iniciada",
      puedeRegistrarFalta: true,
    });
  });
});
