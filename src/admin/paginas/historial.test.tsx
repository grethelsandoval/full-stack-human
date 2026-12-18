import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { crearEntorno } from "../../../pruebas/entorno.ts";
import type { Identidad } from "../../../servidor/comun/tipos.ts";
import { dibujarPagina } from "../../panel/prueba";
import Historial from "./historial";

const ADMIN: Identidad = {
  id: "00000000-0000-4000-8000-0000000000a1",
  correo: "admin@ejemplo.com",
  rol: "administracion",
};

describe("Historial", () => {
  it("muestra antes y después, y no ofrece editar ni borrar", async () => {
    const entorno = await crearEntorno({
      identidad: ADMIN,
      ahora: "2026-12-17T15:00:00.000Z",
    });
    await entorno.contexto.db.consultar(
      "insert into personas (id, correo, nombre) values ($1, $2, 'Admin Ejemplo')",
      [ADMIN.id, ADMIN.correo],
    );
    const precio = await entorno.pedir("POST", "/api/admin/precios/BOB", {
      texto: "150",
      visto: { centavos: null, activa: false, actualizadoEn: null },
    });
    expect(precio.estado).toBe(200);
    entorno.avanzar(60_000);
    const alta = await entorno.pedir("POST", "/api/admin/profesionales", {
      correo: "nueva@ejemplo.com",
    });
    expect(alta.estado).toBe(200);

    const vista = await dibujarPagina(Historial, { entorno });
    const precioTarjeta = await screen.findByRole("article", {
      name: "Cambió el precio en Bs",
    });
    expect(precioTarjeta).toHaveTextContent("Por Admin Ejemplo");
    expect(precioTarjeta).toHaveTextContent("Antes");
    expect(precioTarjeta).toHaveTextContent("Sin precio");
    expect(precioTarjeta).toHaveTextContent("Después");
    expect(precioTarjeta).toHaveTextContent("150 Bs");
    expect(precioTarjeta.querySelector("time")).toHaveAttribute(
      "datetime",
      "2026-12-17T15:00:00.000Z",
    );

    const altaTarjeta = screen.getByRole("article", {
      name: "Agregó a una profesional",
    });
    expect(altaTarjeta).toHaveTextContent("Sin registro");
    expect(altaTarjeta).toHaveTextContent("Invitada");
    expect(altaTarjeta).not.toHaveTextContent("nueva@ejemplo.com");

    expect(
      screen.queryByRole("button", { name: /editar|borrar|eliminar/i }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.getByText(/no se edita ni se borra/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Siguiente" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Anterior" })).toBeDisabled();

    await userEvent.click(screen.getByRole("button", { name: "Altas" }));
    expect(
      await screen.findByRole("article", { name: "Agregó a una profesional" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("article", { name: "Cambió el precio en Bs" }),
    ).not.toBeInTheDocument();
    expect(within(vista.container).queryByRole("textbox")).not.toBeInTheDocument();
  });
});
