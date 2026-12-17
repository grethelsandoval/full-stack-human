import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  ANA,
  BRUNO,
  button,
  checkResult,
  mock,
  openApp,
  seedAccount,
  session,
} from "./preparar";
import { saveBooking } from "../bookings";
import { saveCheck } from "../humanStackCheck";
import { loadName, saveName } from "../profile";
import Login from "../screens/Login";

describe("1 · Crear cuenta y entrar", () => {
  it("CP-A-04: la primera vez pide el nombre, lo guarda y lleva al check", async () => {
    mock.account.profileName = "Ana Rojas";
    const user = openApp();
    const input = screen.getByLabelText("Nombre y apellido");
    expect(input).toHaveValue("Ana Rojas");
    await user.clear(input);
    await user.click(
      screen.getByRole("checkbox", { name: /Acepto los Términos/ }),
    );
    await user.type(input, " A ");
    expect(button("Guardar y continuar")).toBeDisabled();
    await user.clear(input);
    await user.type(input, "  Ana Rojas Paz ");
    await user.click(button("Guardar y continuar"));
    expect(loadName(ANA)).toBe("Ana Rojas Paz");
    expect(button("Haz el Human Stack Check")).toBeInTheDocument();
  });

  it("CP-A-03: quien ya tiene cuenta entra directo al panel", () => {
    seedAccount();
    openApp();
    expect(
      screen.getByRole("heading", { name: "Hola, Ana" }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Nombre y apellido")).toBeNull();
  });

  it("CP-A-05: si el ingreso falla, muestra el error y deja reintentar", async () => {
    mock.account.authenticated = false;
    mock.login.mockImplementationOnce(() => {
      throw new Error("No se pudo abrir Google.");
    });
    const user = openApp();
    await user.click(button(/Continuar con Google/));
    expect(screen.getByText("No se pudo abrir Google.")).toBeInTheDocument();
    await user.click(button(/Continuar con Google/));
    expect(mock.login).toHaveBeenCalledTimes(2);
    expect(screen.queryByText("No se pudo abrir Google.")).toBeNull();
  });

  it("CP-A-02: después de cerrar sesión, ninguna dirección muestra datos", async () => {
    seedAccount();
    saveBooking(session(1));
    const user = openApp("#/perfil");
    await user.click(button("Cerrar sesión"));
    for (const hash of ["#/perfil", "#/sesiones", "#/sesion/CSESION1"]) {
      window.location.hash = hash;
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(button(/Continuar con Google/)).toBeInTheDocument();
      expect(document.body).not.toHaveTextContent(/Ana|Shirley/);
    }
  });

  it("CP-A-06: otra cuenta en el mismo navegador no ve los datos de la primera", () => {
    seedAccount();
    saveBooking(session(1));
    mock.account.address = BRUNO;
    saveName(BRUNO, "Bruno Díaz");
    saveCheck({ ...checkResult(Array(10).fill(3)), wallet: BRUNO });
    openApp("#/sesion/CSESION1");
    expect(screen.getByText(/Sesión no encontrada/)).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent("Shirley");
  });
});

describe("pantallas", () => {
  it("login uses Google", () => {
    render(<Login configured onLogin={vi.fn()} />);
    expect(
      screen.getByRole("button", { name: /Continuar con Google/ }),
    ).toBeEnabled();
  });
});
