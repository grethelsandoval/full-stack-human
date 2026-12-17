import { cleanup, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ANA,
  MARKED,
  MODULE,
  SESSION_ENDED,
  button,
  mock,
  noButton,
  openApp,
  replaceSession,
  seedAccount,
  seedReleased,
  session,
} from "./preparar";
import { saveBooking } from "../bookings";
import { cargarCasos } from "../datos/casos";

describe("8 · Reportar un problema", () => {
  beforeEach(() => {
    seedAccount();
    vi.setSystemTime(SESSION_ENDED);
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

  it("CP-I-01: el reporte con motivo congela el pago y abre el caso", async () => {
    seedReleased(1);
    saveBooking(session(2, "funded", MARKED));
    const user = openApp("#/problema/CSESION2");
    await user.click(screen.getByRole("radio", { name: "Falla técnica" }));
    await user.click(button("Enviar reporte"));
    expect(
      await screen.findByRole("heading", { name: "Recibimos tu reporte." }),
    ).toBeInTheDocument();
    expect(mock.escrow.dispute).toHaveBeenCalledOnce();
    expect(mock.escrow.release).not.toHaveBeenCalled();
    expect(cargarCasos(ANA)).toEqual([
      expect.objectContaining({ reservaId: "CSESION2", estado: "recibido" }),
    ]);
    cleanup();
    openApp(`#/agendar/${MODULE.id}`);
    expect(screen.queryByRole("grid")).toBeNull();
    expect(screen.getByText(/Tu sesión 2 está en disputa/)).toBeInTheDocument();
  });

  it.fails(
    "CP-I-02: si la psicóloga no la inició, reprograma sin pagar de nuevo",
    async () => {
      saveBooking(session(1));
      await replaceSession();
    },
  );
});
