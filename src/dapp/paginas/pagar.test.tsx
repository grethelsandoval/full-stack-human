import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Monto } from "../../dominio/pagos";
import type { Booking } from "../bookings";
import { findModule } from "../catalog";
import { ContextoDatos, type Datos } from "../datos/contexto";
import type { Horario } from "../datos/agenda";
import PaginaPagar from "./pagar";

const METAS = findModule("regulacion-de-metas")!;
const EQUIPO = findModule("trabajo-en-equipo")!;
const BOB: Monto = { centavos: 10_000, moneda: "BOB" };
const ARS: Monto = { centavos: 1_500_000, moneda: "ARS" };
const AHORA = new Date("2026-10-01T15:00:00.000Z");

function reserva(moduloId: string, numero: number): Booking {
  return {
    id: `${moduloId}-${numero}`,
    moduleId: moduloId,
    sessionNumber: numero,
    wallet: "GANA",
    contractId: `${moduloId}-${numero}`,
    engagementId: `${moduloId}-${numero}`,
    amount: 100,
    moneda: "BOB",
    sessionAt: "2026-10-06T23:00:00.000Z",
    timezone: "America/La_Paz",
    status: "released",
    txHashes: {},
    createdAt: "2026-10-01T00:00:00.000Z",
  };
}

function abrir({
  id,
  precios = [BOB, ARS],
  reservas = [],
  saldo = null,
}: {
  id: string;
  precios?: Monto[];
  reservas?: Booking[];
  saldo?: Monto | null;
}) {
  const pagar = vi.fn(async () => "nada" as const);
  const horario: Horario = {
    moduleId: id,
    sessionAt: new Date("2026-10-02T23:00:00.000Z"),
    timezone: "America/La_Paz",
  };
  const datos = {
    agenda: {
      horario,
      soltar: vi.fn(async () => undefined),
      elegir: vi.fn(),
      disponibles: vi.fn(),
      reprogramar: vi.fn(),
    },
    catalogo: {
      buscar: (buscado: string) => findModule(buscado),
      precios,
      modulos: [],
      proximos: [],
      pedidos: [],
      avisame: vi.fn(),
    },
    pagos: {
      precios,
      saldo,
      medios: [
        {
          id: "tarjeta",
          nombre: "Tarjeta de crédito o débito",
          detalle: "Visa, Mastercard y otras",
        },
      ],
      credito: null,
      venceEn: new Date(AHORA.getTime() + 15 * 60_000).toISOString(),
      estado: { step: "idle", error: null },
      recienPagada: null,
      limpiar: vi.fn(),
      pagar,
      completar: vi.fn(),
      usarHorario: vi.fn(),
      recargar: vi.fn(),
      wallet: {
        balances: { usdc: "100" },
        loading: false,
        refresh: vi.fn(),
      },
      configurado: true,
    },
    sesiones: { reservas, limpiar: vi.fn() },
  } as unknown as Datos;
  const navigate = vi.fn();
  const user = userEvent.setup();
  render(
    <ContextoDatos.Provider value={datos}>
      <PaginaPagar
        route={{ name: "pagar", id }}
        navigate={navigate}
        now={AHORA}
      />
    </ContextoDatos.Provider>,
  );
  return { user, pagar };
}

describe("pagar la sesión o el módulo", () => {
  it("CP-G-08: puede pagar esta sesión o el módulo y ve cada total antes de pagar", async () => {
    const { user, pagar } = abrir({ id: METAS.id, precios: [BOB] });
    await user.click(screen.getByRole("button", { name: "Continuar" }));
    const opciones = screen.getByRole("group", { name: "Qué quieres pagar" });
    expect(opciones).toHaveTextContent("Solo esta sesión");
    expect(opciones).toHaveTextContent("100 Bs");
    expect(opciones).toHaveTextContent("Módulo completo");
    expect(opciones).toHaveTextContent("5 sesiones");
    expect(opciones).toHaveTextContent("500 Bs");
    expect(opciones).not.toHaveTextContent(/USD|US\$|dólar|descuento/i);
    await user.click(
      screen.getByRole("button", { name: /Módulo completo/ }),
    );
    expect(
      screen.getByRole("button", { name: /Módulo completo/ }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("region", { name: "Resumen" })).toHaveTextContent(
      "500 Bs",
    );
    expect(pagar).not.toHaveBeenCalled();
  });

  it("CP-G-09: elige la moneda y paga el precio fijado, sin dólares ni conversión", async () => {
    const { user, pagar } = abrir({
      id: EQUIPO.id,
      reservas: [1, 2, 3].map((n) => reserva(EQUIPO.id, n)),
    });
    expect(screen.getByRole("main")).toHaveTextContent("4 de ~5");
    await user.click(screen.getByRole("button", { name: "Continuar" }));
    const monedas = screen.getByRole("group", { name: "Moneda" });
    expect(monedas).toHaveTextContent("Bolivianos (Bs)");
    expect(monedas).toHaveTextContent("Pesos argentinos (ARS)");
    await user.click(
      screen.getByRole("button", { name: "Pesos argentinos (ARS)" }),
    );
    const opciones = screen.getByRole("group", { name: "Qué quieres pagar" });
    expect(opciones).toHaveTextContent("15.000 ARS");
    expect(opciones).not.toHaveTextContent("Bs");
    expect(document.body).not.toHaveTextContent(/USD|US\$|dólar|≈|conversion/i);
    await user.click(screen.getByRole("button", { name: "Elegir cómo pagar" }));
    expect(screen.queryByRole("textbox")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Pagar 15.000 ARS" }));
    expect(pagar).toHaveBeenCalledWith(
      expect.objectContaining({ id: EQUIPO.id }),
      expect.anything(),
      expect.objectContaining({ moneda: "ARS", alcance: "sesion" }),
    );
  });

  it("CP-N-12: sin monedas activas, los pagos están en pausa y no se cobra", () => {
    const { pagar } = abrir({ id: METAS.id, precios: [] });
    expect(
      screen.getByRole("heading", { name: "Los pagos están en pausa" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("main")).toHaveTextContent("No se te cobró nada");
    expect(screen.queryByRole("button", { name: /^Pagar/ })).toBeNull();
    expect(pagar).not.toHaveBeenCalled();
  });
});
