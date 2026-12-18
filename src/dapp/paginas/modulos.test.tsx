import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Booking } from "../bookings";
import { catalog, findModule } from "../catalog";
import type { Datos } from "../datos/contexto";
import { ContextoDatos } from "../datos/contexto";
import { armarCatalogo, type VersionDeModulo } from "../datos/catalogo";
import type { Monto } from "../../dominio/pagos";
import type { Route } from "../routes";
import PaginaModulos from "./modulos";

const METAS = findModule("regulacion-de-metas")!;

function version(
  numero: number,
  estado: VersionDeModulo["estado"],
  cambios: Partial<VersionDeModulo> = {},
): VersionDeModulo {
  return { ...METAS, numero, estado, ...cambios };
}

/** Abre la página con datos armados a mano: sin cuenta, check ni sesiones. */
function abrir(
  route: Extract<Route, { name: "modulos" | "modulo" }>,
  {
    versiones = catalog.map((m) => version(1, "publicada", m)),
    precios = [],
  }: { versiones?: VersionDeModulo[]; precios?: Monto[] } = {},
) {
  const navigate = vi.fn();
  const datos = {
    catalogo: armarCatalogo({
      versiones,
      reservas: [],
      precios,
      pedidos: [],
      avisame: vi.fn(),
    }),
    check: { resultado: null },
    sesiones: { reservas: [], limpiar: vi.fn() },
    pagos: { limpiar: vi.fn() },
  } as unknown as Datos;
  render(
    <ContextoDatos.Provider value={datos}>
      <PaginaModulos route={route} navigate={navigate} now={new Date()} />
    </ContextoDatos.Provider>,
  );
  return navigate;
}

describe("D-37: módulos iniciales", () => {
  // Sin `preparar`: aquí se ve el catálogo real, sin cambios de las pruebas.
  const armado = armarCatalogo({
    versiones: catalog.map((m) => version(1, "publicada", m)),
    reservas: [],
    precios: [],
    pedidos: [],
    avisame: vi.fn(),
  });

  it("abre metas, trabajo en equipo y manejo del enfado", () => {
    expect(armado.modulos.map((m) => [m.skill, m.psychologist.name])).toEqual([
      ["Regulación de metas", "Madai Aramayo"],
      ["Habilidad para el trabajo en equipo", "Yohana Condori"],
      ["Manejo del enfado", "Shirley Ali"],
    ]);
  });

  it("la autoconfianza pasa a «Próximamente» con su id de siempre", () => {
    expect(armado.proximos.map((m) => m.id)).toEqual([
      "regulacion-de-la-confianza",
    ]);
  });

  it("quien ya la empezó la sigue viendo", () => {
    const conReserva = armarCatalogo({
      versiones: catalog.map((m) => version(1, "publicada", m)),
      reservas: [{ moduleId: "regulacion-de-la-confianza" } as Booking],
      precios: [],
      pedidos: [],
      avisame: vi.fn(),
    });
    expect(conReserva.proximos).toEqual([]);
    expect(conReserva.modulos.map((m) => m.id)).toContain(
      "regulacion-de-la-confianza",
    );
  });
});

describe("CP-D-08: solo la última versión del módulo", () => {
  const versiones = [
    version(1, "publicada", { summary: "Texto de la versión 1.", sessions: 5 }),
    version(2, "publicada", { summary: "Texto de la versión 2.", sessions: 6 }),
    version(3, "en_revision", {
      summary: "Texto de la versión 3.",
      sessions: 7,
    }),
  ];

  it("el catálogo muestra una sola tarjeta, la de la última publicada", async () => {
    const navigate = abrir({ name: "modulos" }, { versiones });
    const tarjetas = screen.getAllByRole("button", {
      name: /Regulación de metas/,
    });
    expect(tarjetas).toHaveLength(1);
    expect(tarjetas[0]).toHaveTextContent("Texto de la versión 2.");
    expect(tarjetas[0]).toHaveTextContent("6 sesiones");
    expect(document.body).not.toHaveTextContent(/versión [13]/);
    await userEvent.click(tarjetas[0]);
    expect(navigate).toHaveBeenCalledWith({
      name: "modulo",
      id: METAS.id,
    });
  });

  it("la ficha muestra la última publicada", () => {
    abrir({ name: "modulo", id: METAS.id }, { versiones });
    expect(document.body).toHaveTextContent("Texto de la versión 2.");
    expect(document.body).not.toHaveTextContent(/versión [13]/);
  });

  it("un módulo sin versión publicada no aparece", () => {
    abrir(
      { name: "modulos" },
      { versiones: [version(1, "en_revision"), version(2, "borrador")] },
    );
    expect(
      screen.queryByRole("button", { name: /Regulación de metas/ }),
    ).toBeNull();
  });
});

describe("CP-G-09: un precio por moneda", () => {
  const BOB: Monto = { centavos: 10_000, moneda: "BOB" };
  const ARS: Monto = { centavos: 1_500_000, moneda: "ARS" };
  const precio = () => screen.getByRole("group", { name: "Precio por sesión" });

  it("la ficha muestra el precio fijado en cada moneda activa, sin dólares", () => {
    abrir({ name: "modulo", id: METAS.id }, { precios: [BOB, ARS] });
    expect(precio()).toHaveTextContent("100 Bs");
    expect(precio()).toHaveTextContent("15.000 ARS");
    expect(document.body).not.toHaveTextContent(/USD|US\$|\$|dólar/i);
  });

  it("con una sola moneda activa se ve un solo precio", () => {
    abrir({ name: "modulo", id: METAS.id }, { precios: [ARS] });
    expect(precio()).toHaveTextContent("15.000 ARS");
    expect(precio()).not.toHaveTextContent("Bs");
  });

  it("sin precio configurado dice «En evaluación»", () => {
    abrir({ name: "modulo", id: METAS.id });
    expect(precio()).toHaveTextContent("En evaluación");
  });

  it("el precio es el mismo para cualquier módulo", () => {
    abrir({ name: "modulo", id: "trabajo-en-equipo" }, { precios: [BOB, ARS] });
    expect(precio()).toHaveTextContent("100 Bs");
    expect(precio()).toHaveTextContent("15.000 ARS");
  });
});
