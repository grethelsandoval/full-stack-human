/**
 * Cuándo se puede cambiar una sesión y qué pasa cuando el builder falta.
 *
 * Con pago por sesión las faltas se cuentan en esa sesión; con el módulo
 * completo, en todo el módulo. Quien llama pasa la cuenta que corresponde.
 */

const HORA_MS = 3_600_000;
/** Con esta anticipación o más, el cambio es libre. */
export const HORAS_CAMBIO_LIBRE = 24;
/** Plazo para reponer, desde que la profesional marca la falta. */
export const HORAS_PARA_REPONER = 48;
/** Faltas que se pueden reponer. */
export const OPORTUNIDADES = 1;

export type Modalidad = "sesion" | "completo";

export interface Sesion {
  iniciaEn: Date;
  /** Faltas ya registradas, incluida la de `faltaEn`. */
  faltas: number;
  /** Cuántas faltas se pueden reponer. Por defecto, `OPORTUNIDADES`. */
  limite?: number;
  /** La profesional no la inició a tiempo. */
  noIniciada?: boolean;
  /** Cuándo se marcó la falta a esta sesión, si la hubo y no se repuso. */
  faltaEn?: Date | null;
}

export type MotivoNoReprograma =
  | "oportunidad_usada"
  | "ya_empezo"
  | "reposicion_vencida";

export type Reprogramacion =
  | { puede: true; cuentaComoFalta: boolean; sinFechaLimite?: true }
  | { puede: false; cuentaComoFalta: false; motivo: MotivoNoReprograma };

const limiteParaReponer = (faltaEn: Date) =>
  new Date(faltaEn.getTime() + HORAS_PARA_REPONER * HORA_MS);

const no = (motivo: MotivoNoReprograma): Reprogramacion => ({
  puede: false,
  cuentaComoFalta: false,
  motivo,
});

export function puedeReprogramar({
  iniciaEn,
  ahora,
  faltas,
  limite = OPORTUNIDADES,
  noIniciada = false,
  faltaEn,
}: Sesion & { ahora: Date }): Reprogramacion {
  if (noIniciada)
    return { puede: true, cuentaComoFalta: false, sinFechaLimite: true };

  if (faltaEn) {
    if (faltas > limite) return no("oportunidad_usada");
    return ahora <= limiteParaReponer(faltaEn)
      ? { puede: true, cuentaComoFalta: false }
      : no("reposicion_vencida");
  }

  const anticipacion = iniciaEn.getTime() - ahora.getTime();
  if (anticipacion >= HORAS_CAMBIO_LIBRE * HORA_MS)
    return { puede: true, cuentaComoFalta: false };
  if (anticipacion <= 0) return no("ya_empezo");
  return faltas < limite
    ? { puede: true, cuentaComoFalta: true }
    : no("oportunidad_usada");
}

export type ResultadoFalta =
  | { resultado: "reponer"; hasta: Date }
  | { resultado: "pierde_sesion" }
  | { resultado: "abandona_modulo" };

/** Qué pasa al registrar una falta. `faltas` ya la incluye. */
export function alFaltar({
  modalidad,
  faltas,
  faltaEn,
}: {
  modalidad: Modalidad;
  faltas: number;
  faltaEn: Date;
}): ResultadoFalta {
  if (faltas <= OPORTUNIDADES)
    return { resultado: "reponer", hasta: limiteParaReponer(faltaEn) };
  return {
    resultado: modalidad === "completo" ? "abandona_modulo" : "pierde_sesion",
  };
}

/** No repuso a tiempo: pierde solo esa sesión, sin sumar otra falta. */
export function alVencerReposicion(modalidad: Modalidad) {
  return {
    resultado: "pierde_sesion",
    sumaFalta: false,
    /** Con el módulo completo sigue con las demás, que ya están pagadas. */
    pagaDeNuevo: modalidad === "sesion",
  } as const;
}
