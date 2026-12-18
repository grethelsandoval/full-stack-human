/**
 * Reglas de una casilla del calendario de la profesional: su color y qué se
 * puede hacer con ella. La hora siempre entra como argumento.
 */

const START_MARGIN_MS = 5 * 60_000;
/** Plazo para responder, desde que la profesional inicia la sesión. */
const RESPONSE_MS = 48 * 3_600_000;

export interface Slot {
  startsAt: string;
  available: boolean;
  /** Builder que la reservó y pagó. */
  studentId?: string;
  /** Cuándo la marcó la profesional como iniciada. */
  startedAt?: string;
  /** Cuándo la marcó el builder como completada. */
  completedAt?: string;
  studentAbsent?: boolean;
}

export type SlotColor =
  | "vacia"
  | "celeste"
  | "amarillo"
  | "naranja"
  | "verde"
  | "rojo";

export function slotColor(slot: Slot, now: Date): SlotColor {
  if (!slot.studentId) return slot.available ? "celeste" : "vacia";
  if (slot.studentAbsent) return "rojo";
  if (slot.completedAt) return "verde";
  if (slot.startedAt)
    return now.getTime() > Date.parse(slot.startedAt) + RESPONSE_MS
      ? "rojo"
      : "naranja";
  return now.getTime() > Date.parse(slot.startsAt) + START_MARGIN_MS
    ? "rojo"
    : "amarillo";
}

/** De 5 minutos antes a 5 minutos después de la hora, ambos incluidos. */
export function canStart(slot: Slot, now: Date) {
  return (
    slotColor(slot, now) === "amarillo" &&
    now.getTime() >= Date.parse(slot.startsAt) - START_MARGIN_MS
  );
}

export function canComplete(slot: Slot, now: Date) {
  return slotColor(slot, now) === "naranja";
}
