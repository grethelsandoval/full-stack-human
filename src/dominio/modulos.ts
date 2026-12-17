/**
 * Módulos y sus versiones. Una versión publicada no cambia nunca: para
 * corregirla se crea otra, y cada builder termina con la que eligió.
 */

export const CAPAS = ["runtime", "api", "merge", "firewall", "fork"] as const;
export type Capa = (typeof CAPAS)[number];

export const MAXIMO_DESCRIPCION = 160;

export type EstadoVersion =
  | "borrador"
  | "en_revision"
  | "devuelta"
  | "publicada";

/** Lo que escribe la profesional. Un borrador puede tener campos vacíos. */
export interface Contenido {
  nombre: string;
  sesiones: number | null;
  minutos: number | null;
  capa: Capa | null;
  descripcion: string;
  pautas: string;
}

export interface Version extends Contenido {
  numero: number;
  estado: EstadoVersion;
  /** Qué corregir, si administración la devolvió alguna vez. */
  comentario?: string | null;
}

/** Una versión ya guardada. */
export type VersionGuardada = Version & { id: string };

export type ErroresDeModulo = Partial<Record<keyof Contenido, string>>;

export class CambioNoPermitido extends Error {
  override name = "CambioNoPermitido";
}

/** Un error por campo. Vacío si se puede enviar a revisión. */
export function validar(borrador: Contenido): ErroresDeModulo {
  const errores: ErroresDeModulo = {};
  const unoOMas = (n: number | null) => Number.isInteger(n) && n! >= 1;

  if (!borrador.nombre.trim()) errores.nombre = "Escribe el nombre.";
  if (!unoOMas(borrador.sesiones)) errores.sesiones = "Escribe 1 o más.";
  if (!unoOMas(borrador.minutos)) errores.minutos = "Escribe 1 o más.";
  if (!borrador.capa || !CAPAS.includes(borrador.capa))
    errores.capa = "Elige una capa.";
  if (!borrador.descripcion.trim())
    errores.descripcion = "Escribe la descripción corta.";
  else if (borrador.descripcion.length > MAXIMO_DESCRIPCION)
    errores.descripcion = `Usa ${MAXIMO_DESCRIPCION} caracteres o menos.`;
  if (!borrador.pautas.trim()) errores.pautas = "Escribe las pautas.";
  return errores;
}

function exigirEstado(version: Version, ...permitidos: EstadoVersion[]) {
  if (!permitidos.includes(version.estado))
    throw new CambioNoPermitido(
      `No se puede hacer este cambio en una versión «${version.estado}».`,
    );
}

/** Mientras administración la revisa no se edita: publicaría algo que no leyó. */
export function editar<V extends Version>(
  version: V,
  cambios: Partial<Contenido>,
): V {
  exigirEstado(version, "borrador", "devuelta");
  return { ...version, ...cambios };
}

/** A revisión. Antes, muestra los errores de `validar`: con errores, falla. */
export function enviar<V extends Version>(version: V): V {
  exigirEstado(version, "borrador", "devuelta");
  if (Object.keys(validar(version)).length > 0)
    throw new CambioNoPermitido("Corrige los campos marcados.");
  return { ...version, estado: "en_revision" };
}

export function publicar<V extends Version>(version: V): V {
  exigirEstado(version, "en_revision");
  return { ...version, estado: "publicada" };
}

export function devolver<V extends Version>(version: V, comentario: string): V {
  exigirEstado(version, "en_revision");
  if (!comentario.trim())
    throw new CambioNoPermitido("Escribe qué hay que corregir.");
  return { ...version, estado: "devuelta", comentario: comentario.trim() };
}

/** La que ven y pueden elegir los builders nuevos, o ninguna. */
export function versionDelCatalogo<V extends Version>(
  versiones: readonly V[],
): V | null {
  return versiones
    .filter((version) => version.estado === "publicada")
    .reduce<V | null>(
      (ultima, version) =>
        ultima && ultima.numero > version.numero ? ultima : version,
      null,
    );
}

/**
 * Copia la última publicada como borrador. Solo puede haber una versión sin
 * publicar a la vez, también si está en revisión o devuelta.
 */
export function nuevaVersion(versiones: readonly Version[]): Version {
  if (versiones.some((version) => version.estado !== "publicada"))
    throw new CambioNoPermitido("Ya tienes una versión sin publicar.");
  const publicada = versionDelCatalogo(versiones);
  if (!publicada)
    throw new CambioNoPermitido("Este módulo no tiene una versión publicada.");
  const { nombre, sesiones, minutos, capa, descripcion, pautas } = publicada;
  return {
    numero: publicada.numero + 1,
    estado: "borrador",
    nombre,
    sesiones,
    minutos,
    capa,
    descripcion,
    pautas,
  };
}

/** Siempre la que eligió, aunque después se publiquen otras. */
export function versionDelBuilder<V extends VersionGuardada>(
  inscripcion: { versionId: string },
  versiones: readonly V[],
): V {
  const elegida = versiones.find(({ id }) => id === inscripcion.versionId);
  if (!elegida)
    throw new Error("No se encontró la versión de esta inscripción.");
  return elegida;
}
