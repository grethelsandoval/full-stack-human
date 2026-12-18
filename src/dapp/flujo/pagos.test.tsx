import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ALL_SESSIONS,
  ANA,
  BRUNO,
  MODULE,
  WALLET,
  booking,
  button,
  chooseSlot,
  mock,
  noButton,
  openApp,
  scheduleAndReachPayment,
  seedAccount,
  seedReleased,
  session,
  type User,
} from "./preparar";
import {
  advanceBooking,
  loadBookings,
  markDisputed,
  saveBooking,
} from "../bookings";
import { FSH_PLATFORM_ADDRESS, FSH_TRAINER_ADDRESS, USDC } from "../config";
import {
  cobrarLocal,
  cobrosLocales,
  guardarPreciosLocales,
  pausarPagoLocal,
  programarPagoLocal,
  reiniciarPagosLocales,
} from "../datos/pagos";
import { buildEscrowPayload, createEngagementId } from "../escrow";
import { saveBalance } from "../profile";
import { Ticket } from "../screens/Session";

const PRECIO = { centavos: 300, moneda: "BOB" as const };

function retenciones(wallet: string) {
  const crudo = window.localStorage.getItem("fsh-hub:retenciones:v1");
  const todas = crudo
    ? (JSON.parse(crudo) as { wallet: string; sessionAt: string }[])
    : [];
  return todas.filter((r) => r.wallet === wallet);
}

async function confirmarPago(user: User) {
  await user.click(button("Continuar"));
  await user.click(button("Elegir cómo pagar"));
  await user.click(button(/^Pagar /));
}

describe("5 · Pagar la sesión", () => {
  beforeEach(() => {
    seedAccount();
    reiniciarPagosLocales();
    guardarPreciosLocales([PRECIO]);
  });

  it.each(ALL_SESSIONS)(
    "CP-G-03: paga la sesión %i y el dinero queda retenido",
    async (number) => {
      seedReleased(number - 1);
      const user = openApp(`#/agendar/${MODULE.id}`);
      await scheduleAndReachPayment(user);
      await confirmarPago(user);
      expect(
        await screen.findByText("Tu pago quedó retenido"),
      ).toBeInTheDocument();
      expect(screen.getByRole("main")).toHaveTextContent("3 Bs");
      expect(screen.getByRole("main")).not.toHaveTextContent(/USDC|escrow/i);
      expect(mock.escrow.release).not.toHaveBeenCalled();
      expect(mock.escrow.deploy).not.toHaveBeenCalled();
      expect(mock.escrow.fund).not.toHaveBeenCalled();
      const pagada = loadBookings(ANA).find((b) => b.sessionNumber === number);
      expect(pagada).toMatchObject({
        status: "funded",
        amount: 3,
        moneda: "BOB",
      });
      expect(cobrosLocales().filter((c) => c.estado === "hecha")).toHaveLength(
        1,
      );
    },
  );

  it("CP-G-06: antes de pagar muestra el resumen completo", async () => {
    const user = openApp(`#/agendar/${MODULE.id}`);
    await scheduleAndReachPayment(user);
    const resumen = screen.getByRole("region", { name: "Resumen" });
    for (const text of [
      "Regulación de la autoconfianza",
      "1 de ~5",
      "Vie 2 oct · 19:00",
      "Shirley Ali",
      "3 Bs",
    ])
      expect(resumen).toHaveTextContent(text);
    expect(resumen).not.toHaveTextContent(/USDC|escrow|dólar/i);
  });

  it("muestra cuántos minutos quedan de los 15 de la reserva", async () => {
    const user = openApp(`#/agendar/${MODULE.id}`);
    await scheduleAndReachPayment(user);
    expect(screen.getByRole("status", { name: "Tiempo de reserva" })).toHaveTextContent(
      "15 minutos",
    );
  });

  it("al pagar suelta el horario que estaba guardado", async () => {
    const user = openApp(`#/agendar/${MODULE.id}`);
    await scheduleAndReachPayment(user);
    expect(retenciones(ANA)).toHaveLength(1);
    await confirmarPago(user);
    expect(
      await screen.findByText("Tu pago quedó retenido"),
    ).toBeInTheDocument();
    expect(retenciones(ANA)).toHaveLength(0);
  });

  it("CP-G-01: doble clic en «Pagar» cobra una sola vez y con la misma clave", async () => {
    const terminar = pausarPagoLocal();
    const user = openApp(`#/agendar/${MODULE.id}`);
    await scheduleAndReachPayment(user);
    await user.click(button("Continuar"));
    await user.click(button("Elegir cómo pagar"));
    const clic = user.dblClick(button(/^Pagar/));
    await waitFor(() => expect(button(/^Pagar/)).toBeDisabled());
    terminar();
    await clic;
    expect(
      await screen.findByText("Tu pago quedó retenido"),
    ).toBeInTheDocument();
    const hechos = cobrosLocales().filter((c) => c.estado === "hecha");
    expect(hechos).toHaveLength(1);
    expect(loadBookings(ANA)).toHaveLength(1);
  });

  it("CP-G-01: dos cobros a la vez con la misma clave mueven el dinero una sola vez", async () => {
    const terminar = pausarPagoLocal();
    const clave = "pago-unico";
    const uno = cobrarLocal({ clave, centavos: 300, moneda: "BOB" });
    const dos = cobrarLocal({ clave, centavos: 300, moneda: "BOB" });
    terminar();
    await Promise.all([uno, dos]);
    expect(cobrosLocales().map((c) => c.clave)).toEqual([clave]);
  });

  it("CP-G-01: recargar después de pagar no ofrece pagar otra vez", () => {
    saveBooking(session(1));
    openApp(`#/pagar/${MODULE.id}`);
    noButton(/^Pagar/);
    expect(button("Ver mi sesión 1")).toBeInTheDocument();
  });

  it("CP-G-01: recargar un pago a medias sigue con la misma clave", async () => {
    programarPagoLocal("corte_despues");
    const user = openApp(`#/agendar/${MODULE.id}`);
    await scheduleAndReachPayment(user);
    await confirmarPago(user);
    expect(
      await screen.findByRole("heading", { name: "Tu pago quedó a la mitad" }),
    ).toBeInTheDocument();
    const clave = cobrosLocales()[0]?.clave;
    cleanup();
    const otra = openApp(`#/pagar/${MODULE.id}`);
    await otra.click(button("Continuar mi pago"));
    expect(
      await screen.findByText("Tu pago quedó retenido"),
    ).toBeInTheDocument();
    expect(cobrosLocales().map((c) => c.clave)).toEqual([clave]);
    expect(loadBookings(ANA)).toHaveLength(1);
    expect(loadBookings(ANA)[0].status).toBe("funded");
  });

  it("CP-G-02: si el pago se rechaza, explica y no reserva la sesión", async () => {
    programarPagoLocal("rechazada");
    const user = openApp(`#/agendar/${MODULE.id}`);
    await scheduleAndReachPayment(user);
    await confirmarPago(user);
    expect(
      await screen.findByRole("heading", { name: "No pudimos procesar tu pago" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("main")).toHaveTextContent(
      "Puedes intentarlo de nuevo o usar otro medio",
    );
    expect(screen.getByRole("main")).toHaveTextContent("No se te cobró nada");
    expect(screen.getByRole("main")).toHaveTextContent(
      "la sesión no se reservó",
    );
    expect(loadBookings(ANA)).toHaveLength(0);
    expect(button("Reintentar")).toBeEnabled();
    expect(cobrosLocales().filter((c) => c.estado === "hecha")).toHaveLength(0);
  });

  it("CP-G-04: un pago a medias se retoma sin crear otra reserva", async () => {
    programarPagoLocal("corte_despues");
    const user = openApp(`#/agendar/${MODULE.id}`);
    await scheduleAndReachPayment(user);
    await confirmarPago(user);
    expect(
      await screen.findByRole("heading", { name: "Tu pago quedó a la mitad" }),
    ).toBeInTheDocument();
    expect(loadBookings(ANA)).toHaveLength(1);
    expect(loadBookings(ANA)[0].status).toBe("created");
    const id = loadBookings(ANA)[0].id;
    await user.click(button("Continuar mi pago"));
    expect(
      await screen.findByText("Tu pago quedó retenido"),
    ).toBeInTheDocument();
    expect(loadBookings(ANA)).toHaveLength(1);
    expect(loadBookings(ANA)[0].id).toBe(id);
    expect(loadBookings(ANA)[0].status).toBe("funded");
    expect(cobrosLocales().filter((c) => c.estado === "hecha")).toHaveLength(1);
  });

  it("CP-G-05: con saldo menor al precio muestra la diferencia y puede recargar", async () => {
    saveBalance(ANA, { centavos: 100, moneda: "BOB" });
    const user = openApp(`#/agendar/${MODULE.id}`);
    await scheduleAndReachPayment(user);
    const aviso = screen.getByRole("status", { name: "Saldo insuficiente" });
    expect(aviso).toHaveTextContent("Tienes");
    expect(aviso).toHaveTextContent("1 Bs");
    expect(aviso).toHaveTextContent("Te faltan");
    expect(aviso).toHaveTextContent("2 Bs");
    await user.click(button("Recargar"));
    expect(
      screen.getByRole("heading", { name: "Recarga la diferencia" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(loadBookings(ANA)).toHaveLength(0);
  });

  it("CP-G-10: una sesión ya pagada conserva su precio y su moneda", async () => {
    saveBooking(session(1, "funded", { amount: 2, moneda: "BOB" }));
    const user = openApp("#/sesion/CSESION1");
    expect(document.body).toHaveTextContent("2 Bs");
    expect(document.body).not.toHaveTextContent("3 Bs");
    expect(document.body).not.toHaveTextContent(/USDC|escrow/i);
    await user.click(button("Reprogramar"));
    await chooseSlot(user, "20:00");
    await user.click(button("Confirmar nuevo horario"));
    const [reserva] = loadBookings(ANA);
    expect(reserva).toMatchObject({ amount: 2, moneda: "BOB", status: "funded" });
    expect(cobrosLocales()).toHaveLength(0);
    expect(mock.escrow.fund).not.toHaveBeenCalled();
  });

  it("P3: si el horario se pierde, el pago queda protegido y elige otro", async () => {
    const user = openApp(`#/agendar/${MODULE.id}`);
    await scheduleAndReachPayment(user);
    const [guardado] = retenciones(ANA);
    saveBooking(
      session(1, "funded", {
        id: "CBRUNO",
        contractId: "CBRUNO",
        wallet: BRUNO,
        sessionAt: guardado.sessionAt,
      }),
    );
    vi.setSystemTime(new Date(Date.now() + 15 * 60_000 + 1000));
    await confirmarPago(user);
    expect(
      await screen.findByRole("heading", { name: "Este horario ya no está" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("main")).toHaveTextContent(
      "Tu pago quedó protegido",
    );
    expect(cobrosLocales().filter((c) => c.estado === "hecha")).toHaveLength(1);
    expect(loadBookings(ANA)).toHaveLength(0);
    await user.click(button("Elegir otro horario"));
    await chooseSlot(user, "20:00");
    await user.click(button("Continuar al pago"));
    noButton(/^Pagar/);
    await user.click(button("Confirmar este horario"));
    expect(
      await screen.findByText("Tu pago quedó retenido"),
    ).toBeInTheDocument();
    expect(cobrosLocales().filter((c) => c.estado === "hecha")).toHaveLength(1);
    expect(loadBookings(ANA)).toHaveLength(1);
    expect(loadBookings(ANA)[0]).toMatchObject({
      status: "funded",
      moneda: "BOB",
      amount: 3,
    });
    expect(loadBookings(ANA)[0].sessionAt).not.toBe(guardado.sessionAt);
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
