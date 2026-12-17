import { screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ANA, button, openApp, session, ticket } from "../flujo/preparar";
import { saveBooking } from "../bookings";
import { saveName } from "../profile";

/** El guardado del check falla; el resto del navegador funciona. */
function romperGuardadoDelCheck() {
  const original = Storage.prototype.setItem;
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
    this: Storage,
    clave: string,
    valor: string,
  ) {
    if (clave.startsWith("fsh-hub:human-stack-check")) {
      throw new Error("Sin conexión con el guardado del check");
    }
    original.call(this, clave, valor);
  });
}

const noDisponible = () =>
  screen.getByRole("heading", {
    name: "El check no está disponible por ahora",
  });

describe("Human Stack Check sin guardado", () => {
  beforeEach(() => {
    saveName(ANA, "Ana Rojas");
    saveBooking(session(1));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("CP-Q-15: avisa que el check no está disponible y lleva al panel", async () => {
    romperGuardadoDelCheck();
    const user = openApp("#/");
    expect(noDisponible()).toBeInTheDocument();
    expect(document.body).toHaveTextContent("Lo demás funciona igual.");
    await user.click(button("Ir a mi Panel"));
    expect(
      screen.getByRole("heading", { name: "Hola, Ana" }),
    ).toBeInTheDocument();
  });

  it("CP-Q-15: desde el aviso se llega a los módulos", async () => {
    romperGuardadoDelCheck();
    const user = openApp("#/check");
    await user.click(button("Ver módulos"));
    expect(
      screen.queryByRole("heading", { name: /no está disponible/ }),
    ).toBeNull();
    expect(window.location.hash).toBe("#/modulos");
  });

  it("CP-Q-15: puede entrar a su sesión aunque el check no se guarde", async () => {
    romperGuardadoDelCheck();
    const user = openApp("#/check");
    await user.click(button("Ir a mi Panel"));
    window.location.hash = "#/sesion/CSESION1";
    expect(await screen.findByLabelText("Ticket de la sesión")).toBe(ticket());
  });

  it("CP-Q-15: si el guardado falla a mitad de las preguntas, avisa", async () => {
    const user = openApp("#/check/preguntas");
    romperGuardadoDelCheck();
    await user.click(screen.getByRole("radio", { name: /Muchas veces/ }));
    expect(noDisponible()).toBeInTheDocument();
    await user.click(button("Ir a mi Panel"));
    expect(
      screen.getByRole("heading", { name: "Hola, Ana" }),
    ).toBeInTheDocument();
  });
});
