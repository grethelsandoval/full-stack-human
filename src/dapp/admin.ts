/** Reglas del panel de administración: monedas y métricas. */

export type Currency = "BOB" | "ARS";
export type Prices = Record<
  Currency,
  { active: boolean; price: number | null }
>;

const CURRENCIES: Currency[] = ["BOB", "ARS"];

/** Sin un precio válido, una moneda no se puede activar. */
export function canActivate(prices: Prices, currency: Currency) {
  return (prices[currency].price ?? 0) > 0;
}

/** Precios que ve el alumno al pagar. Vacío: pagos en pausa. */
export function paymentOptions(prices: Prices) {
  return CURRENCIES.flatMap((currency) => {
    const { active, price } = prices[currency];
    return active && price !== null && canActivate(prices, currency)
      ? [{ currency, price }]
      : [];
  });
}

/* ---------- fechas ---------- */

/** Días «2026-10-06». Un extremo vacío no limita. */
export interface Range {
  from?: string | null;
  to?: string | null;
}

const BOLIVIA = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/La_Paz",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function dayInBolivia(date: string) {
  const instant = new Date(date);
  if (Number.isNaN(instant.getTime())) {
    throw new RangeError("La fecha no es válida.");
  }
  const parts = BOLIVIA.formatToParts(instant);
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** `2026-10-06`. Rechaza un día que no existe, como el 31 de febrero. */
function requireDay(day: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) {
    throw new RangeError("La fecha no es válida.");
  }
  const [year, month, date] = day.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, date));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== date
  ) {
    throw new RangeError("La fecha no es válida.");
  }
}

/** Los dos extremos cuentan completos, en la hora de Bolivia. */
export function inRange(
  date: string,
  from?: string | null,
  to?: string | null,
) {
  if (from != null) requireDay(from);
  if (to != null) requireDay(to);
  const day = dayInBolivia(date);
  return (!from || day >= from) && (!to || day <= to);
}

/* ---------- métricas ---------- */

export interface Session {
  studentId: string;
  status: "created" | "funded" | "released" | "disputed";
  /** Cuándo la marcó la psicóloga como iniciada. */
  startedAt?: string;
  /** Cuándo la confirmó el alumno. */
  completedAt?: string;
  studentAbsent?: boolean;
}

export interface Enrollment {
  studentId: string;
  status: "en curso" | "terminado" | "abandonado";
}

export interface Platform {
  psychologists: { status: "invitada" | "activa" | "baja" }[];
  students: { id: string; check: "sin empezar" | "a medias" | "terminado" }[];
  sessions: Session[];
  enrollments: Enrollment[];
}

const countStudents = (items: { studentId: string }[]) =>
  new Set(items.map((item) => item.studentId)).size;

/** El rango solo cambia las sesiones dadas, por el día en que se iniciaron. */
export function metrics(data: Platform, { from, to }: Range = {}) {
  return {
    psychologists: data.psychologists.filter((p) => p.status === "activa")
      .length,
    // Pagadas también si el alumno no respondió; las faltas no se dieron.
    sessionsGiven: data.sessions.filter(
      (s) =>
        s.status === "released" &&
        s.startedAt &&
        !s.studentAbsent &&
        inRange(s.startedAt, from, to),
    ).length,
    onboarded: data.students.filter((s) => s.check === "terminado").length,
    enrolled: countStudents(
      data.sessions.filter((s) => s.status !== "created"),
    ),
    takingModules: countStudents(
      data.enrollments.filter((e) => e.status === "en curso"),
    ),
  };
}

/** Una liberación ya hecha: su fecha y su monto, en centavos. */
export interface Release {
  at: string;
  amount: number;
}

/** Montos en centavos enteros. */
export interface Payment {
  /** Cuándo se pagó. Vacío si no llegó a pagarse. */
  paidAt: string | null;
  currency: Currency;
  amount: number;
  /** Cada liberación de la tabla `liberaciones`, con su fecha y su monto. */
  releases: Release[];
  refunded: number;
}

export interface Activity {
  payments: Payment[];
  /** Cuándo se marcó cada falta de un alumno. */
  absences: string[];
  enrollments: Enrollment[];
  /** Cuántos se emitieron. */
  certificates: number;
}

/**
 * Dinero por moneda, que nunca se suma entre sí, faltas, módulos abandonados y
 * certificados. El rango cambia el dinero protegido (el día en que se pagó),
 * lo liberado (el día en que se liberó, no el del pago) y las faltas.
 * Lo protegido es lo que sigue sin liberar ni devolver.
 */
export function activity(data: Activity, { from, to }: Range = {}) {
  const money: Record<Currency, { held: number; released: number }> = {
    BOB: { held: 0, released: 0 },
    ARS: { held: 0, released: 0 },
  };
  for (const payment of data.payments) {
    if (!payment.paidAt) continue;
    const released = payment.releases.reduce(
      (sum, item) => sum + item.amount,
      0,
    );
    if (inRange(payment.paidAt, from, to)) {
      money[payment.currency].held +=
        payment.amount - released - payment.refunded;
    }
    for (const item of payment.releases) {
      if (inRange(item.at, from, to)) {
        money[payment.currency].released += item.amount;
      }
    }
  }
  return {
    money,
    absences: data.absences.filter((date) => inRange(date, from, to)).length,
    abandonedModules: data.enrollments.filter((e) => e.status === "abandonado")
      .length,
    certificates: data.certificates,
  };
}
