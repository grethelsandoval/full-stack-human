import { cleanup, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { loadBookings, saveBooking } from "../bookings";
import { guardarCasillasLocales } from "../datos/agenda";
import { QUESTIONS, buildResult, saveCheck } from "../humanStackCheck";
import { saveName } from "../profile";
import {
  ANA,
  BRUNO,
  MARKED,
  MODULE,
  button,
  chooseSlot,
  mock,
  openApp,
  seedAccount,
  seedReleased,
  session,
} from "../flujo/preparar";

const dia = (nombre: RegExp) => screen.getByRole("gridcell", { name: nombre });
/** El horario no se puede elegir: no aparece o está desactivado. */
const noDisponible = (nombre: string) => {
  const boton = within(
    screen.getByRole("group", { name: "Horarios" }),
  ).queryByRole("button", { name: nombre });
  if (boton) expect(boton).toBeDisabled();
};
const horario = (nombre: string) =>
  within(screen.getByRole("group", { name: "Horarios" })).getByRole("button", {
    name: nombre,
  });

describe("Agendar", () => {
  beforeEach(seedAccount);

  it("CP-F-10: solo se eligen las casillas abiertas, en la hora de quien mira", async () => {
    // Casillas de la profesional: lunes 5, 10:00, y miércoles 7, 17:00, en La Paz.
    guardarCasillasLocales(MODULE.psychologist.name, [
      new Date("2026-10-05T14:00:00.000Z"),
      new Date("2026-10-07T21:00:00.000Z"),
    ]);
    const user = openApp(`#/agendar/${MODULE.id}`);
    expect(
      screen.getByText("Semana del 5 al 9 de octubre"),
    ).toBeInTheDocument();
    expect(dia(/lunes, 5 de octubre/)).toBeEnabled();
    expect(dia(/martes, 6 de octubre/)).toBeDisabled();
    expect(dia(/miércoles, 7 de octubre/)).toBeEnabled();
    expect(dia(/viernes, 9 de octubre/)).toBeDisabled();
    expect(screen.queryByRole("gridcell", { name: /sábado/ })).toBeNull();

    await user.click(dia(/lunes, 5 de octubre/));
    // Las pruebas corren en UTC: la casilla de las 10:00 de La Paz es las 14:00.
    expect(horario("14:00")).toBeEnabled();
    expect(horario("21:00")).toBeDisabled();
    await user.click(button("Ver hora de mi profesional"));
    expect(horario("14:00, 10:00 en La Paz")).toBeEnabled();

    await user.click(horario("14:00, 10:00 en La Paz"));
    expect(screen.getByText(/termina a las 14:45/)).toBeInTheDocument();
    await user.click(button("Continuar al pago"));
    expect(screen.getByText("Paga tu sesión 1")).toBeInTheDocument();
  });

  it("CP-F-04 · CP-F-10: al este de La Paz, el viernes por la tarde de la profesional cae en sábado y se puede elegir", async () => {
    const original = Intl.DateTimeFormat.prototype.resolvedOptions;
    const zona = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions");
    onTestFinished(() => zona.mockRestore());
    zona.mockImplementation(function (this: Intl.DateTimeFormat) {
      return { ...original.call(this), timeZone: "Europe/Madrid" };
    });
    // Viernes 9, 18:00 en La Paz: sábado 10, 00:00 en Madrid.
    guardarCasillasLocales(MODULE.psychologist.name, [
      new Date("2026-10-09T22:00:00.000Z"),
    ]);
    const user = openApp(`#/agendar/${MODULE.id}`);
    expect(
      screen.getByText("Semana del 5 al 10 de octubre"),
    ).toBeInTheDocument();
    expect(dia(/viernes, 9 de octubre/)).toBeDisabled();
    await user.click(dia(/sábado, 10 de octubre/));
    await user.click(horario("00:00"));
    await user.click(button("Continuar al pago"));
    expect(screen.getByText("Paga tu sesión 1")).toBeInTheDocument();
  });

  it("CP-F-10: sin casillas abiertas lo dice y no deja continuar", () => {
    guardarCasillasLocales(MODULE.psychologist.name, []);
    openApp(`#/agendar/${MODULE.id}`);
    expect(
      screen.getByText(/no tiene horarios abiertos por ahora/),
    ).toBeInTheDocument();
    expect(button("Continuar al pago")).toBeDisabled();
  });

  it("CP-F-10: una hora que ya tomó otro builder no se ofrece", async () => {
    saveBooking(
      session(1, "funded", {
        id: "CBRUNO",
        contractId: "CBRUNO",
        wallet: BRUNO,
        sessionAt: "2026-10-02T19:00:00.000Z",
      }),
    );
    const user = openApp(`#/agendar/${MODULE.id}`);
    await user.click(dia(/viernes, 2 de octubre/));
    noDisponible("19:00");
    expect(horario("18:00")).toBeEnabled();
  });

  it("CP-F-01: si otro builder lo reserva antes, avisa y ofrece 3 cercanos", async () => {
    const user = openApp(`#/agendar/${MODULE.id}`);
    await chooseSlot(user, "19:00");
    // Mientras Ana elige, Bruno paga ese mismo horario.
    saveBooking(
      session(1, "funded", {
        id: "CBRUNO",
        contractId: "CBRUNO",
        wallet: BRUNO,
        sessionAt: "2026-10-02T19:00:00.000Z",
      }),
    );
    await user.click(button("Continuar al pago"));
    expect(screen.queryByText("Paga tu sesión 1")).toBeNull();
    expect(
      screen.getByText(/Otra persona acaba de reservar el/),
    ).toHaveTextContent("Vie 2 oct · 19:00");
    expect(button("Continuar al pago")).toBeDisabled();
    const cercanos = [
      "Vie 2 oct · 18:00",
      "Vie 2 oct · 20:00",
      "Vie 2 oct · 16:00",
    ];
    for (const nombre of cercanos) expect(button(nombre)).toBeInTheDocument();

    await user.click(button("Vie 2 oct · 20:00"));
    await user.click(button("Continuar al pago"));
    expect(screen.getByText("Paga tu sesión 1")).toBeInTheDocument();
    expect(loadBookings(BRUNO)[0].sessionAt).toBe("2026-10-02T19:00:00.000Z");
  });

  it("CP-F-01: el horario que otro builder está pagando queda guardado 15 minutos", async () => {
    const user = openApp(`#/agendar/${MODULE.id}`);
    await chooseSlot(user, "19:00");
    await user.click(button("Continuar al pago"));
    expect(screen.getByText("Paga tu sesión 1")).toBeInTheDocument();
    cleanup();

    mock.account.address = BRUNO;
    saveName(BRUNO, "Bruno Paz");
    saveCheck(
      buildResult(
        BRUNO,
        QUESTIONS.map((q) => ({
          question_id: q.id,
          dimension: q.dimension,
          response_value: 3,
          timestamp: new Date().toISOString(),
        })),
      ),
    );
    const otro = openApp(`#/agendar/${MODULE.id}`);
    await otro.click(dia(/viernes, 2 de octubre/));
    noDisponible("19:00");
    cleanup();

    vi.setSystemTime(new Date(Date.now() + 15 * 60_000 + 1000));
    const despues = openApp(`#/agendar/${MODULE.id}`);
    await despues.click(dia(/viernes, 2 de octubre/));
    expect(horario("19:00")).toBeEnabled();
  });

  it("avisa de las dos pruebas solo en la primera sesión", () => {
    openApp(`#/agendar/${MODULE.id}`);
    expect(screen.getByText(/Es tu primera sesión/)).toBeInTheDocument();
    cleanup();
    seedReleased(1);
    openApp(`#/agendar/${MODULE.id}`);
    expect(screen.queryByText(/Es tu primera sesión/)).toBeNull();
  });

  it("CP-F-09: explica que ese día ya tiene una sesión de otro módulo", async () => {
    saveBooking(
      session(1, "funded", {
        id: "COTRA",
        contractId: "COTRA",
        moduleId: "trabajo-en-equipo",
        engagementId: "trabajo-en-equipo-s1-ABC",
        sessionAt: "2026-10-02T19:00:00.000Z",
      }),
    );
    const user = openApp(`#/agendar/${MODULE.id}`);
    await user.click(dia(/viernes, 2 de octubre/));
    expect(
      screen.getByText(/Ese día ya tienes una sesión: .*19:00/),
    ).toBeInTheDocument();
    noDisponible("19:00");
  });

  it("guarda las sesiones recuperadas: con una sesión abierta no ofrece otra", async () => {
    mock.escrow.listMine.mockResolvedValue([
      {
        contractId: "CSESION1",
        engagementId: `${MODULE.id}-s1-ABC`,
        description: "Agendada para 2026-10-06T23:00:00.000Z.",
        amount: 3,
        balance: 3,
        flags: {},
      },
    ]);
    openApp(`#/agendar/${MODULE.id}`);
    expect(await screen.findByText(/Ver mi sesión 1/)).toBeInTheDocument();
    expect(screen.queryByRole("grid")).toBeNull();
    expect(loadBookings(ANA)).toHaveLength(1);
  });
});

describe("Reprogramar", () => {
  beforeEach(seedAccount);

  it("CP-F-03: con menos de 24 h ofrece mantenerla o usar su oportunidad", async () => {
    vi.setSystemTime(new Date("2026-10-06T12:00:00.000Z"));
    saveBooking(session(1));
    const user = openApp("#/sesion/CSESION1/reprogramar");
    expect(
      screen.getByText(/cuenta como tu primera falta/),
    ).toBeInTheDocument();
    await user.click(button("Cambiarla y usar mi oportunidad"));
    expect(document.activeElement).toHaveAttribute("role", "gridcell");
    await user.click(button("Mantener mi sesión"));
    expect(screen.getByLabelText("Ticket de la sesión")).toBeInTheDocument();
    expect(loadBookings(ANA)[0]).toEqual(session(1));
  });

  it("CP-F-01: si otro builder toma el horario mientras reprograma, no lo mueve y ofrece cercanos", async () => {
    saveBooking(session(1));
    const user = openApp("#/sesion/CSESION1/reprogramar");
    await chooseSlot(user, "19:00");
    saveBooking(
      session(1, "funded", {
        id: "CBRUNO",
        contractId: "CBRUNO",
        wallet: BRUNO,
        sessionAt: "2026-10-02T19:00:00.000Z",
      }),
    );
    await user.click(button("Confirmar nuevo horario"));
    expect(
      screen.getByText(/Otra persona acaba de reservar el/),
    ).toBeInTheDocument();
    expect(loadBookings(ANA)[0]).toEqual(session(1));
  });

  it("CP-F-08: si ya usó su oportunidad, explica que aún puede asistir", async () => {
    vi.setSystemTime(new Date("2026-10-06T12:00:00.000Z"));
    saveBooking(session(1, "funded", { absences: 1 }));
    const user = openApp("#/sesion/CSESION1/reprogramar");
    expect(
      screen.getByRole("heading", {
        name: "Esta vez no puedes cambiar la fecha",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Todavía puedes asistir el/)).toHaveTextContent(
      "Martes 6 oct 2026, 23:00",
    );
    expect(screen.queryByRole("grid")).toBeNull();
    await user.click(button("Ver mi sesión"));
    expect(screen.getByLabelText("Ticket de la sesión")).toBeInTheDocument();
  });

  it("CP-H-13: si la profesional no la inició, elige otra fecha sin pagar ni sumar falta", async () => {
    vi.setSystemTime(new Date("2026-10-06T23:04:59.000Z")); // aún en el margen
    saveBooking(session(1));
    openApp("#/sesion/CSESION1/reprogramar");
    expect(screen.getByText("Tu sesión ya empezó")).toBeInTheDocument();
    cleanup();

    vi.setSystemTime(new Date("2026-10-06T23:05:01.000Z")); // 5 min y 1 s
    const user = openApp("#/sesion/CSESION1/reprogramar");
    expect(screen.getByText("Sesión no realizada.")).toBeInTheDocument();
    expect(screen.getByText(/no cuenta como falta tuya/)).toBeInTheDocument();
    await chooseSlot(user, "11:00");
    await user.click(button("Confirmar nuevo horario"));
    const [despues, ...otras] = loadBookings(ANA);
    expect(despues).toMatchObject({
      sessionAt: "2026-10-07T11:00:00.000Z",
      status: "funded",
      absences: 0,
    });
    expect(otras).toHaveLength(0);
    expect(mock.escrow.deploy).not.toHaveBeenCalled();
    expect(mock.escrow.fund).not.toHaveBeenCalled();
  });

  it("CP-H-13: una sesión que ella sí inició ya no se reprograma", () => {
    vi.setSystemTime(new Date("2026-10-06T23:10:00.000Z"));
    saveBooking(session(1, "funded", MARKED));
    openApp("#/sesion/CSESION1/reprogramar");
    expect(screen.getByText("Tu sesión ya empezó")).toBeInTheDocument();
    expect(screen.queryByRole("grid")).toBeNull();
  });

  describe("CP-H-14 · primera falta", () => {
    const AUSENTE = {
      ...MARKED,
      studentAbsentAt: "2026-10-06T23:20:00.000Z",
      absences: 1,
    };

    it("CP-H-14: dentro de 48 h elige otro horario y reemplaza la sesión perdida sin pagar", async () => {
      vi.setSystemTime(new Date("2026-10-08T23:19:00.000Z")); // 47 h 59 min
      saveBooking(session(1, "funded", AUSENTE));
      const user = openApp("#/sesion/CSESION1/reprogramar");
      expect(
        screen.getByText(/Elige otro horario antes del/),
      ).toHaveTextContent("Jue 8 oct · 23:20");
      await chooseSlot(user, "09:00");
      await user.click(button("Confirmar nuevo horario"));
      const [despues, ...otras] = loadBookings(ANA);
      expect(despues).toMatchObject({
        sessionAt: "2026-10-09T09:00:00.000Z",
        status: "funded",
        absences: 1,
      });
      expect(despues.studentAbsentAt).toBeUndefined();
      expect(despues.psychologistMarkedAt).toBeUndefined();
      expect(otras).toHaveLength(0);
      expect(mock.escrow.deploy).not.toHaveBeenCalled();
      expect(mock.escrow.fund).not.toHaveBeenCalled();
    });

    it("CP-H-14: pasadas las 48 h ya no puede reponerla", () => {
      vi.setSystemTime(new Date("2026-10-08T23:21:00.000Z")); // 48 h 1 min
      saveBooking(session(1, "funded", AUSENTE));
      openApp("#/sesion/CSESION1/reprogramar");
      expect(
        screen.getByText(/Pasaron las 48 horas desde que se registró tu falta/),
      ).toBeInTheDocument();
      expect(screen.queryByRole("grid")).toBeNull();
    });

    it("CP-H-14: si ya había usado su oportunidad, no la repone", () => {
      vi.setSystemTime(new Date("2026-10-07T12:00:00.000Z"));
      saveBooking(session(1, "funded", { ...AUSENTE, absences: 2 }));
      openApp("#/sesion/CSESION1/reprogramar");
      expect(
        screen.getByRole("heading", {
          name: "Ya no puedes reponer esta sesión",
        }),
      ).toBeInTheDocument();
      expect(screen.queryByRole("grid")).toBeNull();
    });
  });
});
