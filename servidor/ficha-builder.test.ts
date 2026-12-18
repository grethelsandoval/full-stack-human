// Ficha del builder: solo quien tuvo una sesión pagada con ella, y sin datos del sitio de pacientes.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
import type { Pago, Profesional } from "./comun/tablas.ts";

const AHORA = "2026-12-17T12:00:00.000Z";

const CLAVES_FICHA = [
  "edad",
  "moduloActual",
  "modulosPasados",
  "nombre",
  "profesion",
  "sitioPacientes",
];
const CLAVES_MODULO = ["completadas", "nombre", "total"];
const CLAVES_PASADO = ["detalle", "estado", "nombre"];

let entorno: Entorno;
let db: Db;
let profesional: Profesional;
let hora = 0;

beforeEach(async () => {
  entorno = await crearEntorno({ ahora: AHORA });
  db = entorno.contexto.db;
  profesional = await crearProfesional(db, { nombre: "Profesional 1" });
  hora = 0;
});

afterEach(() => {
  vi.unstubAllEnvs();
});

function identidadDe(quien: Profesional): Identidad {
  return {
    id: quien.persona_id ?? "",
    correo: quien.correo,
    rol: "profesional",
    profesionalId: quien.id,
  };
}

const prof = () => entorno.como(identidadDe(profesional));

/** Horas distintas para que las sesiones de la misma profesional no se crucen. */
function inicio() {
  hora += 1;
  return new Date(Date.UTC(2026, 11, 20, hora, 0, 0));
}

async function alumno(
  de: string,
  pago: Partial<Pago> | "ninguno" | "retenida" = {},
) {
  const persona = await crearPersona(db);
  const version = await crearModuloPublicado(db, de);
  const inscripcion = await crearInscripcion(db, persona.id, version.id);
  const cuando = inicio();
  if (pago === "retenida") {
    await crearSesion(db, inscripcion, de, {
      estado: "retenida",
      retenida_hasta: new Date(cuando.getTime() + 15 * 60 * 1000),
      inicia_en: cuando,
    });
    return { persona, sesion: null, inscripcion, version };
  }
  const sesion = await crearSesion(db, inscripcion, de, {
    estado: "reservada",
    inicia_en: cuando,
  });
  if (pago !== "ninguno") await crearPago(db, sesion, pago);
  return { persona, sesion, inscripcion, version };
}

function claves(valor: unknown): string[] {
  if (Array.isArray(valor)) return valor.flatMap(claves);
  if (valor !== null && typeof valor === "object") {
    return Object.entries(valor).flatMap(([clave, interior]) => [
      clave,
      ...claves(interior),
    ]);
  }
  return [];
}

describe("Psicóloga 8. Ficha del builder", () => {
  it("CP-M-35: un alumno que nunca reservó con ella no deja ver ningún dato", async () => {
    const ajeno = await crearPersona(db, {
      nombre: "Builder Ajeno",
      correo: "ajeno@ejemplo.com",
    });
    const sinReservar = await prof().pedir(
      "GET",
      `/api/profesional/builders/${ajeno.id}`,
    );
    expect(sinReservar.estado).toBe(404);
    expect(JSON.stringify(sinReservar.cuerpo)).not.toContain("Builder Ajeno");
    expect(JSON.stringify(sinReservar.cuerpo)).not.toContain("ajeno@ejemplo.com");
    expect(sinReservar.cuerpo).toEqual({
      error: {
        codigo: "no_encontrado",
        mensaje: "No encontramos lo que buscas.",
      },
    });

    const retenido = await alumno(profesional.id, "retenida");
    const sinPagar = await prof().pedir(
      "GET",
      `/api/profesional/builders/${retenido.persona.id}`,
    );
    expect(sinPagar.estado).toBe(404);
    expect(JSON.stringify(sinPagar.cuerpo)).not.toContain(retenido.persona.correo);

    const creado = await alumno(profesional.id, { estado: "creado" });
    expect(
      (await prof().pedir("GET", `/api/profesional/builders/${creado.persona.id}`))
        .estado,
    ).toBe(404);

    const devuelto = await alumno(profesional.id, { estado: "devuelto" });
    expect(
      (
        await prof().pedir(
          "GET",
          `/api/profesional/builders/${devuelto.persona.id}`,
        )
      ).estado,
    ).toBe(404);

    const otra = await crearProfesional(db, { nombre: "Profesional 2" });
    const deOtra = await alumno(otra.id, { estado: "protegido" });
    const cruce = await prof().pedir(
      "GET",
      `/api/profesional/builders/${deOtra.persona.id}`,
    );
    expect(cruce.estado).toBe(404);
    expect(JSON.stringify(cruce.cuerpo)).not.toContain(deOtra.persona.nombre);

    const suya = await alumno(profesional.id, { estado: "liberado" });
    const pasada = await prof().pedir(
      "GET",
      `/api/profesional/builders/${suya.persona.id}`,
    );
    expect(pasada.estado).toBe(200);
    expect(pasada.cuerpo.nombre).toBe(suya.persona.nombre);

    const completa = await alumno(profesional.id, {
      alcance: "completo",
      sesion_id: null,
      estado: "protegido",
    });
    expect(
      (
        await prof().pedir(
          "GET",
          `/api/profesional/builders/${completa.persona.id}`,
        )
      ).estado,
    ).toBe(200);

    const porSesionAjena = await prof().pedir(
      "GET",
      `/api/profesional/sesiones/${deOtra.sesion!.id}/builder`,
    );
    expect(porSesionAjena.estado).toBe(404);
    expect(JSON.stringify(porSesionAjena.cuerpo)).not.toContain(
      deOtra.persona.correo,
    );

    const porSesion = await prof().pedir(
      "GET",
      `/api/profesional/sesiones/${suya.sesion!.id}/builder`,
    );
    expect(porSesion.estado).toBe(200);
    expect(Object.keys(porSesion.cuerpo).sort()).toEqual(["id", "nombre"]);
    expect(porSesion.cuerpo).toEqual({
      id: suya.persona.id,
      nombre: suya.persona.nombre,
    });
    expect(JSON.stringify(porSesion.cuerpo)).not.toContain(suya.persona.correo);

    const comoBuilder = entorno.como({
      id: suya.persona.id,
      correo: suya.persona.correo ?? "builder@ejemplo.com",
      rol: "builder",
    });
    expect(
      (await comoBuilder.pedir("GET", `/api/profesional/builders/${suya.persona.id}`))
        .estado,
    ).toBe(403);
    expect(
      (
        await entorno
          .como(null)
          .pedir("GET", `/api/profesional/builders/${suya.persona.id}`)
      ).estado,
    ).toBe(401);
  });

  it("CP-M-36: la ficha no trae respuestas, puntajes ni informes, solo los campos permitidos", async () => {
    const persona = await crearPersona(db, {
      nombre: "Builder Ejemplo",
      profesion: "Desarrollo de software",
      edad: 29,
      correo: "builder.pruebas@ejemplo.com",
    });
    const enCurso = await crearModuloPublicado(db, profesional.id, {
      nombre: "Regulación de metas",
      sesiones: 5,
    });
    const actual = await crearInscripcion(db, persona.id, enCurso.id, {
      creada_en: new Date("2026-12-01T12:00:00Z"),
    });
    const primera = await crearSesion(db, actual, profesional.id, {
      numero: 1,
      estado: "confirmada",
      inicia_en: new Date("2026-12-07T15:00:00Z"),
      confirmada_en: new Date("2026-12-07T16:00:00Z"),
    });
    await crearPago(db, primera, { estado: "liberado" });
    await crearSesion(db, actual, profesional.id, {
      numero: 2,
      estado: "sin_respuesta",
      inicia_en: new Date("2026-12-08T15:00:00Z"),
    });
    await crearSesion(db, actual, profesional.id, {
      numero: 3,
      estado: "reservada",
      inicia_en: new Date("2026-12-18T15:00:00Z"),
    });

    const aMedias = await crearModuloPublicado(db, profesional.id, {
      nombre: "Módulo a medias",
      sesiones: 4,
    });
    const media = await crearInscripcion(db, persona.id, aMedias.id, {
      creada_en: new Date("2026-11-01T12:00:00Z"),
    });
    const mediaSesion = await crearSesion(db, media, profesional.id, {
      numero: 1,
      estado: "confirmada",
      inicia_en: new Date("2026-11-02T15:00:00Z"),
      confirmada_en: new Date("2026-11-02T16:00:00Z"),
    });
    await crearPago(db, mediaSesion);

    const dejado = await crearModuloPublicado(db, profesional.id, {
      nombre: "Módulo dejado",
      sesiones: 5,
    });
    const abandono = await crearInscripcion(db, persona.id, dejado.id, {
      estado: "abandonado",
      faltas: 2,
      creada_en: new Date("2026-06-01T12:00:00Z"),
    });
    const falta = await crearSesion(db, abandono, profesional.id, {
      estado: "perdida",
      inicia_en: new Date("2026-06-02T15:00:00Z"),
      falta_en: new Date("2026-12-12T16:00:00Z"),
    });
    await crearPago(db, falta, { estado: "liberado" });

    const ejemplo = await crearModuloPublicado(db, profesional.id, {
      nombre: "Módulo de ejemplo",
      sesiones: 3,
    });
    const terminado = await crearInscripcion(db, persona.id, ejemplo.id, {
      estado: "terminado",
      creada_en: new Date("2026-01-01T12:00:00Z"),
    });
    const hecha = await crearSesion(db, terminado, profesional.id, {
      numero: 3,
      estado: "confirmada",
      inicia_en: new Date("2026-03-02T15:00:00Z"),
      confirmada_en: new Date("2026-12-10T16:00:00Z"),
    });
    await crearPago(db, hecha, { estado: "liberado" });

    await db.consultar(
      `insert into estado_pruebas (persona_id, prueba, estado, completada_en)
       values ($1, 'bessi', 'completada', $2), ($1, 'bigfive', 'completada', $2)`,
      [persona.id, new Date(AHORA)],
    );

    const respuesta = await prof().pedir(
      "GET",
      `/api/profesional/builders/${persona.id}`,
    );
    expect(respuesta.estado).toBe(200);
    expect(Object.keys(respuesta.cuerpo).sort()).toEqual(CLAVES_FICHA);
    expect(Object.keys(respuesta.cuerpo.moduloActual).sort()).toEqual(
      CLAVES_MODULO,
    );
    for (const pasado of respuesta.cuerpo.modulosPasados) {
      expect(Object.keys(pasado).sort()).toEqual(CLAVES_PASADO);
    }
    expect(claves(respuesta.cuerpo).every((clave) =>
      new Set([...CLAVES_FICHA, ...CLAVES_MODULO, ...CLAVES_PASADO]).has(clave),
    )).toBe(true);
    expect(respuesta.cuerpo).toEqual({
      nombre: "Builder Ejemplo",
      profesion: "Desarrollo de software",
      edad: 29,
      moduloActual: {
        nombre: "Regulación de metas",
        completadas: 2,
        total: 5,
      },
      modulosPasados: [
        {
          nombre: "Módulo a medias",
          detalle: "1 de 4 sesiones",
          estado: "sin_completar",
        },
        {
          nombre: "Módulo dejado",
          detalle: "Faltó 2 veces · 12 de diciembre de 2026",
          estado: "abandonado",
        },
        {
          nombre: "Módulo de ejemplo",
          detalle: "3 sesiones · terminó en 10 de diciembre de 2026",
          estado: "completado",
        },
      ],
      sitioPacientes: null,
    });

    const texto = JSON.stringify(respuesta.cuerpo);
    expect(texto).not.toContain("builder.pruebas@ejemplo.com");
    expect(texto).not.toContain("bessi");
    expect(texto).not.toContain("bigfive");
    expect(texto).not.toContain("big_five");
    expect(texto).not.toContain("puntaje");
    expect(texto).not.toContain("informe");
    expect(texto).not.toContain("nota");
    expect(texto).not.toContain("15000");
    expect(texto).not.toContain("check");

    vi.stubEnv("FSH_URL_PACIENTES", "https://pacientes.ejemplo.com/carpeta");
    const conEnlace = await prof().pedir(
      "GET",
      `/api/profesional/builders/${persona.id}`,
    );
    expect(conEnlace.estado).toBe(200);
    expect(conEnlace.cuerpo.sitioPacientes).toBe("https://pacientes.ejemplo.com");
    expect(Object.keys(conEnlace.cuerpo).sort()).toEqual(CLAVES_FICHA);
    expect(JSON.stringify(conEnlace.cuerpo)).not.toContain("bessi");
  });
});
