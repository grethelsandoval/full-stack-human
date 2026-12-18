/**
 * Preparación común de las pruebas del builder, una por sección en esta
 * carpeta. Cada prueba lleva el ID de su caso en qa/casos/.
 *
 * La cuenta (Google) y el pago protegido se simulan: aquí se comprueba lo que
 * hace la app, no los servicios externos. Eso se prueba a mano (CP-A-01, CP-G-07).
 *
 * `it.fails` marca un error conocido: describe lo que DEBERÍA pasar. Cuando la
 * app se corrija, esa prueba avisará y habrá que cambiar `it.fails` por `it`.
 */
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, expect, vi } from "vitest";
import DApp from "../DApp";
import { useDatosLocales } from "../datos/local";
import { registrarDatosLocales } from "../datos/puente-local";
import {
  loadBookings,
  saveBooking,
  type Booking,
  type BookingStatus,
} from "../bookings";
import { findModule, type Psychologist, type TrainingModule } from "../catalog";
import { SESSIONS_PER_MODULE, SESSION_PRICE_USD } from "../config";
import { type EscrowActions } from "../escrow";
import {
  QUESTIONS,
  buildResult,
  saveCheck,
  type CheckResponse,
} from "../humanStackCheck";
import { saveClaim, saveName } from "../profile";
import { EMPTY_BALANCES } from "../stellar";
import { type WalletState } from "../useWallet";

registrarDatosLocales(useDatosLocales);

// Son recorridos completos: en un equipo lento, 5 s no siempre alcanzan.
vi.setConfig({ testTimeout: 30_000 });

export const ANA = "GANA0000000000000000000000000000000000000000000000000000";
export const BRUNO = "GBRUNO00000000000000000000000000000000000000000000000000";
export const NOW = new Date("2026-10-01T15:00:00.000Z"); // jueves
export const MODULE = findModule("regulacion-de-la-confianza")!;
export const ALL_SESSIONS = Array.from(
  { length: SESSIONS_PER_MODULE },
  (_, i) => i + 1,
);

const mock = vi.hoisted(() => ({
  account: {
    address: "",
    authenticated: true,
    profileName: null as string | null,
    usdc: "100",
  },
  login: vi.fn(),
  escrow: {} as Record<string, ReturnType<typeof vi.fn>>,
}));

export { mock };

vi.mock("../useWallet", () => ({
  useWallet: (): WalletState => {
    const [authenticated, setAuthenticated] = useState(
      mock.account.authenticated,
    );
    return {
      address: authenticated ? mock.account.address : null,
      email: "ana@example.com",
      profileName: mock.account.profileName,
      isAuthenticated: authenticated,
      verified: true,
      balances: {
        ...EMPTY_BALANCES,
        exists: true,
        usdc: mock.account.usdc,
        hasUsdcTrustline: true,
      },
      loading: false,
      task: "idle",
      error: null,
      notice: null,
      lastTx: null,
      login: mock.login,
      logout: () => setAuthenticated(false),
      refresh: async () => EMPTY_BALANCES,
      fundXlm: async () => undefined,
      enableUsdc: async () => true,
      claimUsdc: async () => undefined,
      signXdr: async (xdr) => xdr,
      signAndSubmit: async () => "hash",
    };
  },
}));

vi.mock("../escrow", async (original) => ({
  ...(await original<typeof import("../escrow")>()),
  useEscrow: () => mock.escrow as unknown as EscrowActions,
}));

/** Datos que la app aún no tiene. Nombres provisionales, se definen al programar. */
export type SessionData = Booking & {
  /** Cuándo marcó la psicóloga el inicio de la sesión (CP-H-06). */
  psychologistMarkedAt?: string;
  /** Cuándo marcó la psicóloga que el alumno faltó (CP-M-37). */
  studentAbsentAt?: string;
  /** Cuántas veces faltó a esta sesión. */
  absences?: number;
};

export function session(
  sessionNumber: number,
  status: BookingStatus = "funded",
  overrides: Partial<SessionData> = {},
): SessionData {
  const contractId = `CSESION${sessionNumber}`;
  return {
    id: contractId,
    moduleId: MODULE.id,
    sessionNumber,
    wallet: ANA,
    contractId,
    engagementId: `${MODULE.id}-s${sessionNumber}-ABC`,
    amount: 3,
    sessionAt: "2026-10-06T23:00:00.000Z",
    timezone: "America/La_Paz",
    status,
    txHashes:
      status === "released" ? { release: `h-release-${sessionNumber}` } : {},
    createdAt: NOW.toISOString(),
    ...overrides,
  };
}

/** La psicóloga marcó la sesión a las 19:02, al empezar. */
export const MARKED = { psychologistMarkedAt: "2026-10-06T23:02:00.000Z" };
export const SESSION_STARTED = new Date("2026-10-06T23:10:00.000Z");
export const SESSION_ENDED = new Date("2026-10-06T23:50:00.000Z");

/** Sesiones 1..n ya realizadas y confirmadas. */
export function seedReleased(count: number) {
  for (let n = 1; n <= count; n++) saveBooking(session(n, "released"));
}

export function checkResult(values: number[]) {
  return buildResult(
    ANA,
    QUESTIONS.map((q, i) => ({
      question_id: q.id,
      dimension: q.dimension,
      response_value: values[i],
      timestamp: NOW.toISOString(),
    })),
  );
}

/** Ana ya tiene cuenta: guardó su nombre y terminó el check. */
export function seedAccount() {
  saveName(ANA, "Ana Rojas");
  saveCheck(checkResult([4, 4, 3, 3, 4, 3, 2, 3, 4, 4]));
}

export function seedClaim() {
  seedReleased(SESSIONS_PER_MODULE);
  saveClaim({
    wallet: ANA,
    moduleId: MODULE.id,
    holder: "Ana Rojas",
    claimedAt: NOW.toISOString(),
  });
}

/**
 * Cambia el módulo de las pruebas. Vuelve a su estado al terminar cada una.
 * Por defecto se puede agendar aunque en el catálogo sea «próximamente»
 * (D-37): las pruebas de «próximamente» lo piden con `setModule`.
 */
const original = { ...MODULE, upcoming: false };
Object.assign(MODULE, original);
export function setModule(
  data: Partial<TrainingModule>,
  psychologist: Partial<Psychologist> = {},
) {
  Object.assign(MODULE, data, {
    psychologist: { ...original.psychologist, ...psychologist },
  });
}
function resetModule() {
  Object.assign(MODULE, { guidelines: undefined }, original);
}

export function openApp(hash = "#/") {
  window.history.replaceState(null, "", hash);
  const user = userEvent.setup();
  render(<DApp escrowConfigured />);
  return user;
}

/** Deja una operación «en curso» hasta llamar a finish(), como en la vida real. */
export function holdOpen(action: "deploy" | "approve") {
  let finish = () => {};
  const gate = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const run = mock.escrow[action].getMockImplementation() as (
    ...args: unknown[]
  ) => unknown;
  mock.escrow[action].mockImplementation(async (...args: unknown[]) => {
    await gate;
    return run(...args);
  });
  return () => finish();
}

export type User = ReturnType<typeof userEvent.setup>;
export const button = (name: string | RegExp) =>
  screen.getByRole("button", { name });
export const noButton = (name: string | RegExp) =>
  expect(screen.queryByRole("button", { name })).toBeNull();
export const ticket = () => screen.getByLabelText("Ticket de la sesión");
export const firstFreeDay = () =>
  screen
    .getAllByRole("gridcell")
    .find((cell) => !(cell as HTMLButtonElement).disabled)!;

export async function chooseSlot(user: User, label = "19:00") {
  await user.click(firstFreeDay());
  await user.click(button(label));
}

export async function scheduleAndReachPayment(user: User) {
  await chooseSlot(user);
  await user.click(button("Continuar al pago"));
}

/** Reprograma la sesión 1 y comprueba que no se pague de nuevo. */
export async function replaceSession() {
  const user = openApp("#/sesion/CSESION1");
  await user.click(button("Reprogramar"));
  await chooseSlot(user);
  await user.click(button("Confirmar nuevo horario"));
  const [after, ...others] = loadBookings(ANA);
  expect(Date.parse(after.sessionAt)).toBeGreaterThan(Date.now());
  expect(after.status).toBe("funded");
  expect(others).toHaveLength(0);
  expect(mock.escrow.deploy).not.toHaveBeenCalled();
  expect(mock.escrow.fund).not.toHaveBeenCalled();
}

// ---------- Reglas y pantallas sueltas ----------

export const WALLET = "GTESTWALLETADDRESS000000000000000000000000000000000000";

export function responses(values: number[]): CheckResponse[] {
  return QUESTIONS.map((question, index) => ({
    question_id: question.id,
    dimension: question.dimension,
    response_value: values[index],
    timestamp: "2026-10-01T00:00:00.000Z",
  }));
}

export function booking(overrides: Partial<Booking> = {}): Booking {
  return {
    id: "CCONTRACT1",
    moduleId: MODULE.id,
    sessionNumber: 1,
    wallet: WALLET,
    contractId: "CCONTRACTABCDEF123456",
    engagementId: "e-1",
    amount: SESSION_PRICE_USD,
    sessionAt: "2026-10-06T23:00:00.000Z",
    timezone: "America/La_Paz",
    status: "funded",
    txHashes: {},
    createdAt: "2026-09-27T00:00:00.000Z",
    ...overrides,
  };
}

export function wallet(usdc: string): WalletState {
  return {
    address: WALLET,
    email: null,
    profileName: null,
    isAuthenticated: true,
    verified: true,
    balances: { ...EMPTY_BALANCES, exists: true, usdc, hasUsdcTrustline: true },
    loading: false,
    task: "idle",
    error: null,
    notice: null,
    lastTx: null,
    login: vi.fn(),
    logout: vi.fn(),
    refresh: vi.fn(async () => EMPTY_BALANCES),
    fundXlm: vi.fn(async () => undefined),
    enableUsdc: vi.fn(async () => true),
    claimUsdc: vi.fn(async () => undefined),
    signXdr: vi.fn(async (xdr: string) => xdr),
    signAndSubmit: vi.fn(async () => "hash"),
  };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  mock.account = {
    address: ANA,
    authenticated: true,
    profileName: null,
    usdc: "100",
  };
  mock.login = vi.fn();
  mock.escrow = {
    deploy: vi.fn(async (_module: unknown, sessionNumber: number) => ({
      contractId: `CSESION${sessionNumber}`,
      engagementId: `${MODULE.id}-s${sessionNumber}-ABC`,
      hash: `h-deploy-${sessionNumber}`,
    })),
    fund: vi.fn(async () => "h-fund"),
    approve: vi.fn(async () => "h-approve"),
    release: vi.fn(async () => "h-release"),
    dispute: vi.fn(async () => "h-dispute"),
    read: vi.fn(async () => null),
    listMine: vi.fn(async () => []),
  };
});

afterEach(() => {
  cleanup();
  resetModule();
  vi.useRealTimers();
  window.localStorage.clear();
});
