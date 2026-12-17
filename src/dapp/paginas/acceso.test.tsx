import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  ANA,
  button,
  mock,
  noButton,
  NOW,
  openApp,
  seedAccount,
} from "../flujo/preparar";
import {
  cargarPrimerAcceso,
  clasificarErrorIngreso,
  ErrorIngreso,
  leerEdad,
  nombreValido,
  VERSION_TERMINOS,
} from "../datos/cuenta";
import { loadName } from "../profile";
import NameStep from "../screens/NameStep";

const NOTA = "Solo las ve tu profesional, para conocerte mejor.";
const casilla = () =>
  screen.getByRole("checkbox", {
    name: /Acepto los Términos y la Política de privacidad/,
  });

describe("Primer acceso", () => {
  it("CP-K-06: junto a profesión y edad dice que solo las ve tu profesional", () => {
    mock.account.profileName = "Ana Rojas";
    openApp();
    const profesion = screen.getByLabelText("Profesión (opcional)");
    const edad = screen.getByLabelText("Edad (opcional)");
    expect(profesion).toHaveAccessibleDescription(NOTA);
    expect(edad).toHaveAccessibleDescription(
      expect.stringContaining(NOTA) as string,
    );
    expect(screen.getByText(NOTA)).toBeVisible();
  });

  it("sin aceptar los términos no continúa; al aceptar guarda la versión y la fecha", async () => {
    mock.account.profileName = "Ana Rojas";
    const user = openApp();
    expect(screen.getByText("Cuenta creada")).toBeInTheDocument();
    expect(button("Guardar y continuar")).toBeDisabled();
    await user.type(screen.getByLabelText("Profesión (opcional)"), " Diseño ");
    await user.type(screen.getByLabelText("Edad (opcional)"), "34");
    expect(button("Guardar y continuar")).toBeDisabled();
    expect(casilla()).not.toBeChecked();

    await user.click(casilla());
    expect(casilla()).toBeChecked();
    await user.click(button("Guardar y continuar"));

    expect(loadName(ANA)).toBe("Ana Rojas");
    expect(cargarPrimerAcceso(ANA)).toMatchObject({
      profesion: "Diseño",
      edad: 34,
      terminos: { version: VERSION_TERMINOS, aceptadosEn: NOW.toISOString() },
    });
    expect(button("Haz el Human Stack Check")).toBeInTheDocument();
  });

  it("enlaza los términos y la política de privacidad", () => {
    openApp();
    expect(screen.getByRole("link", { name: "Términos" })).toHaveAttribute(
      "href",
      "#/terminos",
    );
    expect(
      screen.getByRole("link", { name: "Política de privacidad" }),
    ).toHaveAttribute("href", "#/privacidad");
  });

  it("pide al menos 2 letras en el nombre", async () => {
    const user = openApp();
    const nombre = screen.getByLabelText("Nombre y apellido");
    await user.click(casilla());
    await user.type(nombre, "1 2");
    expect(screen.getByText("Escribe al menos 2 letras.")).toBeInTheDocument();
    expect(button("Guardar y continuar")).toBeDisabled();
    await user.clear(nombre);
    await user.type(nombre, "Lu");
    expect(screen.queryByText("Escribe al menos 2 letras.")).toBeNull();
    expect(button("Guardar y continuar")).toBeEnabled();
  });

  it("la edad acepta solo años enteros razonables", async () => {
    mock.account.profileName = "Ana Rojas";
    const user = openApp();
    await user.click(casilla());
    const edad = screen.getByLabelText("Edad (opcional)");
    for (const malo of ["25.5", "-3", "abc", "7", "130"]) {
      await user.clear(edad);
      await user.type(edad, malo);
      expect(edad).toBeInvalid();
      expect(button("Guardar y continuar")).toBeDisabled();
    }
    await user.clear(edad);
    expect(edad).toBeValid();
    expect(button("Guardar y continuar")).toBeEnabled();
  });

  it("si se corta la conexión al guardar, muestra «Reintentar» y conserva lo escrito", async () => {
    const onSave = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(undefined);
    const user = userEvent.setup();
    render(<NameStep initial="" onSave={onSave} />);
    await user.type(screen.getByLabelText("Nombre y apellido"), "Ana Rojas");
    await user.type(screen.getByLabelText("Profesión (opcional)"), "Diseño");
    await user.type(screen.getByLabelText("Edad (opcional)"), "34");
    await user.click(casilla());
    await user.click(button("Guardar y continuar"));

    expect(await screen.findByText("Se cortó la conexión")).toBeInTheDocument();
    expect(screen.getByLabelText("Nombre y apellido")).toHaveValue("Ana Rojas");
    expect(screen.getByLabelText("Profesión (opcional)")).toHaveValue("Diseño");
    expect(screen.getByLabelText("Edad (opcional)")).toHaveValue("34");
    expect(casilla()).toBeChecked();

    await user.click(button("Reintentar"));
    expect(onSave).toHaveBeenCalledTimes(2);
    expect(onSave).toHaveBeenLastCalledWith({
      nombre: "Ana Rojas",
      profesion: "Diseño",
      edad: 34,
      versionTerminos: VERSION_TERMINOS,
    });
    expect(screen.queryByText("Se cortó la conexión")).toBeNull();
  });
});

describe("Ingreso con Google", () => {
  it("cancelar la ventana de Google muestra «Ingreso cancelado» y deja volver a intentar", async () => {
    mock.account.authenticated = false;
    mock.login.mockImplementationOnce(() => {
      throw new ErrorIngreso("cancelado");
    });
    const user = openApp();
    await user.click(button(/Continuar con Google/));
    expect(
      screen.getByRole("heading", { name: "Ingreso cancelado" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Vuelve a intentarlo cuando quieras."),
    ).toBeInTheDocument();
    await user.click(button(/Continuar con Google/));
    expect(mock.login).toHaveBeenCalledTimes(2);
    expect(screen.queryByText("Ingreso cancelado")).toBeNull();
  });

  it("si se corta la conexión al entrar, muestra «Reintentar»", async () => {
    mock.account.authenticated = false;
    mock.login.mockImplementationOnce(() => {
      throw new TypeError("Failed to fetch");
    });
    const user = openApp();
    await user.click(button(/Continuar con Google/));
    expect(
      screen.getByRole("heading", { name: "Se cortó la conexión" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "No perdiste nada. Revisa tu internet y vuelve a intentarlo.",
      ),
    ).toBeInTheDocument();
    noButton(/Continuar con Google/);
    await user.click(button("Reintentar"));
    expect(mock.login).toHaveBeenCalledTimes(2);
    expect(screen.queryByText("Se cortó la conexión")).toBeNull();
  });

  it("al cerrar sesión dice «Cerraste tu sesión» y deja volver a entrar", async () => {
    seedAccount();
    const user = openApp("#/perfil");
    await user.click(button("Cerrar sesión"));
    expect(
      screen.getByRole("heading", { name: "Cerraste tu sesión" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Tu avance queda guardado. ¡Hasta pronto!"),
    ).toBeInTheDocument();
    expect(button(/Continuar con Google/)).toBeEnabled();
  });
});

describe("reglas del primer acceso", () => {
  it("el nombre necesita al menos 2 letras", () => {
    expect(nombreValido("")).toBe(false);
    expect(nombreValido(" A ")).toBe(false);
    expect(nombreValido("1 2 3")).toBe(false);
    expect(nombreValido("Lu")).toBe(true);
    expect(nombreValido(" Ñu ")).toBe(true);
  });

  it("la edad es opcional y, si se escribe, son años enteros entre 14 y 100", () => {
    expect(leerEdad("")).toEqual({ valida: true, edad: null });
    expect(leerEdad("  ")).toEqual({ valida: true, edad: null });
    expect(leerEdad("14")).toEqual({ valida: true, edad: 14 });
    expect(leerEdad(" 100 ")).toEqual({ valida: true, edad: 100 });
    for (const mala of ["13", "101", "25.5", "2e1", "-20", "veinte", "034x"]) {
      expect(leerEdad(mala)).toEqual({ valida: false });
    }
  });

  it("reconoce cuándo la persona canceló o se cortó la conexión", () => {
    expect(clasificarErrorIngreso(new ErrorIngreso("cancelado"))).toEqual({
      tipo: "cancelado",
    });
    expect(
      clasificarErrorIngreso(new DOMException("closed", "AbortError")),
    ).toEqual({ tipo: "cancelado" });
    expect(clasificarErrorIngreso(new TypeError("Failed to fetch"))).toEqual({
      tipo: "sin-conexion",
    });
    expect(clasificarErrorIngreso(new ErrorIngreso("sin-conexion"))).toEqual({
      tipo: "sin-conexion",
    });
    expect(
      clasificarErrorIngreso(new Error("No se pudo abrir Google.")),
    ).toEqual({ tipo: "error", mensaje: "No se pudo abrir Google." });
  });
});
