import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PaginaIngreso } from "./ingreso";

afterEach(() => {
  window.location.hash = "";
  window.history.replaceState(null, "", "/");
});

describe("ingreso al sitio de pacientes", () => {
  it("un código incompleto o incorrecto avisa y deja reintentar", async () => {
    const confirmar = vi.fn(async (codigo: string) => {
      if (codigo !== "123456") throw new Error("incorrecto");
    });
    render(
      <PaginaIngreso
        puerta={{
          leer: async () => ({
            paso: "codigo",
            factorId: "factor-1",
            disponible: true,
          }),
          entrarConGoogle: async () => {},
          inscribir: async () => {
            throw new Error("no corresponde");
          },
          confirmar,
          token: async () => "token-de-prueba",
          salir: async () => {},
          vincular: async () => {},
          comprobar: async () => "ok",
        }}
      />,
    );

    const codigo = await screen.findByLabelText("Código");
    await userEvent.type(codigo, "12345");
    await userEvent.click(screen.getByRole("button", { name: "Entrar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/6 números/);
    expect(confirmar).not.toHaveBeenCalled();
    expect(codigo).toBeEnabled();

    await userEvent.clear(codigo);
    await userEvent.type(codigo, "000000");
    await userEvent.click(screen.getByRole("button", { name: "Entrar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /no es correcto/i,
    );
    expect(confirmar).toHaveBeenCalledWith("000000", "factor-1");
    expect(screen.getByLabelText("Código")).toBeEnabled();
    expect(screen.getByRole("button", { name: "Entrar" })).toBeEnabled();

    await userEvent.clear(screen.getByLabelText("Código"));
    await userEvent.type(screen.getByLabelText("Código"), "123456");
    await userEvent.click(screen.getByRole("button", { name: "Entrar" }));
    expect(confirmar).toHaveBeenLastCalledWith("123456", "factor-1");
  });

  it("lee el pase del fragmento, lo borra de la dirección y no lo pone en la consulta", async () => {
    const vincular = vi.fn(async () => {});
    window.location.hash = "#pase=abc.def.ghi";
    render(
      <PaginaIngreso
        puerta={{
          leer: async () => ({ paso: "listo", disponible: true }),
          entrarConGoogle: async () => {},
          inscribir: async () => {
            throw new Error("no corresponde");
          },
          confirmar: async () => {},
          token: async () => "token-de-prueba",
          salir: async () => {},
          vincular,
          comprobar: async () => "sin-acceso",
        }}
      />,
    );
    await vi.waitFor(() => expect(vincular).toHaveBeenCalledWith("abc.def.ghi"));
    expect(window.location.hash).toBe("");
    expect(window.location.search).not.toContain("pase");
  });
});
