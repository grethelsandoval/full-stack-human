import { cleanup, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ALL_SESSIONS,
  ANA,
  MARKED,
  MODULE,
  WALLET,
  booking,
  button,
  chooseSlot,
  firstFreeDay,
  mock,
  noButton,
  openApp,
  scheduleAndReachPayment,
  seedAccount,
  seedReleased,
  session,
  setModule,
  ticket,
  type SessionData,
  type User,
} from "./preparar";
import {
  canConfirm,
  canReschedule,
  loadBookings,
  moduleProgress,
  saveBooking,
} from "../bookings";
import { findModule } from "../catalog";
import { SESSIONS_PER_MODULE } from "../config";
import { buildMonthGrid, isSelectableDay } from "../scheduling";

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

  it("CP-F-03: con menos de 24 h reprograma sin pagar, pero cuenta como falta", async () => {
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
  });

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

    it("CP-F-09: no deja agendar a la misma hora", async () => {
      const user = openApp(`#/agendar/${MODULE.id}`);
      await trySlot(user, "19:00", "Continuar al pago");
      expect(screen.queryByText("Paga tu sesión 1")).toBeNull();
    });

    it("CP-F-09: no deja reprogramar a la misma hora", async () => {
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

  it("CP-F-11: usa la duración del módulo, no siempre 45 min", () => {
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

describe("reglas de agenda", () => {
  it("CP-F-05: tracks module progress until every session is released", () => {
    const released = Array.from({ length: SESSIONS_PER_MODULE }, (_, i) =>
      booking({ id: `C${i}`, sessionNumber: i + 1, status: "released" }),
    );
    const midway = moduleProgress(
      released.slice(0, 2).concat(booking({ id: "C9", sessionNumber: 3 })),
      MODULE.id,
    );
    expect(midway).toMatchObject({
      released: 2,
      nextSessionNumber: 3,
      completed: false,
    });
    expect(midway.active?.id).toBe("C9");
    const done = moduleProgress(released, MODULE.id);
    expect(done.completed).toBe(true);
    expect(done.lastReleased?.sessionNumber).toBe(SESSIONS_PER_MODULE);
  });

  it("CP-F-02 · CP-F-08: allows a free reschedule with 24 h notice and persists bookings per wallet", () => {
    const b = booking();
    // Already used the one late reschedule (provisional field name).
    const used = { ...b, absences: 1 };
    expect(canReschedule(b, new Date("2026-10-05T22:00:00.000Z"))).toBe(true);
    expect(canReschedule(used, new Date("2026-10-06T00:00:00.000Z"))).toBe(
      false,
    );
    // CP-H-12 (P1): solo se confirma después de que la profesional la inicia.
    expect(canConfirm(b)).toBe(false);
    expect(
      canConfirm({ ...b, psychologistMarkedAt: "2026-10-06T23:02:00.000Z" }),
    ).toBe(true);
    expect(canConfirm(booking({ status: "released" }))).toBe(false);
    saveBooking(b);
    expect(loadBookings(WALLET)).toHaveLength(1);
    expect(loadBookings("OTHER")).toHaveLength(0);
  });

  it("CP-F-06: only offers weekdays from tomorrow in a Monday-first grid", () => {
    const today = new Date(2026, 8, 27);
    expect(isSelectableDay(new Date(2026, 8, 28), today)).toBe(true);
    expect(isSelectableDay(new Date(2026, 9, 3), today)).toBe(false);
    expect(buildMonthGrid(2026, 9)[3].getDate()).toBe(1);
  });
});
