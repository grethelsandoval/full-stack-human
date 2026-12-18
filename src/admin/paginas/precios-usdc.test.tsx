// Administración fija el precio por sesión en USDC y la comisión de FSH.
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { crearEntorno, type Entorno } from "../../../pruebas/entorno.ts";
import type { Db } from "../../../servidor/comun/db.ts";
import type { Identidad } from "../../../servidor/comun/tipos.ts";
import { dibujarPagina } from "../../panel/prueba";
import Precios from "./precios";

const AHORA = "2026-12-17T12:00:00.000Z";
const AYUDA = "La profesional recibe el resto del pago de cada sesión en USDC.";
const ERROR_COMISION = "La comisión va de 0 a menos de 100.";

const ADMIN: Identidad = {
  id: "00000000-0000-4000-8000-0000000000a1",
  correo: "admin@ejemplo.com",
  rol: "administracion",
};

interface MonedaVista {
  moneda: string;
  centavos: number | null;
  activa: boolean;
  actualizadoEn: string | null;
}

interface Vista {
  monedas: MonedaVista[];
  usdc: MonedaVista;
  comision: { porcentaje: number | null; actualizadoEn: string | null };
}

let entorno: Entorno;
let db: Db;

beforeEach(async () => {
  entorno = await crearEntorno({ identidad: ADMIN, ahora: AHORA });
  db = entorno.contexto.db;
});

afterEach(() => entorno.cerrar());

async function sembrar(valores: {
  bob?: { centavos: number; activa?: boolean };
  ars?: { centavos: number; activa?: boolean };
  comision?: number;
}) {
  const ahora = new Date(AHORA);
  if (valores.bob) {
    await db.consultar(
      `insert into precios (moneda, monto, activa, actualizado_en)
       values ('BOB', $1, $2, $3)`,
      [valores.bob.centavos, valores.bob.activa ?? false, ahora],
    );
  }
  if (valores.ars) {
    await db.consultar(
      `insert into precios (moneda, monto, activa, actualizado_en)
       values ('ARS', $1, $2, $3)`,
      [valores.ars.centavos, valores.ars.activa ?? false, ahora],
    );
  }
  if (valores.comision !== undefined) {
    await db.consultar(
      `insert into ajustes (comision_usdc_pct, actualizado_en) values ($1, $2)`,
      [valores.comision, ahora],
    );
  }
}

async function leer() {
  const respuesta = await entorno.pedir("GET", "/api/admin/precios");
  expect(respuesta.estado).toBe(200);
  return respuesta.cuerpo as Vista;
}

const tarjeta = (nombre: string) =>
  screen.findByRole("article", { name: nombre });

const montos = () =>
  db.consultar<{ moneda: string; monto: number; activa: boolean }>(
    "select moneda, monto, activa from precios order by moneda",
  );

const comisionGuardada = () =>
  db.consultar<{ comision_usdc_pct: string | null }>(
    "select comision_usdc_pct from ajustes",
  );

describe("precio y comisión en USDC", () => {
  it("guarda el precio USDC y la comisión, y Bs y ARS siguen igual", async () => {
    await sembrar({
      bob: { centavos: 10_000, activa: true },
      ars: { centavos: 1_500_000, activa: true },
    });
    await dibujarPagina(Precios, { entorno });

    const usdc = await tarjeta("USDC");
    expect(usdc).toHaveTextContent("Sin precio");
    expect(usdc).toHaveTextContent("Desactivada");
    expect(usdc).toHaveTextContent("por sesión");
    expect(screen.getByText(AYUDA)).toBeInTheDocument();

    await userEvent.click(
      within(usdc).getByRole("button", { name: "Cambiar precio" }),
    );
    const dialogo = screen.getByRole("dialog", {
      name: "Cambia el precio en USDC",
    });
    await userEvent.type(
      within(dialogo).getByLabelText("Precio por sesión, en USDC"),
      "3",
    );
    await userEvent.click(
      within(dialogo).getByRole("button", { name: "Confirmar" }),
    );

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Nuevo precio guardado. Vale para los pagos nuevos de todos los módulos.",
    );
    expect(await tarjeta("USDC")).toHaveTextContent("3,00 USDC");
    expect(await tarjeta("Bolivianos (Bs)")).toHaveTextContent("100 Bs");
    expect(await tarjeta("Pesos argentinos (ARS)")).toHaveTextContent(
      "15.000 ARS",
    );

    const campo = screen.getByLabelText("Comisión de FSH en USDC (%)");
    await userEvent.type(campo, "2,5");
    await userEvent.click(screen.getByRole("button", { name: "Guardar" }));

    expect(await screen.findByText("Comisión guardada.")).toBeInTheDocument();
    expect(screen.getByLabelText("Comisión de FSH en USDC (%)")).toHaveValue(
      "2,5",
    );
    const vista = await leer();
    expect(vista.usdc).toMatchObject({ centavos: 300, activa: false });
    expect(vista.comision.porcentaje).toBe(2.5);
    expect(vista.monedas).toEqual([
      expect.objectContaining({
        moneda: "BOB",
        centavos: 10_000,
        activa: true,
      }),
      expect.objectContaining({
        moneda: "ARS",
        centavos: 1_500_000,
        activa: true,
      }),
    ]);
    expect(await montos()).toEqual([
      { moneda: "ARS", monto: 1_500_000, activa: true },
      { moneda: "BOB", monto: 10_000, activa: true },
      { moneda: "USDC", monto: 300, activa: false },
    ]);
  });

  it("una comisión de 100 o negativa muestra error y no guarda", async () => {
    await sembrar({
      bob: { centavos: 10_000, activa: true },
      ars: { centavos: 1_500_000, activa: true },
      comision: 2.5,
    });
    await dibujarPagina(Precios, { entorno });

    const campo = await screen.findByLabelText("Comisión de FSH en USDC (%)");
    expect(campo).toHaveValue("2,5");
    const antes = await comisionGuardada();
    const preciosAntes = await montos();

    for (const texto of ["100", "100,0", "-1", "-0,1"]) {
      await userEvent.clear(campo);
      await userEvent.type(campo, texto);
      await userEvent.click(screen.getByRole("button", { name: "Guardar" }));
      expect(await screen.findByRole("alert")).toHaveTextContent(ERROR_COMISION);
      expect(await comisionGuardada()).toEqual(antes);
      expect(await montos()).toEqual(preciosAntes);
    }

    expect(await tarjeta("Bolivianos (Bs)")).toHaveTextContent("100 Bs");
    expect(await tarjeta("Pesos argentinos (ARS)")).toHaveTextContent(
      "15.000 ARS",
    );
    expect((await leer()).comision.porcentaje).toBe(2.5);
  });
});
