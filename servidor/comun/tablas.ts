/**
 * Filas de cada tabla de `supabase/app/migrations`, tal como
 * llegan de `Db.consultar`: ids `uuid` como texto, montos en centavos como
 * número entero y fechas como `Date`. Es el contrato de las tareas de
 * servidor: si cambia una migración, cambia aquí.
 */
import type { TipoAviso, IdCategoria } from "../../src/dominio/avisos.ts";
import type { EstadoSesion } from "../../src/dominio/certificados.ts";
import type { Modalidad } from "../../src/dominio/faltas.ts";
import type { Capa, EstadoVersion } from "../../src/dominio/modulos.ts";
import type { Alcance, EstadoPago, Moneda } from "../../src/dominio/pagos.ts";

type Uuid = string;
type Fecha = Date;
/** Entero en centavos, cero o más. */
type Centavos = number;

export interface Persona {
  /** El id de la cuenta. */
  id: Uuid;
  /** En minúsculas. Nulo si la persona borró su cuenta. */
  correo: string | null;
  nombre: string | null;
  profesion: string | null;
  edad: number | null;
  /** Zona horaria IANA, como `America/La_Paz`. */
  zona: string | null;
  terminos_version: string | null;
  terminos_en: Fecha | null;
  borrada_en: Fecha | null;
  /** Lo único que conoce de ella el sitio de pacientes. */
  codigo_paciente: Uuid;
}

/** Une el id de Pollar con la persona y, si ya la hay, su billetera. */
export interface CuentaPollar {
  pollar_id: string;
  persona_id: Uuid;
  billetera: string | null;
  actualizada_en: Fecha;
}

export interface Administrador {
  correo: string;
  agregado_en: Fecha;
}

export type EstadoProfesional = "invitada" | "activa" | "baja";

export interface Profesional {
  id: Uuid;
  correo: string;
  persona_id: Uuid | null;
  estado: EstadoProfesional;
  nombre: string | null;
  foto: string | null;
  biografia: string | null;
  idiomas: string[];
  zona: string | null;
  sala_meet: string | null;
  invitada_en: Fecha;
  activa_en: Fecha | null;
  baja_en: Fecha | null;
}

export interface Modulo {
  id: Uuid;
  profesional_id: Uuid;
  creado_en: Fecha;
}

/** Una versión `publicada` no se puede cambiar ni borrar. */
export interface VersionModulo {
  id: Uuid;
  modulo_id: Uuid;
  numero: number;
  nombre: string;
  sesiones: number | null;
  minutos: number | null;
  /** Hasta 160 caracteres. */
  descripcion: string;
  pautas: string;
  capa: Capa | null;
  estado: EstadoVersion;
  comentario: string | null;
  enviada_en: Fecha | null;
  publicada_en: Fecha | null;
}

/** Hora que la profesional abre. Única por profesional e inicio. */
export interface Casilla {
  id: Uuid;
  profesional_id: Uuid;
  inicia_en: Fecha;
}

export type EstadoInscripcion = "en_curso" | "terminado" | "abandonado";

export interface Inscripcion {
  id: Uuid;
  persona_id: Uuid;
  version_id: Uuid;
  /** Se fija con el primer pago. */
  modalidad: Modalidad | null;
  estado: EstadoInscripcion;
  faltas: number;
  creada_en: Fecha;
}

/** Estados que ocupan la hora: la base no deja que dos de ellos se crucen. */
export const ESTADOS_QUE_OCUPAN = [
  "retenida",
  "reservada",
  "iniciada",
  "confirmada",
  "sin_respuesta",
] as const satisfies readonly EstadoSesion[];

export interface Sesion {
  id: Uuid;
  inscripcion_id: Uuid;
  numero: number;
  profesional_id: Uuid;
  persona_id: Uuid;
  inicia_en: Fecha;
  minutos: number;
  estado: EstadoSesion;
  /** Obligatoria mientras está `retenida`. */
  retenida_hasta: Fecha | null;
  iniciada_en: Fecha | null;
  confirmada_en: Fecha | null;
  falta_en: Fecha | null;
  faltas: number;
  reponer_hasta: Fecha | null;
}

/** Precio por sesión en una moneda. Activa solo con monto. */
export interface Precio {
  moneda: Moneda;
  monto: Centavos | null;
  activa: boolean;
  actualizado_en: Fecha | null;
}

/** Fila única. */
export interface Ajustes {
  id: true;
  /** Lo que recibe la profesional por sesión, en centavos de Bs. */
  pago_profesional_bs: Centavos | null;
  /**
   * Porcentaje de la comisión en USDC. Nulo hasta que administración lo fije.
   * Es `numeric`: llega como texto, no como los centavos `bigint`.
   */
  comision_usdc_pct: string | null;
  actualizado_en: Fecha | null;
}

export interface Pago {
  id: Uuid;
  /** Nulo si la persona borró su cuenta. */
  persona_id: Uuid | null;
  inscripcion_id: Uuid;
  /** Solo con alcance `sesion`. */
  sesion_id: Uuid | null;
  alcance: Alcance;
  moneda: Moneda;
  monto: Centavos;
  /** Por sesión, fijado al pagar. */
  pago_profesional_bs: Centavos;
  estado: EstadoPago;
  /** Clave de idempotencia ante la pasarela. Única. */
  clave: string;
  referencia: string | null;
  error: string | null;
  /** Id del contrato de escrow. Nulo hasta desplegarlo. */
  escrow: string | null;
  creado_en: Fecha;
}

export type EstadoLiberacion = "pendiente" | "liberada" | "fallida";

/** Única por pago y sesión. La moneda es la de su pago. */
export interface Liberacion {
  id: Uuid;
  pago_id: Uuid;
  sesion_id: Uuid;
  monto: Centavos;
  moneda: Moneda;
  pago_profesional_bs: Centavos;
  motivo: string;
  estado: EstadoLiberacion;
  intentos: number;
  creada_en: Fecha;
  liberada_en: Fecha | null;
}

export type EstadoCaso = "abierto" | "en_revision" | "cerrado";
export type DecisionCaso = "liberar" | "devolver" | "reprogramar";

/** Un solo caso no cerrado por sesión. Cerrado si y solo si tiene decisión. */
export interface Caso {
  id: Uuid;
  sesion_id: Uuid;
  motivo: string;
  comentario: string | null;
  estado: EstadoCaso;
  decision: DecisionCaso | null;
  motivo_decision: string | null;
  decidido_por: string | null;
  abierto_en: Fecha;
  decidido_en: Fecha | null;
}

export interface Certificado {
  id: Uuid;
  numero: number;
  anio: number;
  codigo: string;
  /** Nulo si la persona borró su cuenta. */
  persona_id: Uuid | null;
  /** Uno por inscripción. */
  inscripcion_id: Uuid;
  nombre: string;
  habilidad: string;
  capa: Capa;
  profesional: string;
  emitido_en: Fecha;
  anulado_en: Fecha | null;
  motivo: string | null;
}

export interface Aviso {
  id: Uuid;
  persona_id: Uuid;
  tipo: TipoAviso;
  datos: Record<string, unknown>;
  /** Única: un trabajo que corre dos veces no repite el aviso. */
  clave: string;
  creado_en: Fecha;
  programado_para: Fecha;
  enviado_en: Fecha | null;
  descartado_en: Fecha | null;
  correo_en: Fecha | null;
  intentos_correo: number;
  leido_en: Fecha | null;
}

export interface PreferenciaAviso {
  persona_id: Uuid;
  categoria: IdCategoria;
  correo: boolean;
}

/** Historial. No se puede editar ni borrar. */
export interface Cambio {
  id: Uuid;
  quien: string | null;
  rol: string | null;
  accion: string;
  objeto: string;
  antes: unknown;
  despues: unknown;
  en: Fecha;
}

/** Registro de accesos al sitio de pacientes. No se puede editar ni borrar. */
export interface AccesoPacientes {
  id: Uuid;
  profesional_id: Uuid;
  codigo_paciente: Uuid;
  accion: string;
  en: Fecha;
}

export type Prueba = "check" | "bessi" | "bigfive";
export type EstadoPrueba = "sin_empezar" | "en_curso" | "completada";

/** Solo el estado y la fecha: los resultados viven en el sitio de pacientes. */
export interface EstadoPruebas {
  persona_id: Uuid;
  prueba: Prueba;
  estado: EstadoPrueba;
  completada_en: Fecha | null;
}

export interface MensajeSalida {
  id: Uuid;
  destino: "pacientes";
  tipo: string;
  datos: unknown;
  clave: string | null;
  creado_en: Fecha;
  intentos: number;
  entregado_en: Fecha | null;
}

/** Id de un mensaje del sitio de pacientes que ya se aplicó. */
export interface MensajeRecibido {
  id: string;
  en: Fecha;
}

export interface ContactoEmpresa {
  id: Uuid;
  nombre: string;
  empresa: string;
  correo: string;
  mensaje: string;
  creado_en: Fecha;
  resuelto_en: Fecha | null;
}

export interface Avisame {
  id: Uuid;
  persona_id: Uuid;
  habilidad: string;
  creado_en: Fecha;
}
