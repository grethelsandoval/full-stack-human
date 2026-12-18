import type { Monto } from "../dominio/pagos";
import type { Booking } from "./bookings";
import { clearCheck } from "./humanStackCheck";

const NAME_KEY = "fsh-hub:name";
const CLAIM_KEY = "fsh-hub:credentials";

export function loadName(wallet: string): string | null {
  try {
    return window.localStorage.getItem(`${NAME_KEY}:${wallet}`);
  } catch {
    return null;
  }
}

export function saveName(wallet: string, name: string) {
  try {
    window.localStorage.setItem(`${NAME_KEY}:${wallet}`, name.trim());
  } catch {
    /* storage unavailable: the name lives only for this visit */
  }
}

export function firstName(name: string | null) {
  return name?.trim().split(/\s+/)[0] ?? "";
}

export interface CredentialClaim {
  wallet: string;
  moduleId: string;
  holder: string;
  claimedAt: string;
}

function readClaims(): CredentialClaim[] {
  try {
    const raw = window.localStorage.getItem(CLAIM_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as CredentialClaim[]) : [];
  } catch {
    return [];
  }
}

export function loadClaims(wallet: string) {
  return readClaims().filter((claim) => claim.wallet === wallet);
}

export function saveClaim(claim: CredentialClaim) {
  const others = readClaims().filter(
    (item) =>
      !(item.wallet === claim.wallet && item.moduleId === claim.moduleId),
  );
  try {
    window.localStorage.setItem(CLAIM_KEY, JSON.stringify([claim, ...others]));
  } catch {
    /* storage unavailable */
  }
}

/** ID legible: FSH-CRED-<MÓDULO>-<últimos 6 del escrow de la última sesión>. */
export function credentialId(moduleId: string, lastSession: Booking) {
  const code = moduleId
    .split("-")
    .filter((part) => part.length > 2)
    .map((part) => part[0].toUpperCase())
    .join("");
  return `FSH-CRED-${code}-${lastSession.contractId.slice(-6).toUpperCase()}`;
}

// ---------- Mis datos ----------

const ABOUT_KEY = "fsh-hub:sobre-ti";
const TESTS_KEY = "fsh-hub:pruebas";
const BALANCE_KEY = "fsh-hub:saldo";
const LOG_KEY = "fsh-hub:registro-datos";

function readJson<T>(key: string, empty: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : empty;
  } catch {
    return empty;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable */
  }
}

function remove(key: string) {
  try {
    window.localStorage.removeItem(key);
  } catch {
    /* storage unavailable */
  }
}

/** Profesión y edad. Opcionales: solo las ve quien lo acompaña en un módulo. */
export interface About {
  profesion: string;
  edad: number | null;
}

export const EMPTY_ABOUT: About = { profesion: "", edad: null };

export function loadAbout(wallet: string): About {
  if (!wallet) return EMPTY_ABOUT;
  const saved = readJson<Partial<About>>(`${ABOUT_KEY}:${wallet}`, {});
  return {
    profesion: typeof saved.profesion === "string" ? saved.profesion : "",
    edad: Number.isSafeInteger(saved.edad) ? (saved.edad as number) : null,
  };
}

export function saveAbout(wallet: string, about: About) {
  writeJson(`${ABOUT_KEY}:${wallet}`, {
    profesion: about.profesion.trim(),
    edad: about.edad,
  });
}

/** La edad escrita, en años. null si está vacía; NaN si no es válida. */
export function parseAge(text: string): number | null {
  const value = text.trim();
  if (!value) return null;
  if (!/^\d{1,3}$/.test(value) || Number(value) === 0) return Number.NaN;
  return Number(value);
}

/**
 * Estado de una prueba psicológica. Solo eso: las respuestas y los puntajes
 * viven en el sitio de pacientes y nunca llegan a esta app.
 */
export type TestStatus =
  | { estado: "pendiente" }
  | { estado: "completado"; fecha: string };

export interface TestsStatus {
  bessi: TestStatus;
  bigFive: TestStatus;
}

const PENDING: TestStatus = { estado: "pendiente" };

function readTest(value: unknown): TestStatus {
  const test = value as Partial<{ estado: string; fecha: string }> | null;
  return test?.estado === "completado" && typeof test.fecha === "string"
    ? { estado: "completado", fecha: test.fecha }
    : PENDING;
}

export function loadTests(wallet: string): TestsStatus {
  const saved = wallet
    ? readJson<Partial<Record<keyof TestsStatus, unknown>>>(
        `${TESTS_KEY}:${wallet}`,
        {},
      )
    : {};
  return { bessi: readTest(saved.bessi), bigFive: readTest(saved.bigFive) };
}

/** Lo escribe el sitio de pacientes. En modo de prueba solo lo usan las pruebas. */
export function saveTests(wallet: string, tests: TestsStatus) {
  writeJson(`${TESTS_KEY}:${wallet}`, tests);
}

/** Saldo de la cuenta. null mientras no haya uno configurado. */
export function loadBalance(wallet: string): Monto | null {
  if (!wallet) return null;
  const saved = readJson<Partial<Monto> | null>(
    `${BALANCE_KEY}:${wallet}`,
    null,
  );
  return saved &&
    Number.isSafeInteger(saved.centavos) &&
    (saved.centavos as number) >= 0 &&
    (saved.moneda === "BOB" || saved.moneda === "ARS")
    ? { centavos: saved.centavos as number, moneda: saved.moneda }
    : null;
}

/** Lo escribe el conector de pagos. En modo de prueba solo lo usan las pruebas. */
export function saveBalance(wallet: string, balance: Monto) {
  writeJson(`${BALANCE_KEY}:${wallet}`, balance);
}

/** Registro de cada descarga o borrado de datos. Guarda la cuenta, no a la persona. */
export interface DataRequest {
  cuenta: string;
  tipo: "descarga" | "borrado";
  fecha: string;
}

export function loadDataLog(): DataRequest[] {
  const log = readJson<unknown>(LOG_KEY, []);
  return Array.isArray(log) ? (log as DataRequest[]) : [];
}

export function logDataRequest(request: DataRequest) {
  writeJson(LOG_KEY, [...loadDataLog(), request]);
}

/** Sesiones pagadas cuyo pago aún no se liberó. Impiden borrar la cuenta (P7). */
export function pendingPaidSessions(bookings: Booking[]) {
  return bookings
    .filter((booking) =>
      ["funded", "approved", "disputed"].includes(booking.status),
    )
    .sort((a, b) => a.sessionAt.localeCompare(b.sessionAt));
}

/**
 * Borra los datos personales de la cuenta en este navegador: nombre,
 * profesión, edad, check, estado de las pruebas y certificados, que dejan de
 * ser válidos. Las reservas quedan: son los pagos, que se conservan.
 */
export function eraseAccountData(wallet: string) {
  remove(`${NAME_KEY}:${wallet}`);
  remove(`${ABOUT_KEY}:${wallet}`);
  remove(`${TESTS_KEY}:${wallet}`);
  remove(`${BALANCE_KEY}:${wallet}`);
  clearCheck(wallet);
  writeJson(
    CLAIM_KEY,
    readClaims().filter((claim) => claim.wallet !== wallet),
  );
}
