/**
 * Los avisos que reciben el builder y la profesional: la lista cerrada de
 * tipos, el texto de cada uno y si llega también por correo.
 *
 * Lo usan la app y el servidor. Los textos salen del tablero L. No llevan
 * datos sensibles: ni resultados de pruebas ni notas.
 */
import { enZona } from "./horarios";

export const TIPOS_AVISO = [
  "check_incompleto",
  "sesion_pagada",
  "sesion_proxima",
  "hora_de_entrar",
  "confirmar_sesion",
  "liberacion_proxima",
  "certificado_listo",
  "certificado_anulado",
  "respuesta_reporte",
  "sesion_no_realizada",
  "falta_reponible",
  "nueva_reserva",
  "modulo_devuelto",
] as const;

export type TipoAviso = (typeof TIPOS_AVISO)[number];

interface DeSesion {
  sesionId: string;
}
interface Numerada {
  /** Número de la sesión dentro del módulo y total de sesiones. */
  numero: number;
  total: number;
}

/** Lo que necesita cada tipo para armar su texto. */
export type Aviso =
  | { tipo: "check_incompleto"; respondidas: number; total: number }
  | ({ tipo: "sesion_pagada"; modulo: string; iniciaEn: Date } & DeSesion &
      Numerada)
  | ({
      tipo: "sesion_proxima";
      iniciaEn: Date;
      antes: "24h" | "1h";
    } & DeSesion &
      Numerada)
  | ({ tipo: "hora_de_entrar"; iniciaEn: Date } & DeSesion)
  | ({ tipo: "confirmar_sesion" } & DeSesion & Numerada)
  | ({ tipo: "liberacion_proxima"; iniciaEn: Date; liberaEn: Date } & DeSesion)
  | { tipo: "certificado_listo"; moduloId: string; modulo: string }
  /** Administración lo anuló. `certificado` es su ID visible. */
  | {
      tipo: "certificado_anulado";
      certificado: string;
      modulo: string;
      motivo: string;
    }
  | ({ tipo: "respuesta_reporte"; iniciaEn: Date } & DeSesion)
  | ({ tipo: "sesion_no_realizada" } & DeSesion)
  /** Primera falta: puede reponer hasta `reponerHasta`. */
  | ({ tipo: "falta_reponible"; reponerHasta: Date } & DeSesion)
  | ({
      tipo: "nueva_reserva";
      builder: string;
      modulo: string;
      iniciaEn: Date;
    } & Numerada)
  | { tipo: "modulo_devuelto"; moduloId: string; modulo: string };

export interface TextoAviso {
  /** Lo que se ve en la lista de la app. */
  titulo: string;
  /** El cuerpo, en el correo y bajo el título en la app. */
  texto: string;
  /** Asunto del correo. Vacío si el aviso es solo de la app. */
  asunto: string;
  boton: string;
  /** A dónde lleva: una ruta de la app del builder o del panel. */
  destino: string;
}

const DIAS = [
  "lunes",
  "martes",
  "miércoles",
  "jueves",
  "viernes",
  "sábado",
  "domingo",
];
const MESES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

function partes(fecha: Date, zona: string) {
  const { dia, hora, diaSemana } = enZona(fecha, zona);
  const [, mes, numero] = dia.split("-").map(Number);
  return { semana: DIAS[diaSemana - 1], numero, mes: MESES[mes - 1], hora };
}

/** «jueves 10 de diciembre, 19:00» */
export function fechaLarga(fecha: Date, zona: string) {
  const p = partes(fecha, zona);
  return `${p.semana} ${p.numero} de ${p.mes}, ${p.hora}`;
}

/** «jueves 10, 19:00» */
function fechaCorta(fecha: Date, zona: string) {
  const p = partes(fecha, zona);
  return `${p.semana} ${p.numero}, ${p.hora}`;
}

const sesion = (id: string) => `#/sesion/${id}`;

/** Arma el texto del aviso con las fechas en la zona de quien lo recibe. */
export function armarAviso(aviso: Aviso, zona: string): TextoAviso {
  switch (aviso.tipo) {
    case "check_incompleto": {
      const faltan = aviso.total - aviso.respondidas;
      return {
        titulo: `Tu check está en ${aviso.respondidas}/${aviso.total}. ¿Lo terminamos?`,
        asunto: `Te faltan ${faltan} ${faltan === 1 ? "pregunta" : "preguntas"} de tu Human Stack Check`,
        texto:
          "Guardamos tus respuestas. Termina tu check en menos de un minuto y descubre qué capa te conviene entrenar primero.",
        boton: "Continuar mi check",
        destino: "#/check",
      };
    }
    case "sesion_pagada":
      return {
        titulo: `Sesión agendada y pagada · ${fechaCorta(aviso.iniciaEn, zona)}`,
        asunto: `Sesión agendada: ${fechaLarga(aviso.iniciaEn, zona)}`,
        texto: `Tu sesión ${aviso.numero} de ${aviso.total} de ${aviso.modulo} quedó agendada y tu pago está protegido. Entras desde la app con Google Meet.`,
        boton: "Ver mi sesión",
        destino: sesion(aviso.sesionId),
      };
    case "sesion_proxima": {
      const { hora } = partes(aviso.iniciaEn, zona);
      const manana = aviso.antes === "24h";
      return {
        titulo: `Tu sesión es ${manana ? "mañana" : "hoy"} a las ${hora}`,
        asunto: manana
          ? `Mañana tienes tu sesión ${aviso.numero} de ${aviso.total}`
          : `En una hora tienes tu sesión ${aviso.numero} de ${aviso.total}`,
        texto: manana
          ? `Tu sesión es mañana a las ${hora} (tu hora). Si necesitas cambiarla, hazlo ahora: con menos de 24 horas cuenta como tu primera falta.`
          : `Tu sesión es hoy a las ${hora} (tu hora). Entras desde la app con Google Meet.`,
        boton: "Ver mi sesión",
        destino: sesion(aviso.sesionId),
      };
    }
    case "hora_de_entrar":
      return {
        titulo: "Tu sesión empieza en 10 minutos",
        asunto: "",
        texto: `Tu sesión es a las ${partes(aviso.iniciaEn, zona).hora}. Entra desde la app con Google Meet.`,
        boton: "Entrar a mi sesión",
        destino: sesion(aviso.sesionId),
      };
    case "confirmar_sesion":
      return {
        titulo: `Confirma tu sesión ${aviso.numero} de ${aviso.total}`,
        asunto: "¿Cómo te fue en tu sesión?",
        texto:
          "Tu profesional inició tu sesión. Si ya terminó, confírmala para completarla y liberar el pago. Si algo salió mal, puedes reportar un problema.",
        boton: "Ya realicé mi sesión",
        destino: `${sesion(aviso.sesionId)}/confirmar`,
      };
    case "liberacion_proxima": {
      const dia = partes(aviso.iniciaEn, zona).semana;
      return {
        titulo: `Falta tu confirmación de la sesión del ${dia}`,
        asunto: "Tu pago se liberará pronto",
        texto: `Aún no confirmas tu sesión del ${dia}. Si no la confirmas ni reportas un problema antes del ${fechaLarga(aviso.liberaEn, zona)}, el pago se libera solo a tu profesional.`,
        boton: "Confirmar o reportar",
        destino: sesion(aviso.sesionId),
      };
    }
    case "certificado_listo":
      return {
        titulo: `Tu certificado de ${aviso.modulo} está listo`,
        asunto: "¡Tu certificado verificable está listo!",
        texto: `Completaste ${aviso.modulo}. Crea tu certificado y compártelo en LinkedIn o con un enlace que cualquiera puede verificar.`,
        boton: "Ver mi certificado",
        destino: `#/credencial/${aviso.moduloId}`,
      };
    case "certificado_anulado":
      return {
        titulo: `Tu certificado de ${aviso.modulo} ya no es válido`,
        asunto: "Anulamos tu certificado",
        texto: `Full Stack Human anuló tu certificado ${aviso.certificado}. Motivo: ${aviso.motivo.replace(/[.\s]+$/, "")}. Si crees que es un error, escríbenos.`,
        boton: "Pedir ayuda",
        destino: "#/ayuda",
      };
    case "respuesta_reporte": {
      const dia = partes(aviso.iniciaEn, zona).semana;
      return {
        titulo: "Tu caso ya tiene respuesta",
        asunto: "Ya revisamos tu caso",
        texto: `El equipo revisó lo que pasó en tu sesión del ${dia}. Entra para ver la decisión y qué pasa con tu pago.`,
        boton: "Ver el resultado",
        destino: `#/problema/${aviso.sesionId}`,
      };
    }
    case "sesion_no_realizada":
      return {
        titulo: "Tu sesión no se realizó: elige otra fecha",
        asunto: "Tu sesión no se realizó",
        texto:
          "Tu profesional no inició la sesión a tiempo. Elige otra fecha sin pagar de nuevo. No cuenta como falta tuya.",
        boton: "Elegir otra fecha",
        destino: `${sesion(aviso.sesionId)}/reprogramar`,
      };
    case "falta_reponible":
      return {
        titulo: "Puedes reponer tu sesión",
        asunto: "Puedes reponer tu sesión",
        texto: `Tu profesional registró que no te presentaste. Es tu primera falta: elige otro horario antes del ${fechaLarga(aviso.reponerHasta, zona)}, y no pagas de nuevo.`,
        boton: "Reponer mi sesión",
        destino: `${sesion(aviso.sesionId)}/reprogramar`,
      };
    case "nueva_reserva":
      return {
        titulo: `Nueva reserva · ${fechaCorta(aviso.iniciaEn, zona)}`,
        asunto: `Nueva reserva: ${aviso.builder}, ${fechaCorta(aviso.iniciaEn, zona)}`,
        texto: `Tienes una nueva sesión de ${aviso.modulo} (sesión ${aviso.numero} de ${aviso.total}). También te avisamos si un builder cancela, reprograma o reporta un problema.`,
        boton: "Ver mi agenda",
        destino: "/profesional",
      };
    case "modulo_devuelto":
      return {
        titulo: "Tu módulo volvió con comentarios",
        asunto: "Tu módulo tiene comentarios",
        texto: `Administración revisó ${aviso.modulo} y lo devolvió con comentarios. Corrígelo y envíalo otra vez.`,
        boton: "Ver los comentarios",
        destino: "/profesional",
      };
  }
}

/* ---------- Correo ---------- */

export type IdCategoria =
  | "cambios"
  | "recordatorios"
  | "pagos"
  | "certificados"
  | "modulos";

export interface Categoria {
  id: IdCategoria;
  titulo: string;
  detalle: string;
  /** Siempre llega: no se puede apagar. */
  obligatoria: boolean;
}

/** Qué puede elegir el builder. Las obligatorias van primero. */
export const CATEGORIAS: readonly Categoria[] = [
  {
    id: "cambios",
    titulo: "Cambios de fecha y cancelaciones",
    detalle:
      "Siempre te escribimos si tu sesión cambia de fecha o se cancela, para que no la pierdas.",
    obligatoria: true,
  },
  {
    id: "recordatorios",
    titulo: "Recordatorios de mis sesiones",
    detalle: "24 horas y 1 hora antes.",
    obligatoria: false,
  },
  {
    id: "pagos",
    titulo: "Mis pagos",
    detalle: "Cuando pagas, cuando se libera y si hay una devolución.",
    obligatoria: false,
  },
  {
    id: "certificados",
    titulo: "Mis certificados",
    detalle: "Cuando un certificado está listo.",
    obligatoria: false,
  },
  {
    id: "modulos",
    titulo: "Módulos nuevos",
    detalle: "Cuando se abre un módulo que te interesa.",
    obligatoria: false,
  },
];

const CATEGORIA: Record<TipoAviso, IdCategoria> = {
  check_incompleto: "recordatorios",
  sesion_pagada: "pagos",
  sesion_proxima: "recordatorios",
  hora_de_entrar: "recordatorios",
  confirmar_sesion: "recordatorios",
  liberacion_proxima: "pagos",
  certificado_listo: "certificados",
  certificado_anulado: "certificados",
  respuesta_reporte: "pagos",
  sesion_no_realizada: "cambios",
  falta_reponible: "cambios",
  // Los de la profesional no se pueden apagar: no tiene preferencias.
  nueva_reserva: "cambios",
  modulo_devuelto: "cambios",
};

/** Solo se ven en la app. */
const SOLO_APP: readonly TipoAviso[] = ["hora_de_entrar"];

export function categoriaDe(tipo: TipoAviso): IdCategoria {
  return CATEGORIA[tipo];
}

/** Lo que apagó. Lo que no aparece, está encendido. */
export type PreferenciasCorreo = Partial<Record<IdCategoria, boolean>>;

export function llegaPorCorreo(
  tipo: TipoAviso,
  preferencias: PreferenciasCorreo,
): boolean {
  if (SOLO_APP.includes(tipo)) return false;
  const categoria = CATEGORIAS.find((c) => c.id === CATEGORIA[tipo]);
  return (
    categoria?.obligatoria === true || preferencias[CATEGORIA[tipo]] !== false
  );
}

/* ---------- Cuándo llegó ---------- */

const MINUTO_MS = 60_000;

/** «Hace 1 hora», «Ayer» o «1 de diciembre», en la zona de quien mira. */
export function cuandoLlego(creadoEn: Date, ahora: Date, zona: string) {
  const minutos = Math.floor(
    (ahora.getTime() - creadoEn.getTime()) / MINUTO_MS,
  );
  if (minutos < 1) return "Hace un momento";
  if (minutos < 60)
    return minutos === 1 ? "Hace 1 minuto" : `Hace ${minutos} minutos`;
  const horas = Math.floor(minutos / 60);
  const hoy = enZona(ahora, zona).dia;
  const dia = enZona(creadoEn, zona).dia;
  if (dia === hoy) return horas === 1 ? "Hace 1 hora" : `Hace ${horas} horas`;
  const ayer = new Date(Date.parse(hoy) - 86_400_000)
    .toISOString()
    .slice(0, 10);
  if (dia === ayer) return "Ayer";
  const p = partes(creadoEn, zona);
  return `${p.numero} de ${p.mes}`;
}
