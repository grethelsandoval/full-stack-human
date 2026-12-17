/**
 * Filas de la base de pacientes, como llegan de `Db.consultar`. Es el
 * contrato de las tareas de servidor de este sitio; el SQL está en
 * `supabase/pacientes/migrations/0001_base.sql`.
 *
 * Aquí solo hay información del paciente, por su código. Nada de nombre ni
 * correo del builder, pagos, precios, agenda ni certificados (CP-Q-12).
 */

/** Todas las tablas. Una tabla nueva entra aquí y en su migración. */
export const TABLAS = [
  "profesionales",
  "asignaciones",
  "checks",
  "enlaces",
  "pruebas",
  "notas",
  "versiones_nota",
  "mensajes_recibidos",
  "mensajes_salida",
] as const;
export type Tabla = (typeof TABLAS)[number];

/** Código del builder: el único dato que lo identifica en este sitio. */
export type Codigo = string;

export const ESTADOS_PROFESIONAL = ["activa", "baja"] as const;
export type EstadoProfesional = (typeof ESTADOS_PROFESIONAL)[number];

/** Llega de la app con `profesional_activa` y `profesional_baja`. */
export interface Profesional {
  /** El mismo id que en la app. */
  id: string;
  /** Su cuenta de ingreso en este sitio; nula hasta que entra por primera vez. */
  cuenta_id: string | null;
  /** El alta solo trae el id: el correo también se completa al entrar. */
  correo: string | null;
  estado: EstadoProfesional;
  actualizada_en: Date;
}

/** Qué profesional atiende a qué builder. Una fila por par. */
export interface Asignacion {
  codigo: Codigo;
  profesional_id: string;
  desde: Date;
}

/** Human Stack Check. Uno por builder: repetirlo reemplaza el anterior. */
export interface Check {
  codigo: Codigo;
  version: string;
  respuestas: unknown;
  resultado: unknown;
  completado_en: Date;
}

/** Enlace de pruebas que la profesional envía al builder. */
export interface Enlace {
  id: string;
  codigo: Codigo;
  profesional_id: string;
  /** Huella del enlace; el enlace mismo no se guarda. */
  huella: string;
  creado_en: Date;
  vence_en: Date;
  usado_en: Date | null;
  anulado_en: Date | null;
}

/** En `compartido/contrato.ts` Big Five se llama `big_five`: se traduce al enviar. */
export const TIPOS_PRUEBA = ["bessi", "bigfive"] as const;
export type TipoPrueba = (typeof TIPOS_PRUEBA)[number];

export const ESTADOS_PRUEBA = ["pendiente", "completado"] as const;
export type EstadoPrueba = (typeof ESTADOS_PRUEBA)[number];

/** Una por builder y prueba. */
export interface Prueba {
  codigo: Codigo;
  prueba: TipoPrueba;
  estado: EstadoPrueba;
  respuestas: unknown | null;
  puntajes: unknown | null;
  completada_en: Date | null;
}

/** Una nota no guarda texto: cada corrección es una `VersionNota` nueva. */
export interface Nota {
  id: string;
  codigo: Codigo;
  /** Autora. */
  profesional_id: string;
  /** Id de la sesión en la app a la que corresponde. */
  sesion_id: string;
  creada_en: Date;
}

/** No se edita ni se borra, salvo con `borrar_carpeta`. */
export interface VersionNota {
  nota_id: string;
  /** 1, 2, 3… dentro de su nota. */
  numero: number;
  texto: string;
  creada_en: Date;
}

/** Mensajes de la app ya aplicados, para no aplicar dos veces el mismo. */
export interface MensajeRecibido {
  id: string;
  en: Date;
}

/** Cola de mensajes hacia la app. */
export interface MensajeSalida {
  id: number;
  tipo: string;
  datos: unknown;
  intentos: number;
  creado_en: Date;
  entregado_en: Date | null;
}
