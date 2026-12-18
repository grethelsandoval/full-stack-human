// Lista cerrada de mensajes entre el sitio de la app y el de pacientes.
// Solo viajan códigos, estados, fechas y registros de acceso: un campo que no
// está en la lista se rechaza, para que no se cuele un puntaje ni una nota.

export type Direccion = "a_pacientes" | "a_app";

export const PRUEBAS = ["check", "bessi", "big_five"] as const;
export const ESTADOS_PRUEBA = ["pendiente", "completado"] as const;
export const ACCIONES_ACCESO = ["abrir", "cambiar"] as const;
export const MAXIMO_CODIGOS = 500;

export type Prueba = (typeof PRUEBAS)[number];
export type EstadoPrueba = (typeof ESTADOS_PRUEBA)[number];
export type AccionAcceso = (typeof ACCIONES_ACCESO)[number];

export type MensajeAPacientes =
  | { tipo: "profesional_activa"; profesional: string }
  | { tipo: "profesional_baja"; profesional: string }
  | { tipo: "asignacion"; codigo: string; profesional: string }
  | { tipo: "borrar_builder"; codigo: string };

export type MensajeAApp =
  | { tipo: "estado_prueba"; codigo: string; prueba: Prueba; estado: EstadoPrueba; fecha: string }
  | { tipo: "acceso"; profesional: string; codigo: string; accion: AccionAcceso; fecha: string }
  | { tipo: "nombres"; profesional: string; codigos: string[] }
  | { tipo: "lista_accesos"; profesional: string; desde: string; hasta: string; pagina: number };

export type Mensaje<D extends Direccion> = D extends "a_pacientes" ? MensajeAPacientes : MensajeAApp;

export type MotivoRechazo = "no_es_objeto" | "tipo_desconocido" | "campo_de_mas" | "campo_no_valido";

export type Validacion<D extends Direccion> =
  | { ok: true; mensaje: Mensaje<D> }
  | { ok: false; motivo: MotivoRechazo };

type Regla = (valor: unknown) => boolean;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const FECHA_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;

export const esUuid: Regla = (v) => typeof v === "string" && UUID.test(v);

/** Fecha completa en UTC (`…Z`) que además existe en el calendario. */
export function esFechaUtc(v: unknown): v is string {
  if (typeof v !== "string" || !FECHA_UTC.test(v)) return false;
  const ms = Date.parse(v);
  // Date.parse acepta el 30 de febrero y lo corre al 2 de marzo: se compara de vuelta.
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 19) === v.slice(0, 19);
}

const unoDe =
  (lista: readonly string[]): Regla =>
  (v) =>
    typeof v === "string" && lista.includes(v);

const listaDeCodigos: Regla = (v) =>
  Array.isArray(v) &&
  v.length >= 1 &&
  v.length <= MAXIMO_CODIGOS &&
  v.every(esUuid) &&
  new Set(v).size === v.length;

/** Fecha UTC o vacío: el extremo vacío no limita el registro. */
const fechaOVacia: Regla = (v) => v === "" || esFechaUtc(v);

/** Página del registro, empezando en 1. El tope evita un salto absurdo. */
const pagina: Regla = (v) =>
  typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 10_000;

const FORMAS: Record<Direccion, Record<string, Record<string, Regla>>> = {
  a_pacientes: {
    profesional_activa: { profesional: esUuid },
    profesional_baja: { profesional: esUuid },
    asignacion: { codigo: esUuid, profesional: esUuid },
    borrar_builder: { codigo: esUuid },
  },
  a_app: {
    estado_prueba: {
      codigo: esUuid,
      prueba: unoDe(PRUEBAS),
      estado: unoDe(ESTADOS_PRUEBA),
      fecha: esFechaUtc,
    },
    acceso: {
      profesional: esUuid,
      codigo: esUuid,
      accion: unoDe(ACCIONES_ACCESO),
      fecha: esFechaUtc,
    },
    nombres: { profesional: esUuid, codigos: listaDeCodigos },
    lista_accesos: {
      profesional: esUuid,
      desde: fechaOVacia,
      hasta: fechaOVacia,
      pagina,
    },
  },
};

const tiene = (objeto: object, campo: string) => Object.prototype.hasOwnProperty.call(objeto, campo);

/**
 * Comprueba que `valor` sea exactamente uno de los mensajes que se pueden
 * enviar en esa dirección. Devuelve una copia limpia, sin nada heredado.
 */
export function validarMensaje<D extends Direccion>(direccion: D, valor: unknown): Validacion<D> {
  if (typeof valor !== "object" || valor === null || Array.isArray(valor)) {
    return { ok: false, motivo: "no_es_objeto" };
  }
  const prototipo = Object.getPrototypeOf(valor);
  if (prototipo !== Object.prototype && prototipo !== null) return { ok: false, motivo: "no_es_objeto" };

  const tipo = tiene(valor, "tipo") ? (valor as { tipo: unknown }).tipo : undefined;
  const formas = FORMAS[direccion];
  if (typeof tipo !== "string" || !tiene(formas, tipo)) return { ok: false, motivo: "tipo_desconocido" };
  const forma = formas[tipo];

  // Reflect.ownKeys también ve `__proto__` cuando viene de JSON.parse y los símbolos.
  for (const campo of Reflect.ownKeys(valor)) {
    if (campo !== "tipo" && (typeof campo !== "string" || !tiene(forma, campo))) {
      return { ok: false, motivo: "campo_de_mas" };
    }
  }

  const limpio: Record<string, unknown> = { tipo };
  for (const [campo, regla] of Object.entries(forma)) {
    const dato = tiene(valor, campo) ? (valor as Record<string, unknown>)[campo] : undefined;
    if (!regla(dato)) return { ok: false, motivo: "campo_no_valido" };
    limpio[campo] = Array.isArray(dato) ? [...dato] : dato;
  }
  return { ok: true, mensaje: limpio as Mensaje<D> };
}
