import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ALL_SESSIONS,
  ANA,
  MODULE,
  WALLET,
  booking,
  button,
  holdOpen,
  mock,
  noButton,
  openApp,
  scheduleAndReachPayment,
  seedAccount,
  seedReleased,
  session,
  wallet,
} from "./preparar";
import {
  advanceBooking,
  loadBookings,
  markDisputed,
  saveBooking,
} from "../bookings";
import { FSH_PLATFORM_ADDRESS, FSH_TRAINER_ADDRESS, USDC } from "../config";
import { buildEscrowPayload, createEngagementId } from "../escrow";
import Payment from "../screens/Payment";
import { Ticket } from "../screens/Session";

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

describe("sesiones y escrow", () => {
  it("builds one single-release escrow per session at the session price", () => {
    const payload = buildEscrowPayload(MODULE, 2, WALLET, "mar 6 oct", "e-2");
    expect(payload.amount).toBe(3);
    expect(payload.title).toBe("Regulación de la autoconfianza · Sesión 2");
    expect(payload.roles).toMatchObject({
      approver: WALLET,
      releaseSigner: WALLET,
      serviceProvider: FSH_TRAINER_ADDRESS,
      disputeResolver: FSH_PLATFORM_ADDRESS,
    });
    expect(payload.trustline).toEqual({ address: USDC.issuer, symbol: "USDC" });
    expect(createEngagementId("m", 3, 0)).toBe("m-s3-0");
  });

  it("walks the escrow lifecycle and records each transaction", () => {
    let b = booking({ status: "created" });
    b = advanceBooking(b, "h-fund");
    b = advanceBooking(b, "h-approve");
    b = advanceBooking(b, "h-release");
    expect(b.status).toBe("released");
    expect(b.txHashes).toEqual({
      fund: "h-fund",
      approve: "h-approve",
      release: "h-release",
    });
    expect(advanceBooking(b, "again")).toBe(b);
    expect(markDisputed(booking(), "h-d")).toMatchObject({
      status: "disputed",
      txHashes: { dispute: "h-d" },
    });
  });
});

describe("pantallas", () => {
  it("CP-G-05: asks to top up when the balance does not cover the session", async () => {
    const user = userEvent.setup();
    const onTopUp = vi.fn();
    render(
      <Payment
        module={MODULE}
        sessionNumber={1}
        sessionAt={new Date("2026-10-06T23:00:00.000Z")}
        timezone="America/La_Paz"
        wallet={wallet("0")}
        pay={{ step: "idle", error: null }}
        escrowConfigured
        onBack={vi.fn()}
        onPay={vi.fn()}
        onTopUp={onTopUp}
      />,
    );
    expect(screen.getByText(/Te faltan/)).toHaveTextContent("3.00 USDC");
    await user.click(screen.getByRole("button", { name: "Recarga tu saldo" }));
    expect(onTopUp).toHaveBeenCalled();
  });

  it("CP-G-03: shows the escrow as held on the ticket", () => {
    render(
      <Ticket
        booking={booking()}
        module={MODULE}
        busy={false}
        error={null}
        fresh
        onBack={vi.fn()}
        onFund={vi.fn()}
        onReschedule={vi.fn()}
        onConfirm={vi.fn()}
        now={new Date("2026-10-01T00:00:00.000Z")}
      />,
    );
    expect(screen.getByText("Sesión agendada y pagada")).toBeInTheDocument();
    expect(
      screen.getByText("3.00 USDC retenidos en escrow"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Reprogramar/ }),
    ).toBeInTheDocument();
  });
});
