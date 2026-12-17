/** Cuándo se emite un certificado, qué ID lleva y qué se puede ver de él. */

export type EstadoSesion =
  | "retenida"
  | "reservada"
  | "iniciada"
  | "confirmada"
  /** La profesional la inició y pasaron 48 h sin respuesta del builder. */
  | "sin_respuesta"
  | "no_iniciada"
  | "falta"
  | "perdida"
  | "cancelada";

export interface SesionDelModulo {
  /** Lugar en el módulo, desde 1. Una sesión perdida puede repetirse. */
  numero: number;
  estado: EstadoSesion;
}

const CUENTAN: readonly EstadoSesion[] = ["confirmada", "sin_respuesta"];

/** Sesiones del módulo ya cumplidas. Cada número cuenta una sola vez. */
export function avance(sesiones: readonly SesionDelModulo[], total: number) {
  const cumplidas = sesiones.filter(
    ({ numero, estado }) =>
      CUENTAN.includes(estado) && numero >= 1 && numero <= total,
  );
  return new Set(cumplidas.map(({ numero }) => numero)).size;
}

export function faltan(sesiones: readonly SesionDelModulo[], total: number) {
  return total - avance(sesiones, total);
}

export function puedeEmitir(
  sesiones: readonly SesionDelModulo[],
  total: number,
) {
  return total > 0 && faltan(sesiones, total) === 0;
}

export function textoFaltan(cuantas: number) {
  return cuantas === 1
    ? "Te falta 1 sesión para tu certificado"
    : `Te faltan ${cuantas} sesiones para tu certificado`;
}

/** "FSH-2026-000123" */
export function formatoId(anio: number, numero: number) {
  const id = `FSH-${anio}-${String(numero).padStart(6, "0")}`;
  if (!esIdValido(id))
    throw new RangeError(`Año o número no válido: ${anio}, ${numero}.`);
  return id;
}

/** Comprueba la forma, no que el certificado exista. */
export function esIdValido(texto: string) {
  return /^FSH-\d{4}-(?!0+$)(?:\d{6}|[1-9]\d{6,})$/.test(texto);
}

/**
 * Dirección pública del certificado. El número se puede adivinar: por eso lleva
 * un código aleatorio de 128 bits, que crea el servidor al emitirlo.
 */
export function enlace(id: string, codigo: string) {
  return `/verificar/${id}?c=${encodeURIComponent(codigo)}`;
}

export interface Certificado {
  id: string;
  nombre: string;
  habilidad: string;
  capa: string;
  emitidoEn: Date;
}

/** Lo único que ve quien abre el enlace. Cada campo se elige a mano. */
export function datosPublicos(certificado: Certificado) {
  return {
    id: certificado.id,
    nombre: certificado.nombre,
    habilidad: certificado.habilidad,
    capa: certificado.capa,
    fecha: certificado.emitidoEn,
    emisor: "Full Stack Human",
  };
}
