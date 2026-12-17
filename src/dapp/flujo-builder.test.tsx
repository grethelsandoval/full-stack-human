/**
 * Recorrido del builder (alumno) por la app completa, sección por sección.
 * Cada prueba lleva el ID de su caso en qa/casos/.
 *
 * La cuenta (Google) y el pago protegido se simulan: aquí se comprueba lo que
 * hace la app, no los servicios externos. Eso se prueba a mano (CP-A-01, CP-G-07).
 *
 * `it.fails` marca un error conocido: describe lo que DEBERÍA pasar. Cuando la
 * app se corrija, esa prueba avisará y habrá que cambiar `it.fails` por `it`.
 */
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  type Booking,
  type BookingStatus,
  canReschedule,
  loadBookings,
  meetIsOpen,
  saveBooking,
} from "./bookings";
import { findModule } from "./catalog";
import { SESSIONS_PER_MODULE } from "./config";
import DApp from "./DApp";
import type { EscrowActions } from "./escrow";
import {
  buildResult,
  loadCheck,
  QUESTIONS,
  saveCheck,
} from "./humanStackCheck";
import { loadName, saveClaim, saveName } from "./profile";
import { isSelectableDay } from "./scheduling";
import { EMPTY_BALANCES } from "./stellar";
import type { WalletState } from "./useWallet";

// Son recorridos completos: en un equipo lento, 5 s no siempre alcanzan.
vi.setConfig({ testTimeout: 30_000 });

const ANA = "GANA0000000000000000000000000000000000000000000000000000";
const BRUNO = "GBRUNO00000000000000000000000000000000000000000000000000";
const NOW = new Date("2026-10-01T15:00:00.000Z"); // jueves
const MODULE = findModule("regulacion-de-la-confianza")!;
const ALL_SESSIONS = Array.from(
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

vi.mock("./useWallet", () => ({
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

vi.mock("./escrow", async (original) => ({
  ...(await original<typeof import("./escrow")>()),
  useEscrow: () => mock.escrow as unknown as EscrowActions,
}));

/** Datos que la app aún no tiene. Nombres provisionales, se definen al programar. */
type SessionData = Booking & {
  /** Cuándo marcó la psicóloga el inicio de la sesión (CP-H-06). */
  psychologistMarkedAt?: string;
  /** Cuándo marcó la psicóloga que el alumno faltó (CP-M-37). */
  studentAbsentAt?: string;
  /** Cuántas veces faltó a esta sesión. */
  absences?: number;
};

function session(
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
const MARKED = { psychologistMarkedAt: "2026-10-06T23:02:00.000Z" };
const SESSION_STARTED = new Date("2026-10-06T23:10:00.000Z");
const SESSION_ENDED = new Date("2026-10-06T23:50:00.000Z");

/** Sesiones 1..n ya realizadas y confirmadas. */
function seedReleased(count: number) {
  for (let n = 1; n <= count; n++) saveBooking(session(n, "released"));
}

function checkResult(values: number[]) {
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
function seedAccount() {
  saveName(ANA, "Ana Rojas");
  saveCheck(checkResult([4, 4, 3, 3, 4, 3, 2, 3, 4, 4]));
}

function seedClaim() {
  seedReleased(SESSIONS_PER_MODULE);
  saveClaim({
    wallet: ANA,
    moduleId: MODULE.id,
    holder: "Ana Rojas",
    claimedAt: NOW.toISOString(),
  });
}

/**
 * Datos que cargará la psicóloga y la app aún no tiene. Nombres provisionales,
 * se definen al programar. Se quitan solos al terminar cada prueba.
 */
interface ModuleData {
  sessions?: number;
  sessionMinutes?: number;
  guidelines?: string;
}
interface PsychologistData {
  photo?: string;
  bio?: string;
  languages?: string[];
}
const originalPsychologist = MODULE.psychologist;
function setModule(data: ModuleData, psychologist: PsychologistData = {}) {
  Object.assign(MODULE, data, {
    psychologist: { ...originalPsychologist, ...psychologist },
  });
}
function resetModule() {
  MODULE.psychologist = originalPsychologist;
  for (const key of ["sessions", "sessionMinutes", "guidelines"])
    Reflect.deleteProperty(MODULE, key);
}

function openApp(hash = "#/") {
  window.history.replaceState(null, "", hash);
  const user = userEvent.setup();
  render(<DApp escrowConfigured />);
  return user;
}

/** Deja una operación «en curso» hasta llamar a finish(), como en la vida real. */
function holdOpen(action: "deploy" | "approve") {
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

type User = ReturnType<typeof userEvent.setup>;
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const noButton = (name: string | RegExp) =>
  expect(screen.queryByRole("button", { name })).toBeNull();
const ticket = () => screen.getByLabelText("Ticket de la sesión");
const firstFreeDay = () =>
  screen
    .getAllByRole("gridcell")
    .find((cell) => !(cell as HTMLButtonElement).disabled)!;

async function chooseSlot(user: User, label = "19:00") {
  await user.click(firstFreeDay());
  await user.click(button(label));
}

async function scheduleAndReachPayment(user: User) {
  await chooseSlot(user);
  await user.click(button("Continuar al pago"));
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

describe("1 · Crear cuenta y entrar", () => {
  it("CP-A-04: la primera vez pide el nombre, lo guarda y lleva al check", async () => {
    mock.account.profileName = "Ana Rojas";
    const user = openApp();
    const input = screen.getByLabelText("Nombre y apellido");
    expect(input).toHaveValue("Ana Rojas");
    await user.clear(input);
    await user.type(input, " A ");
    expect(button("Continuar")).toBeDisabled();
    await user.clear(input);
    await user.type(input, "  Ana Rojas Paz ");
    await user.click(button("Continuar"));
    expect(loadName(ANA)).toBe("Ana Rojas Paz");
    expect(button("Haz el Human Stack Check")).toBeInTheDocument();
  });

  it("CP-A-03: quien ya tiene cuenta entra directo al panel", () => {
    seedAccount();
    openApp();
    expect(
      screen.getByRole("heading", { name: "Hola, Ana" }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Nombre y apellido")).toBeNull();
  });

  it("CP-A-05: si el ingreso falla, muestra el error y deja reintentar", async () => {
    mock.account.authenticated = false;
    mock.login.mockImplementationOnce(() => {
      throw new Error("No se pudo abrir Google.");
    });
    const user = openApp();
    await user.click(button(/Continuar con Google/));
    expect(screen.getByText("No se pudo abrir Google.")).toBeInTheDocument();
    await user.click(button(/Continuar con Google/));
    expect(mock.login).toHaveBeenCalledTimes(2);
    expect(screen.queryByText("No se pudo abrir Google.")).toBeNull();
  });

  it("CP-A-02: después de cerrar sesión, ninguna dirección muestra datos", async () => {
    seedAccount();
    saveBooking(session(1));
    const user = openApp("#/perfil");
    await user.click(button("Cerrar sesión"));
    for (const hash of ["#/perfil", "#/sesiones", "#/sesion/CSESION1"]) {
      window.location.hash = hash;
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(button(/Continuar con Google/)).toBeInTheDocument();
      expect(document.body).not.toHaveTextContent(/Ana|Shirley/);
    }
  });

  it("CP-A-06: otra cuenta en el mismo navegador no ve los datos de la primera", () => {
    seedAccount();
    saveBooking(session(1));
    mock.account.address = BRUNO;
    saveName(BRUNO, "Bruno Díaz");
    saveCheck({ ...checkResult(Array(10).fill(3)), wallet: BRUNO });
    openApp("#/sesion/CSESION1");
    expect(screen.getByText(/Sesión no encontrada/)).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent("Shirley");
  });
});

describe("2 · Cuestionario", () => {
  async function answer(user: User, count: number, option = /Muchas veces/) {
    for (let i = 0; i < count; i++) {
      await user.click(screen.getByRole("radio", { name: option }));
      await user.click(button(/Siguiente|Ver mi resultado/));
    }
  }

  it("CP-B-03: no avanza sin responder y al volver conserva la respuesta", async () => {
    saveName(ANA, "Ana Rojas");
    const user = openApp("#/check/preguntas");
    expect(button("Siguiente")).toBeDisabled();
    await answer(user, 1);
    expect(screen.getByText("Pregunta 2")).toBeInTheDocument();
    expect(button("Siguiente")).toBeDisabled();
    await user.click(button("Volver"));
    expect(screen.getByRole("radio", { name: /Muchas veces/ })).toBeChecked();
  });

  it.fails(
    "CP-B-01: al recargar a la mitad conserva las respuestas",
    async () => {
      saveName(ANA, "Ana Rojas");
      const user = openApp("#/check/preguntas");
      await answer(user, 4);
      cleanup();
      openApp("#/check/preguntas");
      expect(screen.getByText("Pregunta 5")).toBeInTheDocument();
    },
  );

  it("CP-B-02: el resultado muestra las 5 capas con su nombre BESSI", () => {
    seedAccount();
    openApp("#/check/resultado");
    const rows = within(
      screen.getByRole("list", { name: "Resultado por capa" }),
    ).getAllByRole("listitem");
    expect(rows.map((row) => row.querySelector("p")?.textContent)).toEqual([
      "Runtime (Autogestión)",
      "API (Participación social)",
      "Merge (Cooperación)",
      "Firewall (Resiliencia emocional)",
      "Fork (Innovación)",
    ]);
  });

  it.fails("CP-B-02: el resultado muestra el aviso nuevo (R-B-02)", () => {
    seedAccount();
    openApp("#/check/resultado");
    expect(document.body).toHaveTextContent(
      "El Human Stack Check es una evaluación rápida creada por Full Stack Human",
    );
  });

  it("CP-B-04: puede dejar el check para después y retomarlo desde el panel", async () => {
    saveName(ANA, "Ana Rojas");
    const user = openApp();
    await user.click(button("Hacerlo más tarde"));
    expect(
      screen.getByRole("heading", { name: "Hola, Ana" }),
    ).toBeInTheDocument();
    await user.click(button("Haz el Human Stack Check"));
    expect(
      screen.getByRole("heading", { name: /¿Cómo sueles responder/ }),
    ).toBeInTheDocument();
  });

  it("CP-B-05: repetir el check reemplaza el resultado anterior", async () => {
    seedAccount();
    const user = openApp("#/perfil");
    await user.click(button("Repetir el Human Stack Check"));
    await user.click(button("Haz el Human Stack Check"));
    await answer(user, 10, /Casi siempre/);
    expect(
      screen.getByRole("heading", { name: "Tu Human Stack, en 5 capas." }),
    ).toBeInTheDocument();
    expect(loadCheck(ANA)?.scores).toEqual({
      runtime: 10,
      api: 10,
      merge: 10,
      firewall: 10,
      fork: 10,
    });
  });
});

describe("3 · Inscribirse a un programa (módulo)", () => {
  beforeEach(seedAccount);

  it("CP-D-01: al filtrar por capa solo aparecen sus módulos", async () => {
    const user = openApp("#/modulos");
    const modules = () =>
      screen
        .queryAllByRole("button", { name: /sesiones · / })
        .map((card) => card.querySelector(".fa-h3")?.textContent);
    expect(modules()).toHaveLength(3);
    await user.click(button("Merge"));
    expect(modules()).toEqual(["Habilidad para el trabajo en equipo"]);
    await user.click(button("Fork"));
    expect(modules()).toEqual([]);
    expect(
      screen.getByText(/Aún no hay módulos disponibles en Fork/),
    ).toBeInTheDocument();
  });

  it("CP-D-02: un módulo «próximamente» no se puede agendar", () => {
    openApp("#/modulos");
    const upcoming = screen
      .getAllByRole("list")
      .find((list) => list.textContent?.includes("Habilidades compuestas"))!;
    expect(within(upcoming).queryAllByRole("button")).toHaveLength(0);
    expect(within(upcoming).queryAllByRole("link")).toHaveLength(0);
  });

  it("CP-D-04: del catálogo a la inscripción; el módulo queda «En curso»", async () => {
    const user = openApp("#/modulos");
    await user.click(button(/Regulación de la autoconfianza/));
    await user.click(button("Agenda tu primera sesión"));
    await scheduleAndReachPayment(user);
    await user.click(button(/^Pagar/));
    expect(
      await screen.findByText("Sesión agendada y pagada"),
    ).toBeInTheDocument();
    await user.click(button("Módulos"));
    expect(button(/Regulación de la autoconfianza/)).toHaveTextContent(
      "En curso · 0 de 5",
    );
  });

  it("CP-D-05: la dirección de un módulo que no existe muestra un aviso", () => {
    openApp("#/agendar/no-existe");
    expect(screen.getByText("Módulo no encontrado.")).toBeInTheDocument();
  });

  it.fails("CP-D-06: la ficha muestra los datos que cargó la psicóloga", () => {
    const guidelines = "Trae un ejemplo reciente de tu trabajo.";
    setModule({ sessions: 8, sessionMinutes: 60, guidelines });
    openApp(`#/modulo/${MODULE.id}`);
    expect(document.body).toHaveTextContent(MODULE.summary);
    expect(screen.getByText(/^~?8$/)).toBeInTheDocument();
    expect(screen.getByText("60 min")).toBeInTheDocument();
    expect(screen.getByText(guidelines)).toBeInTheDocument();
  });

  it.fails(
    "CP-D-07: la ficha muestra foto, biografía e idiomas de quien entrena",
    () => {
      const bio = "Acompaña a equipos de tecnología desde 2018.";
      setModule(
        {},
        {
          photo: "data:image/png;base64,iVBORw0KGgo=",
          bio,
          languages: ["Español", "Quechua"],
        },
      );
      openApp(`#/modulo/${MODULE.id}`);
      expect(screen.getByText("Shirley Ali")).toBeInTheDocument();
      expect(screen.getByRole("img", { name: /Shirley Ali/ })).toHaveAttribute(
        "src",
      );
      expect(screen.getByText(bio)).toBeInTheDocument();
      expect(document.body).toHaveTextContent(/Español.*Quechua/);
    },
  );

  it.todo("CP-D-08: solo se ofrece la última versión del módulo");
});

describe("4 · Elegir horario", () => {
  beforeEach(seedAccount);

  it.each(ALL_SESSIONS)(
    "CP-F-05: agenda la sesión %i y no otra hasta confirmarla",
    async (number) => {
      seedReleased(number - 1);
      const user = openApp(`#/agendar/${MODULE.id}`);
      expect(
        screen.getByText(`Agenda tu sesión ${number}`),
      ).toBeInTheDocument();
      await scheduleAndReachPayment(user);
      expect(screen.getByText(`Paga tu sesión ${number}`)).toBeInTheDocument();
      cleanup();

      // Con esa sesión todavía abierta, no se puede agendar otra.
      saveBooking(session(number));
      openApp(`#/agendar/${MODULE.id}`);
      expect(screen.queryByRole("grid")).toBeNull();
      expect(button(`Ver mi sesión ${number}`)).toBeInTheDocument();
    },
  );

  it("CP-F-05: con el módulo terminado no ofrece una sexta sesión", () => {
    seedReleased(SESSIONS_PER_MODULE);
    openApp(`#/agendar/${MODULE.id}`);
    expect(screen.queryByRole("grid")).toBeNull();
    expect(button("Ver mi credencial")).toBeInTheDocument();
  });

  it("CP-F-06: exige día y hora, y solo ofrece días hábiles desde mañana", async () => {
    const user = openApp(`#/agendar/${MODULE.id}`);
    expect(button("19:00")).toBeDisabled();
    await user.click(firstFreeDay());
    expect(button("Continuar al pago")).toBeDisabled();
    await user.click(button("19:00"));
    expect(button("Continuar al pago")).toBeEnabled();

    const today = new Date(2026, 9, 1);
    const selectable = (month: number, day: number) =>
      isSelectableDay(new Date(2026, month, day), today);
    expect(selectable(9, 1)).toBe(false); // hoy
    expect(selectable(9, 2)).toBe(true); // mañana
    expect(selectable(9, 4)).toBe(false); // domingo
    expect(selectable(10, 16)).toBe(true); // último día permitido
    expect(selectable(10, 17)).toBe(false);
  });

  it("CP-F-02: con más de 24 h reprograma sin pagar de nuevo", async () => {
    const before = session(1);
    saveBooking(before);
    const user = openApp("#/sesion/CSESION1");
    await user.click(button("Reprogramar"));
    await chooseSlot(user, "11:00");
    await user.click(button("Confirmar nuevo horario"));
    const [after, ...others] = loadBookings(ANA);
    const date = new Date(after.sessionAt);
    expect([date.getDate(), date.getHours()]).toEqual([2, 11]);
    expect((after as SessionData).absences ?? 0).toBe(0); // no es una falta
    expect(after).toMatchObject({
      contractId: before.contractId,
      amount: before.amount,
      status: "funded",
    });
    expect(others).toHaveLength(0);
    expect(mock.escrow.deploy).not.toHaveBeenCalled();
    expect(mock.escrow.fund).not.toHaveBeenCalled();
  });

  it.fails(
    "CP-F-03: con menos de 24 h reprograma sin pagar, pero cuenta como falta",
    async () => {
      vi.setSystemTime(new Date("2026-10-06T12:00:00.000Z")); // faltan 11 h
      saveBooking(session(1));
      const user = openApp("#/sesion/CSESION1");
      await user.click(button("Reprogramar"));
      expect(document.body).toHaveTextContent(/primera falta/i);
      await chooseSlot(user);
      await user.click(button("Confirmar nuevo horario"));
      const [after, ...others] = loadBookings(ANA);
      expect(Date.parse(after.sessionAt)).toBeGreaterThan(Date.now());
      expect(after).toMatchObject({ status: "funded", absences: 1 });
      expect(others).toHaveLength(0);
      expect(mock.escrow.deploy).not.toHaveBeenCalled();
      expect(mock.escrow.fund).not.toHaveBeenCalled();
    },
  );

  it("CP-F-08: si ya usó su oportunidad, con menos de 24 h no reprograma, ni con la dirección directa", () => {
    const used = session(1, "funded", { absences: 1 });
    const at = (iso: string) => canReschedule(used, new Date(iso));
    expect(at("2026-10-05T23:00:00.000Z")).toBe(true); // 24 h exactas
    expect(at("2026-10-05T23:00:01.000Z")).toBe(false);

    vi.setSystemTime(new Date("2026-10-06T12:00:00.000Z"));
    saveBooking(used);
    openApp("#/sesion/CSESION1");
    noButton("Reprogramar");
    cleanup();
    openApp("#/sesion/CSESION1/reprogramar");
    expect(screen.getByText(/faltan menos de 24 h/)).toBeInTheDocument();
  });

  it.fails(
    "CP-F-07: en otro dispositivo se ve el horario reprogramado",
    async () => {
      const original = session(1);
      mock.escrow.listMine.mockResolvedValue([
        {
          contractId: original.contractId,
          engagementId: original.engagementId,
          description: `Agendada para ${original.sessionAt}.`,
          amount: 3,
          balance: 3,
          flags: {},
        },
      ]);
      saveBooking(original);
      const user = openApp("#/sesion/CSESION1");
      await user.click(button("Reprogramar"));
      await chooseSlot(user, "11:00");
      await user.click(button("Confirmar nuevo horario"));
      const moved = loadBookings(ANA)[0].sessionAt;
      cleanup();

      window.localStorage.clear(); // otro dispositivo: sin la copia local
      seedAccount();
      openApp("#/sesion/CSESION1");
      await screen.findByLabelText("Ticket de la sesión");
      expect(loadBookings(ANA)[0].sessionAt).toBe(moved);
    },
  );

  describe("CP-F-09 · dos módulos a la misma hora", () => {
    const other = findModule("trabajo-en-equipo")!;

    /** Ana ya tiene una sesión de otro módulo mañana a las 19:00. */
    beforeEach(() =>
      saveBooking(
        session(1, "funded", {
          id: "COTRA",
          contractId: "COTRA",
          moduleId: other.id,
          engagementId: `${other.id}-s1-ABC`,
          sessionAt: new Date(2026, 9, 2, 19, 0).toISOString(),
        }),
      ),
    );

    /** Intenta elegir el horario y continuar, hasta donde la app lo deje. */
    async function trySlot(user: User, slot: string, next: string) {
      await user.click(firstFreeDay());
      for (const name of [slot, next]) {
        const target = screen.queryByRole("button", { name });
        if (target) await user.click(target);
      }
    }

    it.fails("CP-F-09: no deja agendar a la misma hora", async () => {
      const user = openApp(`#/agendar/${MODULE.id}`);
      await trySlot(user, "19:00", "Continuar al pago");
      expect(screen.queryByText("Paga tu sesión 1")).toBeNull();
    });

    it.fails("CP-F-09: no deja reprogramar a la misma hora", async () => {
      const before = session(1);
      saveBooking(before);
      const user = openApp("#/sesion/CSESION1/reprogramar");
      await trySlot(user, "19:00", "Confirmar nuevo horario");
      const after = loadBookings(ANA).find((b) => b.id === before.id)!;
      expect(after.sessionAt).toBe(before.sessionAt);
    });

    it("CP-F-09: sí deja agendar el mismo día a otra hora", async () => {
      const user = openApp(`#/agendar/${MODULE.id}`);
      await trySlot(user, "11:00", "Continuar al pago");
      expect(screen.getByText("Paga tu sesión 1")).toBeInTheDocument();
    });
  });

  it("CP-F-04: el builder ve la hora en su zona", () => {
    saveBooking(session(1, "funded", { timezone: "America/La_Paz" }));
    openApp("#/sesion/CSESION1");
    expect(ticket()).toHaveTextContent(/Martes 6 oct 2026.*19:00 – 19:45/);
    cleanup();
    saveBooking(session(1, "funded", { timezone: "Europe/Madrid" }));
    openApp("#/sesion/CSESION1");
    expect(ticket()).toHaveTextContent(/Miércoles 7 oct 2026.*01:00 – 01:45/);
  });

  it.todo("CP-F-10: solo se pueden elegir los horarios disponibles");

  it.fails("CP-F-11: usa la duración del módulo, no siempre 45 min", () => {
    setModule({ sessionMinutes: 60 });
    vi.setSystemTime(new Date("2026-10-06T23:55:00.000Z")); // minuto 55
    saveBooking(session(1, "funded", MARKED));
    openApp("#/sesion/CSESION1");
    expect(ticket()).toHaveTextContent("19:00 – 20:00");
    expect(
      screen.getByRole("link", { name: /Entrar a Meet/ }),
    ).toBeInTheDocument();
  });
});

describe("5 · Pagar la sesión", () => {
  beforeEach(seedAccount);

  it.each(ALL_SESSIONS)(
    "CP-G-03: paga la sesión %i y el dinero queda retenido",
    async (number) => {
      seedReleased(number - 1);
      const user = openApp(`#/agendar/${MODULE.id}`);
      await scheduleAndReachPayment(user);
      await user.click(button("Pagar 3.00 USDC"));
      expect(
        await screen.findByText("3.00 USDC retenidos en escrow"),
      ).toBeInTheDocument();
      expect(mock.escrow.deploy).toHaveBeenCalledOnce();
      expect(mock.escrow.deploy.mock.calls[0][1]).toBe(number);
      expect(mock.escrow.fund).toHaveBeenCalledOnce();
      expect(mock.escrow.release).not.toHaveBeenCalled();
      expect(
        loadBookings(ANA).find((b) => b.sessionNumber === number)?.status,
      ).toBe("funded");
    },
  );

  it("CP-G-06: antes de pagar muestra el resumen completo", async () => {
    const user = openApp(`#/agendar/${MODULE.id}`);
    await scheduleAndReachPayment(user);
    for (const text of [
      "Regulación de la autoconfianza",
      "1 de ~5",
      "Vie 2 oct · 19:00",
      "Shirley Ali",
      "3.00",
    ])
      expect(screen.getByRole("main")).toHaveTextContent(text);
  });

  it("CP-G-01: doble clic en «Pagar» cobra una sola vez", async () => {
    const user = openApp(`#/agendar/${MODULE.id}`);
    await scheduleAndReachPayment(user);
    const finish = holdOpen("deploy");
    await user.dblClick(button(/^Pagar/));
    expect(button(/Firma 1 de 2/)).toBeDisabled();
    finish();
    await screen.findByText("Sesión agendada y pagada");
    expect(mock.escrow.deploy).toHaveBeenCalledOnce();
    expect(mock.escrow.fund).toHaveBeenCalledOnce();
    expect(loadBookings(ANA)).toHaveLength(1);
  });

  it("CP-G-01: recargar después de pagar no ofrece pagar otra vez", () => {
    saveBooking(session(1));
    openApp(`#/pagar/${MODULE.id}`);
    noButton(/^Pagar/);
    expect(button("Ver mi sesión 1")).toBeInTheDocument();
  });

  it("CP-G-02: si el pago se rechaza, explica y no reserva la sesión", async () => {
    mock.escrow.deploy.mockRejectedValueOnce(new Error("Pago rechazado."));
    const user = openApp(`#/agendar/${MODULE.id}`);
    await scheduleAndReachPayment(user);
    await user.click(button(/^Pagar/));
    expect(await screen.findByText("Pago rechazado.")).toBeInTheDocument();
    expect(loadBookings(ANA)).toHaveLength(0);
    expect(button(/^Pagar/)).toBeEnabled();
  });

  it("CP-G-04: un pago a medias se retoma sin crear otra reserva", async () => {
    mock.escrow.fund.mockRejectedValueOnce(new Error("Se cortó la conexión."));
    const user = openApp(`#/agendar/${MODULE.id}`);
    await scheduleAndReachPayment(user);
    await user.click(button(/^Pagar/));
    expect(
      await screen.findByText("Se cortó la conexión."),
    ).toBeInTheDocument();
    expect(loadBookings(ANA)[0].status).toBe("created");
    await user.click(button(/Depositar 3.00 USDC/));
    expect(
      await screen.findByText("3.00 USDC retenidos en escrow"),
    ).toBeInTheDocument();
    expect(mock.escrow.deploy).toHaveBeenCalledOnce();
    expect(loadBookings(ANA)).toHaveLength(1);
  });

  it.todo("CP-G-08: puede pagar la sesión o el módulo completo");
  it.todo("CP-G-09: todas las sesiones usan el precio de cada moneda");
  it.todo("CP-G-11: módulo completo: cada sesión libera solo su parte");

  it("CP-G-10: una sesión ya pagada conserva su precio", () => {
    saveBooking(session(1, "funded", { amount: 2 })); // hoy el precio es 3
    openApp("#/sesion/CSESION1");
    expect(document.body).toHaveTextContent("2.00 USDC");
    expect(document.body).not.toHaveTextContent("3.00 USDC");
  });
});

describe("6 · Ingresar a la sesión", () => {
  beforeEach(seedAccount);

  it.each(ALL_SESSIONS)(
    "CP-H-03: entra a la sala de la sesión %i desde 10 min antes",
    (number) => {
      seedReleased(number - 1);
      saveBooking(session(number));
      vi.setSystemTime(new Date("2026-10-06T22:49:00.000Z")); // 11 min antes
      openApp(`#/sesion/CSESION${number}`);
      expect(screen.queryByRole("link", { name: /Entrar a Meet/ })).toBeNull();
      expect(button(/Entrar a Meet · se activa 10 min antes/)).toBeDisabled();
      cleanup();

      vi.setSystemTime(new Date("2026-10-06T22:50:00.000Z")); // 10 min antes
      openApp(`#/sesion/CSESION${number}`);
      expect(
        screen.getByRole("link", { name: /Entrar a Meet/ }),
      ).toHaveAttribute("href", MODULE.psychologist.meetUrl);
    },
  );

  it("CP-H-03: la sala se cierra al terminar los 45 minutos", () => {
    const at = (iso: string) => meetIsOpen(session(1), new Date(iso));
    expect(at("2026-10-06T23:45:00.000Z")).toBe(true);
    expect(at("2026-10-06T23:45:01.000Z")).toBe(false);
  });

  it.each(["created", "disputed", "released"] as const)(
    "CP-H-05: una sesión en estado «%s» no da acceso a la sala",
    (status) => {
      vi.setSystemTime(new Date("2026-10-06T23:00:00.000Z"));
      saveBooking(session(1, status));
      openApp("#/sesion/CSESION1");
      expect(ticket()).toBeInTheDocument();
      expect(screen.queryByText(/Entrar a Meet/)).toBeNull();
    },
  );

  it("CP-C-01: el panel muestra la próxima sesión en su zona horaria", () => {
    saveBooking(session(1));
    openApp();
    const next = screen.getByRole("region", {
      name: /Regulación de la autoconfianza · sesión 1/,
    });
    expect(next).toHaveTextContent("Martes 6 oct 2026");
    expect(next).toHaveTextContent("19:00 · Google Meet con Shirley Ali");
  });

  it.fails(
    "CP-H-13: si la psicóloga no la inició, dice «Sesión no realizada»",
    () => {
      vi.setSystemTime(new Date("2026-10-06T23:05:01.000Z")); // 5 min y 1 s
      saveBooking(session(1));
      openApp("#/sesion/CSESION1");
      expect(screen.getByText("Sesión no realizada")).toBeInTheDocument();
      noButton(/^Confirmar/);
    },
  );
});

describe("7 · La psicóloga marca la sesión al inicio", () => {
  beforeEach(seedAccount);

  it.fails.each(ALL_SESSIONS)(
    "CP-H-06: en la sesión %i el alumno ve a qué hora la marcó ella",
    (number) => {
      vi.setSystemTime(SESSION_STARTED);
      seedReleased(number - 1);
      saveBooking(session(number, "funded", MARKED));
      openApp(`#/sesion/CSESION${number}/confirmar`);
      const list = screen.getByRole("list", { name: "Confirmaciones" });
      expect(list).toHaveTextContent("Shirley Ali");
      expect(list).toHaveTextContent("19:02");
    },
  );

  it.fails("CP-H-06: si no la marcó, la app no dice que confirmó", () => {
    vi.setSystemTime(SESSION_ENDED);
    saveBooking(session(1));
    openApp("#/sesion/CSESION1/confirmar");
    expect(document.body).not.toHaveTextContent("Shirley Ali confirmó");
  });
});

describe("8 · Confirmar la sesión y liberar el pago", () => {
  beforeEach(() => {
    seedAccount();
    vi.setSystemTime(SESSION_ENDED);
  });

  it.fails.each(ALL_SESSIONS)(
    "CP-H-12: sin la marca de la psicóloga no se puede confirmar la sesión %i",
    async (number) => {
      seedReleased(number - 1);
      saveBooking(session(number)); // ella no la marcó
      const user = openApp(`#/sesion/CSESION${number}/confirmar`);
      const confirm = screen.queryByRole("button", { name: /^Confirmar / });
      if (confirm) await user.click(confirm);
      expect(mock.escrow.approve).not.toHaveBeenCalled();
      expect(mock.escrow.release).not.toHaveBeenCalled();
    },
  );

  it.each(ALL_SESSIONS)(
    "CP-H-07: al confirmar la sesión %i se libera ese pago y avanza el módulo",
    async (number) => {
      const last = number === SESSIONS_PER_MODULE;
      seedReleased(number - 1);
      saveBooking(session(number, "funded", MARKED));
      const user = openApp(`#/sesion/CSESION${number}`);
      await user.click(button("Confirmar que recibí la sesión"));
      expect(mock.escrow.release).not.toHaveBeenCalled();
      const label = last
        ? "Confirmar y completar el módulo"
        : "Confirmar que recibí la sesión";
      const finish = holdOpen("approve");
      await user.dblClick(button(label));
      expect(button(label)).toBeDisabled();
      finish();
      expect(
        await screen.findByText(`Sesión ${number} confirmada.`),
      ).toBeInTheDocument();
      expect(mock.escrow.approve).toHaveBeenCalledOnce();
      expect(mock.escrow.release).toHaveBeenCalledOnce();
      expect(mock.escrow.release.mock.calls[0][0]).toBe(`CSESION${number}`);
      expect(screen.getByText(`${number} / 5`)).toBeInTheDocument();
      expect(
        button(last ? "Continuar" : "Agenda tu siguiente sesión"),
      ).toBeInTheDocument();
    },
  );

  it("CP-H-08: si falla a la mitad, al reintentar solo libera el pago", async () => {
    mock.escrow.release.mockRejectedValueOnce(new Error("Sin conexión."));
    saveBooking(session(1, "funded", MARKED));
    const user = openApp("#/sesion/CSESION1/confirmar");
    await user.click(button("Confirmar que recibí la sesión"));
    expect(await screen.findByText("Sin conexión.")).toBeInTheDocument();
    expect(loadBookings(ANA)[0].status).toBe("approved");
    await user.click(button("Liberar el pago"));
    expect(await screen.findByText("Sesión 1 confirmada.")).toBeInTheDocument();
    expect(mock.escrow.approve).toHaveBeenCalledOnce();
    expect(mock.escrow.release).toHaveBeenCalledTimes(2);
  });

  it.fails("CP-H-02: avisa que el pago se libera solo a las 48 h", () => {
    vi.setSystemTime(SESSION_ENDED);
    saveBooking(session(1, "funded", MARKED));
    openApp("#/sesion/CSESION1/confirmar");
    expect(document.body).not.toHaveTextContent("PLAZO POR COMPLETAR");
    expect(document.body).not.toHaveTextContent("entra en disputa");
    expect(document.body).toHaveTextContent(/48 h/);
    // 48 h desde la marca (martes 6, 19:02), no desde el final de la sesión.
    expect(document.body).toHaveTextContent(/8 oct.*19:02/);
  });

  it.fails("CP-H-09: una sesión sin pagar no se puede confirmar", async () => {
    saveBooking(session(1, "created"));
    const user = openApp("#/sesion/CSESION1/confirmar");
    const confirm = screen.queryByRole("button", { name: /^Confirmar que/ });
    if (confirm) await user.click(confirm);
    expect(mock.escrow.release).not.toHaveBeenCalled();
  });

  it.fails("CP-H-10: no dice «Liberado» si el pago sigue retenido", () => {
    saveBooking(session(1));
    openApp("#/sesion/CSESION1/liberada");
    expect(screen.queryByText("Liberado")).toBeNull();
  });

  it("CP-I-01: al reportar un problema el pago se congela y no sigue el módulo", async () => {
    seedReleased(1);
    // Sin la marca de la psicóloga: reportar debe ser posible aunque no llegue.
    saveBooking(session(2));
    const user = openApp("#/sesion/CSESION2/confirmar");
    await user.click(button("Tuve un problema con la sesión"));
    expect(mock.escrow.dispute).not.toHaveBeenCalled();
    await user.click(button("Sí, abrir disputa"));
    expect(await screen.findByText("Sesión en disputa")).toBeInTheDocument();
    expect(mock.escrow.dispute).toHaveBeenCalledOnce();
    expect(mock.escrow.release).not.toHaveBeenCalled();
    noButton(/Confirmar que recibí/);
    cleanup();
    openApp(`#/agendar/${MODULE.id}`);
    expect(screen.queryByRole("grid")).toBeNull();
    expect(screen.getByText(/Tu sesión 2 está en disputa/)).toBeInTheDocument();
  });

  /** Reprograma la sesión 1 y comprueba que no se pague de nuevo. */
  async function replaceSession() {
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

  it.fails(
    "CP-I-02: si la psicóloga no la inició, reprograma sin pagar de nuevo",
    async () => {
      saveBooking(session(1));
      await replaceSession();
    },
  );

  describe("El alumno no se presentó", () => {
    const ABSENT = {
      ...MARKED,
      studentAbsentAt: "2026-10-06T23:20:00.000Z",
      absences: 1,
    };
    const IN_TIME = new Date("2026-10-08T23:19:00.000Z"); // 47 h 59 min
    const TOO_LATE = new Date("2026-10-08T23:21:00.000Z"); // 48 h 1 min

    it.fails(
      "CP-H-14: la primera vez reprograma sin pagar, dentro de 48 h",
      async () => {
        vi.setSystemTime(IN_TIME);
        saveBooking(session(1, "funded", ABSENT));
        await replaceSession();
      },
    );

    it.fails.each([
      ["no la reemplazó en 48 h", ABSENT, TOO_LATE],
      ["faltó por segunda vez", { ...ABSENT, absences: 2 }, IN_TIME],
    ])(
      "CP-H-15: si %s, la sesión no cuenta y lo invita a pagar una nueva",
      async (_, data, now) => {
        vi.setSystemTime(now);
        saveBooking(session(1, "released", data)); // el pago ya se liberó
        const user = openApp("#/sesion/CSESION1");
        noButton("Reprogramar");
        await user.click(button("Agenda una nueva sesión"));
        expect(screen.getByText("Agenda tu sesión 1")).toBeInTheDocument();
      },
    );

    it.todo("CP-H-16: módulo completo: a la segunda falta queda «Abandonado»");
    it.todo("CP-H-17: módulo completo: sin reemplazo pierde solo esa sesión");
  });
});

describe("9 · Recibir el certificado", () => {
  beforeEach(seedAccount);

  it("CP-J-03: al terminar las 5 sesiones reclama su certificado con sus datos", async () => {
    seedReleased(SESSIONS_PER_MODULE);
    const user = openApp("#/credenciales");
    await user.click(button(/Lista para reclamar/));
    await user.click(button("Reclama tu credencial"));
    const credential = screen.getByRole("img", {
      name: /Credencial de Regulación de la autoconfianza/,
    });
    for (const text of [
      "Ana Rojas",
      "Regulación de la autoconfianza",
      "Firewall",
      "Jueves 1 oct 2026",
      "Shirley Ali",
      "FSH-CRED-RC-",
    ])
      expect(credential).toHaveTextContent(text);
  });

  it("CP-J-04: con 4 de 5 sesiones no hay certificado, ni con la dirección directa", () => {
    seedReleased(SESSIONS_PER_MODULE - 1);
    for (const page of ["reclamar", "credencial"]) {
      openApp(`#/${page}/${MODULE.id}`);
      expect(
        screen.getByText(/Completa las sesiones del módulo/),
      ).toBeInTheDocument();
      cleanup();
    }
    openApp("#/credenciales");
    expect(screen.getByText(/Aún no tienes credenciales/)).toBeInTheDocument();
  });

  it("CP-J-05: compartir copia el texto con el enlace de respaldo", async () => {
    seedClaim();
    const user = openApp(`#/credencial/${MODULE.id}`);
    await user.click(button("Compartir credencial"));
    expect(await screen.findByText("Enlace copiado")).toBeInTheDocument();
    const copied = await navigator.clipboard.readText();
    expect(copied).toContain("Completé Regulación de la autoconfianza");
    expect(copied).toContain("h-release-5");
  });

  it("CP-J-09: una sesión sin respuesta en 48 h cuenta para el certificado", () => {
    seedReleased(SESSIONS_PER_MODULE - 1);
    // La psicóloga la marcó y el pago se liberó solo: no hay firma del alumno.
    saveBooking(session(SESSIONS_PER_MODULE, "released", MARKED));
    vi.setSystemTime(new Date("2026-10-08T23:03:00.000Z")); // 48 h 1 min
    openApp(`#/reclamar/${MODULE.id}`);
    expect(button("Reclama tu credencial")).toBeInTheDocument();
  });

  it.fails("CP-J-08: un módulo de 3 sesiones termina en la tercera", () => {
    setModule({ sessions: 3 });
    seedReleased(3);
    openApp(`#/agendar/${MODULE.id}`);
    expect(button("Ver mi credencial")).toBeInTheDocument();
  });

  it.fails("CP-J-08: un módulo de 8 sesiones no termina en la quinta", () => {
    setModule({ sessions: 8 });
    seedReleased(5);
    openApp(`#/agendar/${MODULE.id}`);
    expect(screen.getByText("Agenda tu sesión 6")).toBeInTheDocument();
  });
});

describe("10 · Perfil", () => {
  beforeEach(seedAccount);

  it("CP-K-02: cambia su nombre y se actualiza en el panel", async () => {
    const user = openApp("#/perfil");
    const input = screen.getByLabelText("Nombre en tu credencial");
    noButton("Guardar nombre");
    await user.clear(input);
    await user.type(input, "A");
    noButton("Guardar nombre");
    await user.clear(input);
    await user.type(input, "Lucía Paz");
    await user.click(button("Guardar nombre"));
    expect(loadName(ANA)).toBe("Lucía Paz");
    await user.click(button("Volver"));
    expect(
      screen.getByRole("heading", { name: "Hola, Lucía" }),
    ).toBeInTheDocument();
  });

  it("CP-K-03: cambiar el nombre no altera un certificado ya emitido", () => {
    seedClaim();
    saveName(ANA, "Lucía Paz");
    openApp(`#/credencial/${MODULE.id}`);
    expect(screen.getByText("Ana Rojas")).toBeInTheDocument();
    expect(screen.queryByText("Lucía Paz")).toBeNull();
  });

  it("CP-K-04: muestra su correo y su saldo", () => {
    mock.account.usdc = "12.5";
    openApp("#/perfil");
    expect(screen.getByText("ana@example.com")).toBeInTheDocument();
    expect(screen.getByText("12.50 USDC")).toBeInTheDocument();
  });

  it.fails("CP-K-01: descarga una copia de sus datos", async () => {
    const files: Blob[] = [];
    const create = vi.fn((file: Blob) => {
      files.push(file);
      return "blob:datos";
    });
    vi.stubGlobal(
      "URL",
      Object.assign(URL, { createObjectURL: create, revokeObjectURL: vi.fn() }),
    );
    const user = openApp("#/perfil");
    await user.click(button("Descargar mis datos"));
    expect(create).toHaveBeenCalledOnce();
    expect(files[0].size).toBeGreaterThan(0);
  });

  it.fails("CP-K-01: borra sus datos solo después de confirmar", async () => {
    const user = openApp("#/perfil");
    await user.click(button("Borrar mis datos"));
    expect(loadName(ANA)).toBe("Ana Rojas");
    await user.click(button("Sí, borrar"));
    expect(loadName(ANA)).toBeFalsy();
    expect(loadCheck(ANA)).toBeFalsy();
  });

  it.fails("CP-K-05: guarda su profesión y su edad", async () => {
    const user = openApp("#/perfil");
    await user.type(screen.getByLabelText("Profesión"), "Diseñadora");
    await user.type(screen.getByLabelText("Edad"), "29");
    await user.click(button(/^Guardar/));
    cleanup();
    openApp("#/perfil");
    expect(screen.getByLabelText("Profesión")).toHaveValue("Diseñadora");
    expect(screen.getByLabelText("Edad")).toHaveDisplayValue("29");
  });

  it.todo("CP-K-06: dice que solo verá sus datos quien lo entrena");
});

describe("Transversal", () => {
  beforeEach(seedAccount);

  it.fails.each([
    ["panel", "#/"],
    ["módulos", "#/modulos"],
    ["detalle del módulo", `#/modulo/${MODULE.id}`],
    ["sesión", "#/sesion/CSESION1"],
    ["perfil", "#/perfil"],
  ])("CP-P-01: sin palabras de cripto ni «1 a 1» en %s", (_name, hash) => {
    saveBooking(session(1));
    openApp(hash);
    expect(document.body).not.toHaveTextContent(
      /USDC|wallet|escrow|blockchain|testnet|stellar|\bgas\b|1 a 1/i,
    );
  });
});
