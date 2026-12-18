import { OPORTUNIDADES } from "../dominio/faltas";
import type { Alcance, Moneda } from "../dominio/pagos";
import { findModule } from "./catalog";
import { reglaReprogramar } from "./scheduling";
import {
  MEET_OPENS_MINUTES,
  RESCHEDULE_NOTICE_HOURS,
  SESSION_MINUTES,
  SESSIONS_PER_MODULE,
} from "./config";

/**
 * Cada sesión es un escrow single-release propio. Cada módulo
 * dice cuántas sesiones tiene; se agenda y paga una a la vez.
 */
export type BookingStatus =
  | "created"
  | "funded"
  | "approved"
  | "released"
  | "disputed";

export type TxKey = "deploy" | "fund" | "approve" | "release" | "dispute";

export interface Booking {
  id: string;
  moduleId: string;
  sessionNumber: number;
  wallet: string;
  contractId: string;
  engagementId: string;
  amount: number;
  /** Moneda con la que se pagó. Sin ella, es un pago viejo de la prueba. */
  moneda?: Moneda;
  sessionAt: string;
  timezone: string;
  status: BookingStatus;
  txHashes: Partial<Record<TxKey, string>>;
  createdAt: string;
  /** Qué cubrió el pago. Sin él, solo esta sesión. */
  alcance?: Alcance;
  /** Cuándo la profesional la marcó como iniciada. */
  psychologistMarkedAt?: string;
  /** Cuándo la profesional registró que el builder no se presentó. */
  studentAbsentAt?: string;
  /** Faltas que cuentan para esta sesión, incluida la última. */
  absences?: number;
  /** Se liberó sola: pasaron 48 h desde la marca sin respuesta del builder. */
  autoReleasedAt?: string;
}

const STORAGE_KEY = "fsh-hub:bookings:v2";

export const NEXT_STATUS: Record<BookingStatus, BookingStatus | null> = {
  created: "funded",
  funded: "approved",
  approved: "released",
  released: null,
  disputed: null,
};

const TX_KEYS: Record<BookingStatus, TxKey> = {
  created: "deploy",
  funded: "fund",
  approved: "approve",
  released: "release",
  disputed: "dispute",
};

function readStorage(): Booking[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Booking[]) : [];
  } catch {
    return [];
  }
}

/** Las reservas de todas las cuentas del navegador: ocupan la agenda de cada profesional. */
export function loadAllBookings(): Booking[] {
  return readStorage();
}

export function loadBookings(wallet: string): Booking[] {
  return readStorage().filter((booking) => booking.wallet === wallet);
}

export function saveBooking(booking: Booking): Booking[] {
  const others = readStorage().filter((item) => item.id !== booking.id);
  const next = [booking, ...others];
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* storage unavailable: the booking lives only for this visit */
  }
  return next.filter((item) => item.wallet === booking.wallet);
}

export function advanceBooking(
  booking: Booking,
  hash: string | undefined,
): Booking {
  const status = NEXT_STATUS[booking.status];
  if (!status) return booking;
  const key = TX_KEYS[status];
  return {
    ...booking,
    status,
    txHashes: hash ? { ...booking.txHashes, [key]: hash } : booking.txHashes,
  };
}

export function markDisputed(
  booking: Booking,
  hash: string | undefined,
): Booking {
  return {
    ...booking,
    status: "disputed",
    txHashes: hash ? { ...booking.txHashes, dispute: hash } : booking.txHashes,
  };
}

export function rescheduleBooking(booking: Booking, sessionAt: Date): Booking {
  return { ...booking, sessionAt: sessionAt.toISOString() };
}

export interface ModuleProgress {
  sessions: Booking[];
  released: number;
  /** Sesiones que tiene el módulo. */
  total: number;
  /** Sesión agendada que aún no terminó su ciclo de escrow. */
  active: Booking | null;
  disputed: Booking | null;
  nextSessionNumber: number;
  completed: boolean;
  lastReleased: Booking | null;
  /** Pagó el módulo completo: las demás sesiones no se pagan de nuevo. */
  paidInFull: boolean;
  /** Faltas en todo el módulo. */
  absences: number;
  /** Módulo completo y segunda falta: ya no puede agendar más sesiones. */
  abandoned: boolean;
}

export function moduleProgress(
  bookings: Booking[],
  moduleId: string,
  modulo?: { sessions: number } | null,
): ModuleProgress {
  const sessions = bookings
    .filter((booking) => booking.moduleId === moduleId)
    .sort((a, b) => a.sessionNumber - b.sessionNumber);
  // Una sesión perdida se paga a la profesional, pero no cuenta como avance.
  const releasedSessions = sessions.filter(
    (b) => b.status === "released" && !isAbsence(b),
  );
  const released = releasedSessions.length;
  const total = modulo?.sessions ?? findModule(moduleId)?.sessions ?? SESSIONS_PER_MODULE;
  const active =
    sessions.find((b) =>
      ["created", "funded", "approved"].includes(b.status),
    ) ?? null;
  const disputed = sessions.find((b) => b.status === "disputed") ?? null;
  const paidInFull = sessions.some((b) => b.alcance === "completo");
  const absences = sessions.reduce((suma, b) => suma + (b.absences ?? 0), 0);
  // Con pago por sesión, las faltas cuentan en cada sesión y no cierran el módulo.
  // Como `alFaltar`: pasada la oportunidad de reponer, el módulo completo se abandona.
  const abandoned = paidInFull && absences > OPORTUNIDADES;
  return {
    sessions,
    released,
    total,
    active,
    disputed,
    nextSessionNumber: released + 1,
    completed: !abandoned && released >= total,
    lastReleased: releasedSessions.at(-1) ?? null,
    paidInFull,
    absences,
    abandoned,
  };
}

export function sessionStart(booking: Booking) {
  return new Date(booking.sessionAt);
}

export function sessionEnd(
  booking: Booking,
  modulo?: { sessionMinutes: number } | null,
) {
  const minutes =
    modulo?.sessionMinutes ??
    findModule(booking.moduleId)?.sessionMinutes ??
    SESSION_MINUTES;
  return new Date(sessionStart(booking).getTime() + minutes * 60_000);
}

export function sessionHasPassed(booking: Booking, now = new Date()) {
  return sessionStart(booking).getTime() <= now.getTime();
}

/** Si se puede cambiar la fecha, según las reglas de faltas (`reglaReprogramar`). */
export function canReschedule(booking: Booking, now = new Date()) {
  return reglaReprogramar(booking, now).puede;
}

export function rescheduleDeadline(booking: Booking) {
  return new Date(
    sessionStart(booking).getTime() - RESCHEDULE_NOTICE_HOURS * 3_600_000,
  );
}

export function meetIsOpen(booking: Booking, now = new Date()) {
  const opens = sessionStart(booking).getTime() - MEET_OPENS_MINUTES * 60_000;
  return (
    now.getTime() >= opens && now.getTime() <= sessionEnd(booking).getTime()
  );
}

/** Solo después de que la profesional la inicia, y con el pago protegido. */
export function canConfirm(booking: Booking) {
  if (booking.status !== "funded" && booking.status !== "approved")
    return false;
  // Ya confirmó: solo falta liberar, y eso no depende de la marca.
  if (booking.status === "approved") return true;
  return markedAt(booking) !== null && !isAbsence(booking);
}

/** Minutos que tiene la profesional para iniciarla. */
export const START_GRACE_MINUTES = 5;
/** Horas para reponer una falta, desde que se registró. */
export const MAKE_UP_HOURS = 48;
/** Horas sin respuesta del builder tras la marca, antes de liberarse sola. */
export const AUTO_RELEASE_HOURS = 48;

const addHours = (iso: string, hours: number) =>
  new Date(Date.parse(iso) + hours * 3_600_000);

export function startDeadline(booking: Booking) {
  return new Date(
    sessionStart(booking).getTime() + START_GRACE_MINUTES * 60_000,
  );
}

/**
 * Cuándo la profesional inició este horario. Una marca anterior a que se
 * abra la sala es de un horario viejo (por ejemplo, antes de reponer una
 * falta) y no cuenta.
 */
export function markedAt(booking: Booking) {
  if (!booking.psychologistMarkedAt) return null;
  const marked = new Date(booking.psychologistMarkedAt);
  const opens = sessionStart(booking).getTime() - MEET_OPENS_MINUTES * 60_000;
  return marked.getTime() >= opens ? marked : null;
}

/** Pagada y sin la marca de la profesional después de su plazo. */
export function notStarted(booking: Booking, now = new Date()) {
  return (
    booking.status === "funded" &&
    !markedAt(booking) &&
    !isAbsence(booking) &&
    now.getTime() > startDeadline(booking).getTime()
  );
}

/**
 * Falta registrada en este horario. Si la sesión se repuso, el horario nuevo
 * es posterior a la falta y ya no cuenta.
 */
export function isAbsence(booking: Booking) {
  return (
    !!booking.studentAbsentAt &&
    Date.parse(booking.studentAbsentAt) >= sessionStart(booking).getTime()
  );
}

export function makeUpDeadline(booking: Booking) {
  return booking.studentAbsentAt
    ? addHours(booking.studentAbsentAt, MAKE_UP_HOURS)
    : null;
}

/** Primera falta y dentro del plazo: se repone sin pagar de nuevo. */
export function canMakeUp(booking: Booking, now = new Date()) {
  const deadline = makeUpDeadline(booking);
  return (
    booking.status === "funded" &&
    isAbsence(booking) &&
    (booking.absences ?? 1) <= 1 &&
    !!deadline &&
    now.getTime() <= deadline.getTime()
  );
}

export function autoReleaseAt(booking: Booking) {
  const marked = markedAt(booking);
  return marked
    ? new Date(marked.getTime() + AUTO_RELEASE_HOURS * 3_600_000)
    : null;
}

export function minutesUntil(booking: Booking, now = new Date()) {
  return Math.ceil((sessionStart(booking).getTime() - now.getTime()) / 60_000);
}
