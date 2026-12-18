/**
 * Datos inventados para las pruebas de servidor. Cada función inserta lo
 * mínimo y acepta cambios; los nombres y correos son de ejemplo.
 */
import type { Db } from "../servidor/comun/db.ts";
import type {
  Inscripcion,
  Pago,
  Persona,
  Profesional,
  Sesion,
  VersionModulo,
} from "../servidor/comun/tablas.ts";

const AHORA = new Date("2026-12-17T12:00:00Z");
let siguiente = 0;
/** Un número distinto en cada llamada, para correos y claves únicas. */
const otro = () => ++siguiente;

/** Inserta una fila con las columnas dadas y la devuelve completa. */
async function insertar<T>(
  db: Db,
  tabla: string,
  datos: Record<string, unknown>,
): Promise<T> {
  const columnas = Object.keys(datos);
  const [fila] = await db.consultar<T>(
    `insert into ${tabla} (${columnas.join(", ")})
     values (${columnas.map((_, i) => `$${i + 1}`).join(", ")})
     returning *`,
    Object.values(datos),
  );
  return fila;
}

export function crearPersona(db: Db, cambios: Partial<Persona> = {}) {
  const n = otro();
  return insertar<Persona>(db, "personas", {
    id: crypto.randomUUID(),
    correo: `builder${n}@ejemplo.com`,
    nombre: "Builder Ejemplo",
    profesion: "Desarrolladora",
    edad: 30,
    zona: "America/La_Paz",
    terminos_version: "2026-12",
    terminos_en: AHORA,
    ...cambios,
  });
}

/** Una profesional activa, con su cuenta. */
export async function crearProfesional(
  db: Db,
  cambios: Partial<Profesional> = {},
) {
  const n = otro();
  const correo = `profesional${n}@ejemplo.com`;
  const persona = await crearPersona(db, { correo, nombre: "Profesional 1" });
  return insertar<Profesional>(db, "profesionales", {
    correo,
    persona_id: persona.id,
    estado: "activa",
    nombre: "Profesional 1",
    zona: "America/La_Paz",
    sala_meet: "https://meet.ejemplo.com/sala-1",
    invitada_en: AHORA,
    activa_en: AHORA,
    ...cambios,
  });
}

/** Un módulo con su primera versión publicada. */
export async function crearModuloPublicado(
  db: Db,
  profesionalId: string,
  cambios: Partial<VersionModulo> = {},
) {
  const modulo = await insertar<{ id: string }>(db, "modulos", {
    profesional_id: profesionalId,
    creado_en: AHORA,
  });
  return insertar<VersionModulo>(db, "versiones_modulo", {
    modulo_id: modulo.id,
    numero: 1,
    nombre: "Módulo de ejemplo",
    sesiones: 5,
    minutos: 50,
    descripcion: "Sesiones individuales de ejemplo.",
    capa: "runtime",
    estado: "publicada",
    publicada_en: AHORA,
    ...cambios,
  });
}

export function crearInscripcion(
  db: Db,
  personaId: string,
  versionId: string,
  cambios: Partial<Inscripcion> = {},
) {
  return insertar<Inscripcion>(db, "inscripciones", {
    persona_id: personaId,
    version_id: versionId,
    modalidad: "sesion",
    creada_en: AHORA,
    ...cambios,
  });
}

export function crearSesion(
  db: Db,
  inscripcion: Pick<Inscripcion, "id" | "persona_id">,
  profesionalId: string,
  cambios: Partial<Sesion> = {},
) {
  return insertar<Sesion>(db, "sesiones", {
    inscripcion_id: inscripcion.id,
    persona_id: inscripcion.persona_id,
    profesional_id: profesionalId,
    numero: 1,
    inicia_en: new Date("2026-12-21T14:00:00Z"),
    minutos: 50,
    estado: "reservada",
    ...cambios,
  });
}

export function crearPago(
  db: Db,
  sesion: Pick<Sesion, "id" | "inscripcion_id" | "persona_id">,
  cambios: Partial<Pago> = {},
) {
  return insertar<Pago>(db, "pagos", {
    persona_id: sesion.persona_id,
    inscripcion_id: sesion.inscripcion_id,
    sesion_id: sesion.id,
    alcance: "sesion",
    moneda: "BOB",
    monto: 15000,
    pago_profesional_bs: 10000,
    estado: "protegido",
    clave: `pago-${otro()}`,
    creado_en: AHORA,
    ...cambios,
  });
}

/**
 * Lo básico para probar agenda y pagos: una profesional, un módulo
 * publicado y un builder inscrito.
 */
export async function sembrar(db: Db) {
  const profesional = await crearProfesional(db);
  const version = await crearModuloPublicado(db, profesional.id);
  const builder = await crearPersona(db);
  const inscripcion = await crearInscripcion(db, builder.id, version.id);
  return { profesional, version, builder, inscripcion };
}
