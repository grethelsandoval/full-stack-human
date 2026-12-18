import {
  HORAS_PARA_REPONER,
  puedeReprogramar,
  type Reprogramacion,
} from "../dominio/faltas";
import type { Booking } from "./bookings";

export function isSelectableDay(day: Date, today: Date) {
  const start = new Date(today);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() + 1);
  const limit = new Date(start);
  limit.setDate(limit.getDate() + 45);
  const weekday = day.getDay();
  return day >= start && day <= limit && weekday !== 0 && weekday !== 6;
}

export function buildMonthGrid(year: number, month: number) {
  const first = new Date(year, month, 1);
  const offset = (first.getDay() + 6) % 7;
  const cells: Date[] = [];
  for (let i = -offset; cells.length < 42; i++) {
    cells.push(new Date(year, month, 1 + i));
  }
  return cells;
}

export function combineDateTime(day: Date, hour: number, minute: number) {
  const date = new Date(day);
  date.setHours(hour, minute, 0, 0);
  return date;
}

export function browserTimezone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

function capitalize(text: string) {
  return text.replace(/\./g, "").replace(/^\p{L}/u, (c) => c.toUpperCase());
}

/** "Martes 6 oct 2026" */
export function formatDay(date: Date, timeZone?: string) {
  const parts = new Intl.DateTimeFormat("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone,
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return capitalize(
    `${get("weekday")} ${get("day")} ${get("month")} ${get("year")}`,
  );
}

/** "Mar 6 oct · 19:00" */
export function formatShort(date: Date, timeZone?: string) {
  const day = new Intl.DateTimeFormat("es-ES", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone,
  })
    .format(date)
    .replace(",", "");
  return `${capitalize(day)} · ${formatTime(date, timeZone)}`;
}

/** "19:00" */
export function formatTime(date: Date, timeZone?: string) {
  return new Intl.DateTimeFormat("es-ES", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone,
  }).format(date);
}

/** "GMT-4" */
export function offsetLabel(date: Date, timeZone?: string) {
  try {
    const part = new Intl.DateTimeFormat("en-US", {
      timeZone,
      timeZoneName: "shortOffset",
    })
      .formatToParts(date)
      .find((p) => p.type === "timeZoneName");
    return part?.value.replace("-", "−") ?? "";
  } catch {
    return "";
  }
}

/* ---------- cambiar la fecha ---------- */

/** Pasado este margen sin que la profesional la inicie, la sesión no se realizó. */
const MARGEN_INICIO_MS = 5 * 60_000;
const HORA_MS = 3_600_000;

export type ReglaCambio =
  | Reprogramacion
  | { puede: false; cuentaComoFalta: false; motivo: "sin_pago" };

export interface SituacionCambio {
  regla: ReglaCambio;
  /** La profesional no la inició a tiempo: el cambio no cuenta como falta. */
  noIniciada: boolean;
  /** Si faltó y aún no la repuso, hasta cuándo puede elegir otro horario. */
  reponerHasta: Date | null;
}

/**
 * Qué puede hacer el builder con la fecha de una sesión, según las reglas de
 * faltas. Solo se cambia una sesión pagada y sin confirmar.
 */
export function situacionCambio(booking: Booking, now: Date): SituacionCambio {
  const iniciaEn = new Date(booking.sessionAt);
  const faltaEn = booking.studentAbsentAt
    ? new Date(booking.studentAbsentAt)
    : null;
  const noIniciada =
    booking.status === "funded" &&
    !booking.psychologistMarkedAt &&
    !faltaEn &&
    now.getTime() > iniciaEn.getTime() + MARGEN_INICIO_MS;
  const reponerHasta = faltaEn
    ? new Date(faltaEn.getTime() + HORAS_PARA_REPONER * HORA_MS)
    : null;
  if (booking.status !== "funded") {
    return {
      regla: { puede: false, cuentaComoFalta: false, motivo: "sin_pago" },
      noIniciada,
      reponerHasta,
    };
  }
  const regla = puedeReprogramar({
    iniciaEn,
    ahora: now,
    // La falta registrada ya cuenta aunque el dato no traiga el total.
    faltas: Math.max(booking.absences ?? 0, faltaEn ? 1 : 0),
    noIniciada,
    faltaEn,
  });
  return { regla, noIniciada, reponerHasta };
}

export const reglaReprogramar = (booking: Booking, now: Date) =>
  situacionCambio(booking, now).regla;

/**
 * La sesión con su nueva fecha. Con menos de 24 h suma la falta; al reponer
 * una falta o una sesión no iniciada, borra las marcas de la fecha anterior.
 * El pago no cambia.
 */
export function aplicarReprogramacion(
  booking: Booking,
  sessionAt: Date,
  timezone: string,
  now: Date,
): Booking {
  const { regla, noIniciada } = situacionCambio(booking, now);
  if (!regla.puede) throw new Error("Esta sesión ya no se puede reprogramar.");
  const nueva: Booking = {
    ...booking,
    sessionAt: sessionAt.toISOString(),
    timezone,
    absences: (booking.absences ?? 0) + (regla.cuentaComoFalta ? 1 : 0),
  };
  if (booking.studentAbsentAt)
    nueva.absences = Math.max(nueva.absences ?? 0, 1);
  if (noIniciada || booking.studentAbsentAt) {
    delete nueva.psychologistMarkedAt;
    delete nueva.studentAbsentAt;
  }
  return nueva;
}
