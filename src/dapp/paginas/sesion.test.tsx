import { cleanup, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ANA,
  MARKED,
  SESSION_ENDED,
  button,
  mock,
  noButton,
  openApp,
  seedAccount,
  seedReleased,
  session,
  ticket,
} from "../flujo/preparar";
import {
  canConfirm,
  loadBookings,
  moduleProgress,
  rescheduleBooking,
  saveBooking,
} from "../bookings";

/** La sesión 1 es el martes 6 de octubre, 19:00 en La Paz (23:00 UTC). */
const at = (iso: string) => vi.setSystemTime(new Date(iso));
const estado = () =>
  screen.getByRole("status", { name: "Estado de la sesión" });

describe("Ticket de la sesión", () => {
  beforeEach(seedAccount);

  it("programada: no deja entrar ni confirmar", () => {
    at("2026-10-05T12:00:00.000Z");
    saveBooking(session(1));
    openApp("#/sesion/CSESION1");
    expect(estado()).toHaveTextContent("Sesión programada");
    expect(button(/Entrar a Meet · se activa 10 min antes/)).toBeDisabled();
    noButton(/^Confirmar/);
    expect(button("Reprogramar")).toBeInTheDocument();
  });

  it("la primera sesión avisa de las dos pruebas", () => {
    at("2026-10-05T12:00:00.000Z");
    saveBooking(session(1));
    openApp("#/sesion/CSESION1");
    expect(ticket().parentElement).toHaveTextContent(
      /En tu primera sesión respondes dos pruebas/,
    );
  });

  it("esperando a la profesional: dice hasta qué hora tiene para iniciarla", () => {
    at("2026-10-06T23:03:00.000Z");
    saveBooking(session(1));
    openApp("#/sesion/CSESION1");
    expect(estado()).toHaveTextContent("Esperando a tu profesional");
    expect(document.body).toHaveTextContent(/Tiene hasta las 19:05/);
    expect(screen.getByRole("link", { name: /Entrar a Meet/ })).toBeVisible();
    noButton(/^Confirmar/);
  });

  it("CP-H-01: con la marca de la profesional, el builder confirma y el pago se libera", async () => {
    at(SESSION_ENDED.toISOString());
    saveBooking(session(1, "funded", MARKED));
    const user = openApp("#/sesion/CSESION1");
    expect(estado()).toHaveTextContent("Sesión iniciada");
    expect(document.body).toHaveTextContent(
      "Tu profesional inició esta sesión a las 19:02.",
    );
    await user.click(button("Confirmar que recibí la sesión"));
    await user.click(button("Confirmar que recibí la sesión"));
    expect(await screen.findByText("Sesión 1 confirmada.")).toBeInTheDocument();
    expect(mock.escrow.release).toHaveBeenCalledOnce();
    expect(loadBookings(ANA)[0].status).toBe("released");
  });

  it("CP-H-01: sin la marca de la profesional no se libera nada, aunque se llame a confirmar", async () => {
    at(SESSION_ENDED.toISOString());
    saveBooking(session(1));
    const user = openApp("#/sesion/CSESION1/confirmar");
    noButton(/^Confirmar/);
    expect(button("Tuve un problema con la sesión")).toBeInTheDocument();
    await user.click(button("Tuve un problema con la sesión"));
    expect(mock.escrow.approve).not.toHaveBeenCalled();
    expect(mock.escrow.release).not.toHaveBeenCalled();
  });

  it("al día siguiente recuerda confirmar antes de que se libere solo", () => {
    at("2026-10-07T15:00:00.000Z");
    saveBooking(session(1, "funded", MARKED));
    openApp("#/sesion/CSESION1");
    expect(document.body).toHaveTextContent(/Recordatorio: confirma tu sesión/);
    expect(document.body).toHaveTextContent(/Jue 8 oct · 19:02/);
  });

  it("CP-H-13: si la profesional no la inició en 5 minutos, queda no realizada y se reprograma sin límite", () => {
    at("2026-10-06T23:05:00.000Z");
    saveBooking(session(1));
    openApp("#/sesion/CSESION1");
    expect(estado()).toHaveTextContent("Esperando a tu profesional");
    expect(screen.queryByText("Sesión no realizada")).toBeNull();
    cleanup();

    at("2026-10-20T23:05:00.000Z"); // dos semanas después
    openApp("#/sesion/CSESION1");
    expect(estado()).toHaveTextContent("Sesión no realizada");
    expect(document.body).toHaveTextContent(
      "Tu profesional no inició la sesión",
    );
    expect(document.body).toHaveTextContent(/No cuenta como falta tuya/);
    noButton(/^Confirmar/);
    expect(screen.queryByRole("link", { name: /Entrar a Meet/ })).toBeNull();
    expect(button("Reprogramar")).toBeInTheDocument();
  });

  describe("Faltas del builder", () => {
    const ABSENT = {
      ...MARKED,
      studentAbsentAt: "2026-10-06T23:20:00.000Z",
      absences: 1,
    };

    it("CP-H-14: la primera falta se repone hasta 48 h después de registrarla", () => {
      at("2026-10-08T23:20:00.000Z"); // 48 h exactas
      saveBooking(session(1, "funded", ABSENT));
      openApp("#/sesion/CSESION1");
      expect(estado()).toHaveTextContent("Sesión no realizada");
      expect(document.body).toHaveTextContent(
        "Tu profesional registró que no te presentaste",
      );
      expect(document.body).toHaveTextContent(/Jue 8 oct · 19:20/);
      expect(button("Reprogramar")).toBeInTheDocument();
      noButton(/^Confirmar/);
    });

    it("una sesión repuesta no se confirma con la marca del horario anterior", () => {
      at("2026-10-07T15:00:00.000Z");
      const repuesta = rescheduleBooking(
        session(1, "funded", ABSENT),
        new Date("2026-10-13T23:00:00.000Z"),
      );
      expect(canConfirm(repuesta)).toBe(false);
      saveBooking(repuesta);
      openApp("#/sesion/CSESION1");
      expect(estado()).toHaveTextContent("Sesión programada");
      noButton(/^Confirmar/);
      expect(document.body).not.toHaveTextContent(/se libera solo/);
      cleanup();
      openApp("#/sesion/CSESION1/confirmar");
      noButton(/^Confirmar/);
      expect(mock.escrow.release).not.toHaveBeenCalled();
    });

    it("CP-H-14: después de 48 h ya no se repone y falta liberar el pago", () => {
      at("2026-10-08T23:20:01.000Z");
      saveBooking(session(1, "funded", ABSENT));
      openApp("#/sesion/CSESION1");
      expect(document.body).toHaveTextContent("Perdiste esta sesión");
      expect(document.body).toHaveTextContent(/se liberará a tu profesional/);
      noButton("Reprogramar");
    });

    it("CP-H-15: una sesión perdida y liberada no cuenta y ofrece agendar otra", async () => {
      at("2026-10-09T12:00:00.000Z");
      seedReleased(2);
      saveBooking(
        session(3, "released", {
          ...ABSENT,
          sessionAt: "2026-10-06T23:00:00.000Z",
        }),
      );
      expect(
        moduleProgress(loadBookings(ANA), session(1).moduleId),
      ).toMatchObject({
        released: 2,
        nextSessionNumber: 3,
      });
      const user = openApp("#/sesion/CSESION3");
      expect(document.body).toHaveTextContent("Perdiste esta sesión");
      expect(document.body).toHaveTextContent(/No cuenta para tu certificado/);
      expect(screen.queryByText("Liberado")).toBeNull();
      noButton("Reprogramar");
      await user.click(button("Agenda una nueva sesión"));
      expect(screen.getByText("Agenda tu sesión 3")).toBeInTheDocument();
    });

    it("CP-H-15: una sesión perdida no muestra la pantalla de confirmada", () => {
      at("2026-10-09T12:00:00.000Z");
      saveBooking(session(1, "released", ABSENT));
      openApp("#/sesion/CSESION1/liberada");
      expect(screen.queryByText("Sesión 1 confirmada.")).toBeNull();
      expect(document.body).toHaveTextContent("Perdiste esta sesión");
    });
  });

  it("sin respuesta en 48 h: el pago se liberó y la sesión cuenta", () => {
    at("2026-10-09T12:00:00.000Z");
    saveBooking(
      session(1, "released", {
        ...MARKED,
        autoReleasedAt: "2026-10-08T23:02:00.000Z",
      }),
    );
    openApp("#/sesion/CSESION1");
    expect(estado()).toHaveTextContent("Sin confirmar");
    expect(document.body).toHaveTextContent(
      "Pasaron 48 horas y no respondiste",
    );
    expect(document.body).toHaveTextContent(/sí cuenta para tu certificado/);
  });

  it("confirmada: lo dice con texto", () => {
    at("2026-10-09T12:00:00.000Z");
    saveBooking(session(1, "released", MARKED));
    openApp("#/sesion/CSESION1");
    expect(estado()).toHaveTextContent("Sesión confirmada");
  });

  it("si falló la liberación, el ticket ofrece reintentar solo ese paso", async () => {
    at(SESSION_ENDED.toISOString());
    saveBooking(session(1, "approved", MARKED));
    const user = openApp("#/sesion/CSESION1");
    expect(document.body).toHaveTextContent("Falta un paso: liberar el pago");
    await user.click(button("Reintentar"));
    await user.click(button("Liberar el pago"));
    expect(await screen.findByText("Sesión 1 confirmada.")).toBeInTheDocument();
    expect(mock.escrow.approve).not.toHaveBeenCalled();
    expect(mock.escrow.release).toHaveBeenCalledOnce();
  });

  it("una sesión ya confirmada sin la marca guardada (otro dispositivo) solo reintenta liberar", async () => {
    at(SESSION_ENDED.toISOString());
    saveBooking(session(1, "approved"));
    const user = openApp("#/sesion/CSESION1");
    await user.click(button("Reintentar"));
    await user.click(button("Liberar el pago"));
    expect(await screen.findByText("Sesión 1 confirmada.")).toBeInTheDocument();
    expect(mock.escrow.approve).not.toHaveBeenCalled();
    expect(mock.escrow.release).toHaveBeenCalledOnce();
  });

  it("sin pagar: no deja entrar ni confirmar", () => {
    at("2026-10-06T23:00:00.000Z");
    saveBooking(session(1, "created"));
    openApp("#/sesion/CSESION1");
    expect(estado()).toHaveTextContent("Sesión sin pagar");
    expect(screen.queryByRole("link", { name: /Entrar a Meet/ })).toBeNull();
    noButton(/^Confirmar/);
  });

  it("modo de prueba: «Simular inicio» solo aparece con la sala abierta", () => {
    at("2026-10-06T22:49:00.000Z"); // 11 min antes
    saveBooking(session(1));
    openApp("#/sesion/CSESION1");
    expect(estado()).toHaveTextContent("Sesión programada");
    noButton("Simular inicio (modo de prueba)");
  });

  it("modo de prueba: «Simular inicio» marca la sesión como iniciada", async () => {
    at("2026-10-06T23:01:00.000Z");
    saveBooking(session(1));
    const user = openApp("#/sesion/CSESION1");
    await user.click(button("Simular inicio (modo de prueba)"));
    expect(estado()).toHaveTextContent("Sesión iniciada");
    expect(
      (loadBookings(ANA)[0] as { psychologistMarkedAt?: string })
        .psychologistMarkedAt,
    ).toBe("2026-10-06T23:01:00.000Z");
    expect(button("Confirmar que recibí la sesión")).toBeInTheDocument();
    noButton("Simular inicio (modo de prueba)");
  });
});
