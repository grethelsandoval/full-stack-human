import { cleanup, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ANA,
  button,
  noButton,
  openApp,
  seedAccount,
  seedClaim,
  session,
} from "./preparar";
import { saveBooking } from "../bookings";
import { loadCheck } from "../humanStackCheck";
import {
  loadAbout,
  loadClaims,
  loadDataLog,
  loadName,
  saveBalance,
} from "../profile";

/** Guarda los archivos que la app entrega para descargar. */
function captureDownloads() {
  const files: Blob[] = [];
  const create = vi.fn((file: Blob) => {
    files.push(file);
    return "blob:datos";
  });
  vi.stubGlobal(
    "URL",
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: vi.fn() }),
  );
  return { files, create };
}

describe("10 · Perfil", () => {
  beforeEach(seedAccount);

  it("CP-K-02: cambia su nombre y se actualiza en el panel", async () => {
    const user = openApp("#/datos");
    const input = screen.getByLabelText("Nombre en tu credencial");
    noButton("Guardar nombre");
    await user.clear(input);
    await user.type(input, "A");
    noButton("Guardar nombre");
    await user.clear(input);
    await user.type(input, "Lucía Paz");
    await user.click(button("Guardar nombre"));
    expect(loadName(ANA)).toBe("Lucía Paz");
    expect(
      screen.getByText(/Los que ya tienes no cambian/),
    ).toBeInTheDocument();
    await user.click(button("Volver"));
    expect(
      screen.getByRole("heading", { name: "Hola, Lucía" }),
    ).toBeInTheDocument();
  });

  it("CP-K-04: muestra su correo y su saldo", () => {
    saveBalance(ANA, { centavos: 1250, moneda: "BOB" });
    openApp("#/datos");
    expect(screen.getByText("ana@example.com")).toBeInTheDocument();
    expect(screen.getByText("Tu saldo")).toBeInTheDocument();
    expect(screen.getByText("12,50 Bs")).toBeInTheDocument();
  });

  it("CP-K-04: sin saldo configurado no muestra «Tu saldo»", () => {
    openApp("#/datos");
    expect(screen.getByText("ana@example.com")).toBeInTheDocument();
    expect(screen.queryByText("Tu saldo")).toBeNull();
  });

  it("CP-K-01: descarga una copia de sus datos", async () => {
    const { files, create } = captureDownloads();
    const user = openApp("#/datos");
    await user.click(button("Descargar mis datos"));
    expect(create).toHaveBeenCalledOnce();
    expect(files[0].size).toBeGreaterThan(0);
    expect(files[0].type).toBe("application/json");
    const copia = JSON.parse(await files[0].text());
    expect(copia.cuenta).toMatchObject({
      nombre: "Ana Rojas",
      correo: "ana@example.com",
    });
    expect(loadDataLog()).toEqual([
      expect.objectContaining({ cuenta: ANA, tipo: "descarga" }),
    ]);
  });

  it("CP-K-01: borra sus datos solo después de confirmar", async () => {
    seedClaim();
    const user = openApp("#/datos");
    await user.click(button("Borrar mis datos"));
    expect(loadName(ANA)).toBe("Ana Rojas");
    expect(button("Sí, borrar")).toBeDisabled();
    await user.type(screen.getByLabelText(/Escribe BORRAR/), "BORRAR");
    await user.click(button("Sí, borrar"));
    expect(loadName(ANA)).toBeFalsy();
    expect(loadCheck(ANA)).toBeFalsy();
    expect(loadClaims(ANA)).toEqual([]);
    expect(loadDataLog()).toEqual([
      expect.objectContaining({ cuenta: ANA, tipo: "borrado" }),
    ]);
    expect(button(/Continuar con Google/)).toBeInTheDocument();
  });

  it("CP-K-01: con sesiones pagadas pendientes no se puede borrar y dice cuáles", async () => {
    saveBooking(session(2));
    const user = openApp("#/datos");
    await user.click(button("Borrar mis datos"));
    expect(
      screen.getByText(/Todavía no puedes borrar tu cuenta/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Sesión 2/)).toBeInTheDocument();
    noButton("Sí, borrar");
    expect(loadName(ANA)).toBe("Ana Rojas");
    expect(loadDataLog()).toEqual([]);
  });

  it("CP-K-05: guarda su profesión y su edad", async () => {
    const user = openApp("#/datos");
    await user.type(screen.getByLabelText("Profesión"), "Diseñadora");
    await user.type(screen.getByLabelText("Edad"), "29");
    await user.click(button(/^Guardar/));
    expect(loadAbout(ANA)).toEqual({ profesion: "Diseñadora", edad: 29 });
    cleanup();
    openApp("#/datos");
    expect(screen.getByLabelText("Profesión")).toHaveValue("Diseñadora");
    expect(screen.getByLabelText("Edad")).toHaveDisplayValue("29");
  });

  it("CP-K-05: no guarda una edad que no es un número entero", async () => {
    const user = openApp("#/datos");
    await user.type(screen.getByLabelText("Edad"), "2a");
    await user.click(button(/^Guardar/));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Escribe tu edad en años, solo con números.",
    );
    expect(loadAbout(ANA)).toEqual({ profesion: "", edad: null });
  });
});
