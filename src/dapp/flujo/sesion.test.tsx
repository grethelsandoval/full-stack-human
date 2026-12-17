import { cleanup, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ALL_SESSIONS,
  ANA,
  MARKED,
  MODULE,
  SESSION_ENDED,
  SESSION_STARTED,
  WALLET,
  booking,
  button,
  holdOpen,
  mock,
  noButton,
  openApp,
  replaceSession,
  seedAccount,
  seedReleased,
  session,
  ticket,
} from "./preparar";
import { loadBookings, meetIsOpen, saveBooking } from "../bookings";
import { SESSIONS_PER_MODULE } from "../config";
import {
  bookingFromEscrow,
  bookingsToRestore,
  statusFromEscrow,
} from "../recovery";
import { ConfirmSession } from "../screens/Session";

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

describe("recuperación desde blockchain", () => {
  const escrow = {
    contractId: "CRECOVERED000001",
    engagementId: "regulacion-de-la-confianza-s2-MG3K9ZQ1",
    description:
      "Sesión 2 (45 min, 1 a 1) … Agendada para Martes 13 oct 2026 2026-10-13T23:00:00.000Z. El pago se libera…",
    amount: 3,
    balance: 3,
    flags: {},
  };

  it("CP-H-11: rebuilds a booking from the escrow engagement id and description", () => {
    const restored = bookingFromEscrow(escrow, WALLET, "America/La_Paz");
    expect(restored).toMatchObject({
      moduleId: "regulacion-de-la-confianza",
      sessionNumber: 2,
      sessionAt: "2026-10-13T23:00:00.000Z",
      status: "funded",
      amount: 3,
    });
    expect(
      bookingFromEscrow(
        { ...escrow, engagementId: "FSH-MOD-01-ABC" },
        WALLET,
        "UTC",
      ),
    ).toBeNull();
  });

  it("CP-H-11: maps escrow flags to the booking status", () => {
    expect(statusFromEscrow({ ...escrow, balance: 0 })).toBe("created");
    expect(statusFromEscrow({ ...escrow, flags: { approved: true } })).toBe(
      "approved",
    );
    expect(statusFromEscrow({ ...escrow, flags: { released: true } })).toBe(
      "released",
    );
    expect(statusFromEscrow({ ...escrow, flags: { disputed: true } })).toBe(
      "disputed",
    );
  });

  it("CP-H-11: restores missing bookings and only moves local ones forward", () => {
    const chain = bookingFromEscrow(escrow, WALLET, "UTC")!;
    expect(bookingsToRestore([], [chain])).toEqual([chain]);
    const local = booking({ contractId: chain.contractId, status: "released" });
    expect(bookingsToRestore([local], [chain])).toEqual([]);
    const behind = booking({ contractId: chain.contractId, status: "created" });
    expect(bookingsToRestore([behind], [chain])).toEqual([
      { ...behind, status: "funded" },
    ]);
  });
});

describe("pantallas", () => {
  it("CP-H-07: closes the module on the last session confirmation", () => {
    render(
      <ConfirmSession
        booking={{
          ...booking({ sessionNumber: SESSIONS_PER_MODULE }),
          // La psicóloga ya la marcó (CP-H-06); el campo aún no existe en la app.
          ...{ psychologistMarkedAt: "2026-10-06T23:02:00.000Z" },
        }}
        module={MODULE}
        state={{ step: "idle", error: null }}
        onClose={vi.fn()}
        onConfirm={vi.fn()}
        onDispute={vi.fn()}
      />,
    );
    expect(
      screen.getByRole("button", { name: /Confirmar y completar el módulo/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Tuve un problema con la sesión"),
    ).toBeInTheDocument();
  });
});
