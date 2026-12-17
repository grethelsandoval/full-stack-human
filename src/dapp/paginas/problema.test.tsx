import { fireEvent, screen, within } from "@testing-library/react";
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
  session,
} from "../flujo/preparar";
import { loadBookings, saveBooking } from "../bookings";
import { type Caso, cargarCasos, guardarCaso } from "../datos/casos";
import { fechaLarga } from "../../dominio/avisos";

const zona = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const motivo = (nombre: string | RegExp) =>
  screen.getByRole("radio", { name: nombre });

/** Ana ya entró a su sesión 1, que su profesional inició. */
function sesionIniciada() {
  saveBooking(session(1, "funded", MARKED));
}

async function reportar(user: ReturnType<typeof openApp>, comentario = "") {
  await user.click(motivo("Falla técnica"));
  if (comentario)
    await user.type(
      screen.getByLabelText("Cuéntanos un poco más (opcional)"),
      comentario,
    );
  await user.click(button("Enviar reporte"));
}

const caso = (datos: Partial<Caso> = {}): Caso => ({
  id: "caso-1",
  cuenta: ANA,
  reservaId: "CSESION1",
  motivo: "falla_tecnica",
  estado: "recibido",
  creadoEn: "2026-10-06T23:55:00.000Z",
  ...datos,
});

describe("Reportar un problema", () => {
  beforeEach(() => {
    seedAccount();
    vi.setSystemTime(SESSION_ENDED);
  });

  it("sin motivo no se envía", async () => {
    sesionIniciada();
    const user = openApp("#/problema/CSESION1");
    expect(
      screen.getByRole("heading", { name: "¿Qué pasó en tu sesión?" }),
    ).toBeInTheDocument();
    await user.click(button("Enviar reporte"));
    expect(
      screen.getByText("Elige un motivo para enviar tu reporte."),
    ).toBeInTheDocument();
    expect(mock.escrow.dispute).not.toHaveBeenCalled();
    expect(cargarCasos(ANA)).toEqual([]);
  });

  it("al enviar, el pago queda congelado y se ve el estado del caso", async () => {
    sesionIniciada();
    const user = openApp("#/problema/CSESION1");
    expect(document.body).toHaveTextContent(
      "Al enviarlo, tu pago queda congelado: nadie lo recibe hasta que el equipo revise tu caso.",
    );
    await reportar(user, "Se cortó la llamada a los 10 minutos.");
    expect(
      await screen.findByRole("heading", { name: "Recibimos tu reporte." }),
    ).toBeInTheDocument();
    expect(mock.escrow.dispute).toHaveBeenCalledOnce();
    expect(loadBookings(ANA)[0].status).toBe("disputed");
    const pasos = within(
      screen.getByRole("list", { name: "Estado de tu caso" }),
    ).getAllByRole("listitem");
    expect(pasos.map((paso) => paso.textContent)).toEqual([
      expect.stringContaining("Recibido"),
      expect.stringContaining("En revisión"),
      expect.stringContaining("Resuelto"),
    ]);
    expect(pasos[0]).toHaveAttribute("aria-current", "step");
    expect(document.body).toHaveTextContent("Motivo: Falla técnica");
    expect(cargarCasos(ANA)).toEqual([
      expect.objectContaining({
        reservaId: "CSESION1",
        motivo: "falla_tecnica",
        comentario: "Se cortó la llamada a los 10 minutos.",
        estado: "recibido",
      }),
    ]);
    expect(document.body).not.toHaveTextContent(/\[|POR DEFINIR/);
  });

  it("un segundo envío no crea otro caso", async () => {
    sesionIniciada();
    let terminar = () => {};
    const espera = new Promise<void>((resolve) => {
      terminar = resolve;
    });
    mock.escrow.dispute.mockImplementation(async () => {
      await espera;
      return "h-dispute";
    });
    const user = openApp("#/problema/CSESION1");
    await user.click(motivo("Falla técnica"));
    fireEvent.click(button("Enviar reporte"));
    fireEvent.click(button("Enviar reporte"));
    terminar();
    expect(
      await screen.findByRole("heading", { name: "Recibimos tu reporte." }),
    ).toBeInTheDocument();
    expect(mock.escrow.dispute).toHaveBeenCalledOnce();
    expect(cargarCasos(ANA)).toHaveLength(1);
  });

  it("al volver se ve el caso abierto, no otro formulario", async () => {
    sesionIniciada();
    const user = openApp("#/problema/CSESION1");
    await reportar(user);
    await screen.findByRole("heading", { name: "Recibimos tu reporte." });
    window.location.hash = "#/inicio";
    window.location.hash = "#/problema/CSESION1";
    expect(
      await screen.findByRole("heading", { name: "Recibimos tu reporte." }),
    ).toBeInTheDocument();
    noButton("Enviar reporte");
    expect(cargarCasos(ANA)).toHaveLength(1);
  });

  it("una sesión con caso abierto no se puede confirmar", async () => {
    sesionIniciada();
    const user = openApp("#/problema/CSESION1");
    await reportar(user);
    await screen.findByRole("heading", { name: "Recibimos tu reporte." });
    window.location.hash = "#/sesion/CSESION1/confirmar";
    const confirmar = await screen.findByRole("button", {
      name: /Confirmar que recibí la sesión/,
    });
    await user.click(confirmar);
    expect(mock.escrow.approve).not.toHaveBeenCalled();
    expect(mock.escrow.release).not.toHaveBeenCalled();
    expect(screen.getByText(/tiene un reporte abierto/)).toBeInTheDocument();
    expect(loadBookings(ANA)[0].status).toBe("disputed");
  });

  it("si falla congelar el pago, avisa y no crea el caso", async () => {
    sesionIniciada();
    mock.escrow.dispute.mockRejectedValue(new Error("Sin conexión."));
    const user = openApp("#/problema/CSESION1");
    await reportar(user);
    expect(await screen.findByRole("alert")).toHaveTextContent("Sin conexión.");
    expect(cargarCasos(ANA)).toEqual([]);
    expect(loadBookings(ANA)[0].status).toBe("funded");
    expect(button("Enviar reporte")).toBeEnabled();
  });

  it("si la profesional no llegó, primero ofrece reprogramar sin pagar de nuevo", async () => {
    saveBooking(session(1));
    const user = openApp("#/problema/CSESION1");
    expect(
      screen.getByRole("heading", { name: "¿Tu profesional no llegó?" }),
    ).toBeInTheDocument();
    expect(document.body).toHaveTextContent(
      "Tu pago pasa a la nueva fecha y no cuenta como falta tuya.",
    );
    await user.click(button("Reprogramar sin pagar de nuevo"));
    expect(window.location.hash).toBe("#/sesion/CSESION1/reprogramar");
    expect(mock.escrow.dispute).not.toHaveBeenCalled();
  });

  it("si la profesional no llegó, también puede reportarlo", async () => {
    saveBooking(session(1));
    const user = openApp("#/problema/CSESION1");
    await user.click(button("Reportar el problema"));
    expect(motivo("Mi profesional no llegó")).toBeChecked();
    await user.click(button("Enviar reporte"));
    expect(
      await screen.findByRole("heading", { name: "Recibimos tu reporte." }),
    ).toBeInTheDocument();
    expect(cargarCasos(ANA)[0].motivo).toBe("no_llego");
  });

  it("si el builder faltó, dice hasta cuándo puede reponer y deja pedir una revisión", async () => {
    const faltaEn = "2026-10-06T23:15:00.000Z";
    saveBooking(
      session(1, "funded", {
        ...MARKED,
        studentAbsentAt: faltaEn,
        absences: 1,
      }),
    );
    const user = openApp("#/problema/CSESION1");
    expect(
      screen.getByRole("heading", {
        name: "Te esperamos en tu sesión y no te vimos",
      }),
    ).toBeInTheDocument();
    expect(document.body).toHaveTextContent(
      "Es tu primera falta en este módulo.",
    );
    const hasta = fechaLarga(new Date("2026-10-08T23:15:00.000Z"), zona());
    expect(document.body).toHaveTextContent(
      `Elige otro horario antes del ${hasta}, y no pagas de nuevo.`,
    );
    expect(button("Reponer mi sesión")).toBeInTheDocument();
    await user.click(button("Pedir una revisión"));
    expect(
      screen.getByRole("heading", { name: "¿Qué pasó en tu sesión?" }),
    ).toBeInTheDocument();
  });

  it("después del plazo para reponer ya no ofrece reponer", () => {
    saveBooking(
      session(1, "funded", {
        ...MARKED,
        studentAbsentAt: "2026-10-01T23:15:00.000Z",
        absences: 1,
      }),
    );
    openApp("#/problema/CSESION1");
    noButton("Reponer mi sesión");
    expect(
      screen.getByRole("heading", { name: "¿Qué pasó en tu sesión?" }),
    ).toBeInTheDocument();
  });

  it("en revisión, el segundo paso es el actual", () => {
    saveBooking(session(1, "disputed", MARKED));
    guardarCaso(caso({ estado: "en_revision" }));
    openApp("#/problema/CSESION1");
    const pasos = within(
      screen.getByRole("list", { name: "Estado de tu caso" }),
    ).getAllByRole("listitem");
    expect(pasos[1]).toHaveAttribute("aria-current", "step");
    expect(pasos[1]).toHaveTextContent("En revisión · actual");
  });

  it("al resolver muestra la decisión y su motivo", async () => {
    saveBooking(session(1, "disputed", MARKED));
    guardarCaso(
      caso({
        estado: "resuelto",
        decision: {
          tipo: "reprogramar",
          motivo: "La sesión no se completó por una falla técnica.",
          decididoEn: "2026-10-07T15:00:00.000Z",
        },
      }),
    );
    const user = openApp("#/problema/CSESION1");
    expect(
      screen.getByRole("heading", { name: "Ya resolvimos tu caso" }),
    ).toBeInTheDocument();
    expect(document.body).toHaveTextContent(
      "La sesión no se completó por una falla técnica.",
    );
    expect(document.body).toHaveTextContent(
      "Tu sesión 1 vuelve a quedar por agendar: no pierdes tu avance.",
    );
    await user.click(button("Agendar de nuevo"));
    expect(window.location.hash).toBe("#/sesion/CSESION1/reprogramar");
  });

  it.each([
    ["liberar", "El pago se liberó a tu profesional."],
    ["devolver", "Te devolvemos el pago de esta sesión."],
  ] as const)("decisión «%s»", (tipo, texto) => {
    saveBooking(session(1, "disputed", MARKED));
    guardarCaso(
      caso({
        estado: "resuelto",
        decision: { tipo, motivo: "Motivo de ejemplo.", decididoEn: NOW_ISO },
      }),
    );
    openApp("#/problema/CSESION1");
    expect(document.body).toHaveTextContent(texto);
    expect(document.body).toHaveTextContent("Motivo de ejemplo.");
    noButton("Agendar de nuevo");
  });

  it("una sesión sin pagar no se puede reportar", () => {
    saveBooking(session(1, "created"));
    openApp("#/problema/CSESION1");
    noButton("Enviar reporte");
    expect(document.body).toHaveTextContent(
      "Esta sesión no tiene un pago protegido",
    );
  });
});

const NOW_ISO = "2026-10-07T15:00:00.000Z";
