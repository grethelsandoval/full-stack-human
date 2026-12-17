import { cleanup, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ANA, button, mock, noButton, openApp, seedAccount } from "./preparar";
import { loadCheck } from "../humanStackCheck";
import { loadName } from "../profile";

describe("10 · Perfil", () => {
  beforeEach(seedAccount);

  it("CP-K-02: cambia su nombre y se actualiza en el panel", async () => {
    const user = openApp("#/perfil");
    const input = screen.getByLabelText("Nombre en tu credencial");
    noButton("Guardar nombre");
    await user.clear(input);
    await user.type(input, "A");
    noButton("Guardar nombre");
    await user.clear(input);
    await user.type(input, "Lucía Paz");
    await user.click(button("Guardar nombre"));
    expect(loadName(ANA)).toBe("Lucía Paz");
    await user.click(button("Volver"));
    expect(
      screen.getByRole("heading", { name: "Hola, Lucía" }),
    ).toBeInTheDocument();
  });

  it("CP-K-04: muestra su correo y su saldo", () => {
    mock.account.usdc = "12.5";
    openApp("#/perfil");
    expect(screen.getByText("ana@example.com")).toBeInTheDocument();
    expect(screen.getByText("12.50 USDC")).toBeInTheDocument();
  });

  it.fails("CP-K-01: descarga una copia de sus datos", async () => {
    const files: Blob[] = [];
    const create = vi.fn((file: Blob) => {
      files.push(file);
      return "blob:datos";
    });
    vi.stubGlobal(
      "URL",
      Object.assign(URL, { createObjectURL: create, revokeObjectURL: vi.fn() }),
    );
    const user = openApp("#/perfil");
    await user.click(button("Descargar mis datos"));
    expect(create).toHaveBeenCalledOnce();
    expect(files[0].size).toBeGreaterThan(0);
  });

  it.fails("CP-K-01: borra sus datos solo después de confirmar", async () => {
    const user = openApp("#/perfil");
    await user.click(button("Borrar mis datos"));
    expect(loadName(ANA)).toBe("Ana Rojas");
    await user.click(button("Sí, borrar"));
    expect(loadName(ANA)).toBeFalsy();
    expect(loadCheck(ANA)).toBeFalsy();
  });

  it.fails("CP-K-05: guarda su profesión y su edad", async () => {
    const user = openApp("#/perfil");
    await user.type(screen.getByLabelText("Profesión"), "Diseñadora");
    await user.type(screen.getByLabelText("Edad"), "29");
    await user.click(button(/^Guardar/));
    cleanup();
    openApp("#/perfil");
    expect(screen.getByLabelText("Profesión")).toHaveValue("Diseñadora");
    expect(screen.getByLabelText("Edad")).toHaveDisplayValue("29");
  });

  it.todo("CP-K-06: dice que solo verá sus datos quien lo entrena");
});
