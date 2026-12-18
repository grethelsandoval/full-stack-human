/** Quién soy y los datos del primer acceso del builder. */
import { conflicto, noValido } from "./comun/errores.ts";
import type { Contexto, Identidad } from "./comun/tipos.ts";

type ConIdentidad = Contexto & { identidad: Identidad };

/** Edad en años cumplidos, como en el formulario del primer acceso. */
export const EDAD = { minima: 14, maxima: 100 } as const;
const LARGO_MAXIMO = 120;

export interface Yo {
  rol: Identidad["rol"];
  correo: string;
  nombre: string | null;
  profesion: string | null;
  edad: number | null;
  /** Falta aceptar los términos y dar el nombre. */
  primerAccesoPendiente: boolean;
  terminosVersion: string | null;
  profesional: { id: string; estado: string } | null;
}

export async function yo({ db, identidad }: ConIdentidad): Promise<Yo> {
  const [persona] = await db.consultar<{
    nombre: string | null;
    profesion: string | null;
    edad: number | null;
    terminos_version: string | null;
    terminos_en: Date | null;
  }>(
    `select nombre, profesion, edad, terminos_version, terminos_en
     from personas where id = $1 and borrada_en is null`,
    [identidad.id],
  );
  const [profesional] = identidad.profesionalId
    ? await db.consultar<{ id: string; estado: string }>(
        "select id, estado from profesionales where id = $1",
        [identidad.profesionalId],
      )
    : [];
  return {
    rol: identidad.rol,
    correo: identidad.correo,
    nombre: persona?.nombre ?? null,
    profesion: persona?.profesion ?? null,
    edad: persona?.edad ?? null,
    primerAccesoPendiente: !persona?.terminos_en,
    terminosVersion: persona?.terminos_version ?? null,
    profesional: profesional ?? null,
  };
}

export interface DatosPrimerAcceso extends Perfil {
  versionTerminos: string;
}

const texto = (valor: unknown) =>
  typeof valor === "string" ? valor.trim() : null;

export interface Perfil {
  nombre: string;
  profesion: string | null;
  edad: number | null;
}

const campos = (cuerpo: unknown) =>
  ((typeof cuerpo === "object" && cuerpo) || {}) as Record<string, unknown>;

/** Nombre, profesión y edad, como en el primer acceso y en el perfil. */
export function leerPerfil(cuerpo: unknown): Perfil {
  const { nombre, profesion, edad } = campos(cuerpo);
  const nombreLimpio = texto(nombre);
  if (
    !nombreLimpio ||
    nombreLimpio.length > LARGO_MAXIMO ||
    (nombreLimpio.match(/\p{L}/gu) ?? []).length < 2
  ) {
    throw noValido("Escribe tu nombre con al menos 2 letras.");
  }
  const profesionLimpia = profesion == null ? "" : texto(profesion);
  if (profesionLimpia === null || profesionLimpia.length > LARGO_MAXIMO) {
    throw noValido("Revisa tu profesión.");
  }
  if (
    edad != null &&
    !(
      Number.isInteger(edad) &&
      (edad as number) >= EDAD.minima &&
      (edad as number) <= EDAD.maxima
    )
  ) {
    throw noValido("Escribe tu edad en años.");
  }
  return {
    nombre: nombreLimpio,
    profesion: profesionLimpia || null,
    edad: (edad as number | null | undefined) ?? null,
  };
}

/** Valida lo que llega del formulario. Lanza `no_valido` con el motivo. */
export function leerPrimerAcceso(cuerpo: unknown): DatosPrimerAcceso {
  const perfil = leerPerfil(cuerpo);
  const version = texto(campos(cuerpo).versionTerminos);
  if (!version || !/^[\w.-]{1,40}$/.test(version)) {
    throw noValido("Acepta los términos para continuar.");
  }
  return { ...perfil, versionTerminos: version };
}

/**
 * Guarda el primer acceso. La misma versión no se vuelve a guardar: si salió
 * una versión nueva de los términos, solo se anota la aceptación y se
 * conservan el nombre, la profesión y la edad. Una versión anterior a la
 * guardada no se acepta.
 */
export async function primerAcceso(
  contexto: ConIdentidad,
  datos: DatosPrimerAcceso,
): Promise<Yo> {
  const { db, identidad, reloj } = contexto;
  // Otra cuenta, ya cerrada, conserva este correo: no se pisan sus datos.
  const [ajena] = await db.consultar(
    "select 1 from personas where correo = $1 and id <> $2",
    [identidad.correo, identidad.id],
  );
  if (ajena) {
    throw conflicto(
      "Este correo ya está en otra cuenta. Escríbenos para recuperarla.",
    );
  }
  const filas = await db.consultar(
    `insert into personas
       (id, correo, nombre, profesion, edad, terminos_version, terminos_en)
     values ($1, $2, $3, $4, $5, $6, $7)
     on conflict (id) do update set
       correo = excluded.correo,
       nombre = case when personas.terminos_en is null
         then excluded.nombre else personas.nombre end,
       profesion = case when personas.terminos_en is null
         then excluded.profesion else personas.profesion end,
       edad = case when personas.terminos_en is null
         then excluded.edad else personas.edad end,
       terminos_version = excluded.terminos_version,
       terminos_en = excluded.terminos_en
     where personas.borrada_en is null
       and (
         personas.terminos_en is null
         or personas.terminos_version is null
         or personas.terminos_version < excluded.terminos_version
       )
     returning id`,
    [
      identidad.id,
      identidad.correo,
      datos.nombre,
      datos.profesion,
      datos.edad,
      datos.versionTerminos,
      reloj(),
    ],
  );
  if (filas.length === 0) {
    throw conflicto("Tus datos ya estaban guardados. Actualiza la página.");
  }
  return yo(contexto);
}
