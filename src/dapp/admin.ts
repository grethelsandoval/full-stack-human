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
  const parts = BOLIVIA.formatToParts(new Date(date));
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Los dos extremos cuentan completos, en la hora de Bolivia. */
export function inRange(
  date: string,
  from?: string | null,
  to?: string | null,
) {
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

/** Montos en centavos enteros. */
export interface Payment {
  /** Cuándo se pagó. Vacío si no llegó a pagarse. */
  paidAt: string | null;
  currency: Currency;
  amount: number;
  released: number;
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
 * certificados. El rango cambia los pagos, por el día en que se pagaron, y las
 * faltas. De cada pago cuenta cuánto sigue protegido y cuánto se liberó hasta hoy.
 */
export function activity(data: Activity, { from, to }: Range = {}) {
  const money: Record<Currency, { held: number; released: number }> = {
    BOB: { held: 0, released: 0 },
    ARS: { held: 0, released: 0 },
  };
  for (const payment of data.payments) {
    if (!payment.paidAt || !inRange(payment.paidAt, from, to)) continue;
    const { amount, released, refunded } = payment;
    money[payment.currency].held += amount - released - refunded;
    money[payment.currency].released += released;
  }
  return {
    money,
    absences: data.absences.filter((date) => inRange(date, from, to)).length,
    abandonedModules: data.enrollments.filter((e) => e.status === "abandonado")
      .length,
    certificates: data.certificates,
  };
}
