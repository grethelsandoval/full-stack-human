import { cleanup, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ANA, button, openApp, seedAccount } from "../flujo/preparar";
import { contacto } from "../contacto";
import { cargarPrimerAcceso, VERSION_TERMINOS } from "../datos/cuenta";
import { loadDataLog } from "../profile";

const CRIPTO =
  /USDC|wallet|escrow|blockchain|testnet|stellar|\bgas\b|1 a 1/i;

/** Misma clave que guarda el primer acceso. */
const CLAVE_TERMINOS = `fsh-hub:primer-acceso:${ANA}`;

function sinCorchetes() {
  expect(document.body.textContent ?? "").not.toMatch(/[[\]]/);
}

function capturaDescargas() {
  const archivos: Blob[] = [];
  const crear = vi.fn((archivo: Blob) => {
    archivos.push(archivo);
    return "blob:datos";
  });
  vi.stubGlobal(
    "URL",
    Object.assign(URL, { createObjectURL: crear, revokeObjectURL: vi.fn() }),
  );
  return { archivos, crear };
}

describe("Ayuda, privacidad y términos", () => {
  beforeEach(() => {
    seedAccount();
    contacto.whatsapp = "";
  });

  afterEach(() => {
    contacto.whatsapp = "";
  });

  it("CP-P-01: ayuda, privacidad y términos no usan palabras de cripto", async () => {
    const user = openApp("#/ayuda");
    expect(
      screen.getByRole("heading", { level: 1, name: "Ayuda" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("group", { name: "Temas de ayuda" }),
    ).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(CRIPTO);

    for (const tema of [
      "Cambiar la fecha",
      "Falté a mi sesión",
      "Mi pago",
      "Mis pruebas",
      "Tuve un problema en mi sesión",
      "Entrar a mi sesión",
    ]) {
      await user.click(button(tema));
      expect(document.body).not.toHaveTextContent(CRIPTO);
    }

    cleanup();
    openApp("#/privacidad");
    expect(
      screen.getByRole("heading", { name: /privacidad, en simple/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("El documento completo está en preparación."),
    ).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(CRIPTO);

    cleanup();
    openApp("#/terminos");
    expect(screen.getByText(/sesiones individuales/)).toBeInTheDocument();
    expect(
      screen.getByText("El documento completo está en preparación."),
    ).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(CRIPTO);
  });

  it("sin número no hay WhatsApp ni corchetes; con número el mensaje va codificado", async () => {
    openApp("#/ayuda");
    expect(screen.queryByRole("link", { name: /WhatsApp/i })).toBeNull();
    sinCorchetes();
    const emergencia = screen.getByText(/Este canal no atiende emergencias/);
    expect(emergencia).not.toHaveTextContent(/\d/);
    expect(
      screen.queryByRole("link", { name: "Necesito ayuda ahora" }),
    ).toBeNull();

    cleanup();
    openApp("#/privacidad");
    sinCorchetes();
    cleanup();
    openApp("#/terminos");
    sinCorchetes();
    cleanup();

    contacto.whatsapp = "59170000000";
    const user = openApp("#/ayuda");
    const enlace = (consulta: string) =>
      `https://wa.me/59170000000?text=${encodeURIComponent(`Hola, soy Ana Rojas. ${consulta}`)}`;
    expect(screen.getByRole("link", { name: /WhatsApp/i })).toHaveAttribute(
      "href",
      enlace("No puedo entrar a mi sesión."),
    );
    await user.click(button("Mi pago"));
    expect(screen.getByRole("link", { name: /WhatsApp/i })).toHaveAttribute(
      "href",
      enlace("Tengo una pregunta sobre mi pago."),
    );
  });

  it("cada tema muestra su respuesta y el acceso a la pantalla que lo resuelve", async () => {
    const user = openApp("#/ayuda");
    expect(screen.getByRole("link", { name: "Ver mi sesión" })).toHaveAttribute(
      "href",
      "#/sesiones",
    );
    expect(screen.getByText(/10 minutos/)).toBeInTheDocument();

    await user.click(button("Cambiar la fecha"));
    expect(screen.getByText(/24 horas/)).toBeInTheDocument();
    expect(screen.getByText(/primera falta/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Reprogramar" })).toHaveAttribute(
      "href",
      "#/calendario",
    );

    await user.click(button("Falté a mi sesión"));
    expect(screen.getByText(/48 horas/)).toBeInTheDocument();
    expect(screen.getByText(/módulo completo/)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Reponer mi sesión" }),
    ).toHaveAttribute("href", "#/calendario");

    await user.click(button("Mi pago"));
    expect(screen.getByText(/protegido/)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Ver mis sesiones" }),
    ).toHaveAttribute("href", "#/sesiones");

    await user.click(button("Mis pruebas"));
    expect(screen.getByText(/primera sesión/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ir a mi perfil" })).toHaveAttribute(
      "href",
      "#/perfil",
    );

    await user.click(button("Tuve un problema en mi sesión"));
    expect(screen.getByText(/congelado/)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Reportar un problema" }),
    ).toHaveAttribute("href", "#/sesiones");
  });

  it("pide una copia de sus datos desde privacidad", async () => {
    const { archivos, crear } = capturaDescargas();
    const user = openApp("#/privacidad");
    await user.click(button("Pedir una copia de mis datos"));
    expect(crear).toHaveBeenCalledOnce();
    expect(archivos[0].type).toBe("application/json");
    const copia = JSON.parse(await archivos[0].text()) as {
      cuenta: { nombre: string };
    };
    expect(copia.cuenta.nombre).toBe("Ana Rojas");
    expect(loadDataLog()).toEqual([
      expect.objectContaining({ cuenta: ANA, tipo: "descarga" }),
    ]);
    expect(
      screen.getByText(/mis-datos-fsh.json/),
    ).toBeInTheDocument();
  });

  it("acepta los términos nuevos cuando cambia la versión", async () => {
    localStorage.setItem(
      CLAVE_TERMINOS,
      JSON.stringify({
        profesion: "Diseño",
        edad: 34,
        terminos: {
          version: "2020-01-01",
          aceptadosEn: "2020-01-01T00:00:00.000Z",
        },
      }),
    );
    const user = openApp("#/terminos");
    expect(
      screen.getByRole("heading", { name: "Actualizamos nuestros términos" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("El documento completo está en preparación."),
    ).toBeInTheDocument();
    expect(button("Aceptar y continuar")).toBeDisabled();

    await user.click(button("Leer los términos"));
    expect(screen.getByText(/sesiones individuales/)).toBeInTheDocument();

    await user.click(
      screen.getByRole("checkbox", { name: "Leí y acepto los cambios" }),
    );
    await user.click(button("Aceptar y continuar"));

    expect(cargarPrimerAcceso(ANA)).toMatchObject({
      profesion: "Diseño",
      edad: 34,
      terminos: {
        version: VERSION_TERMINOS,
        aceptadosEn: "2026-10-01T15:00:00.000Z",
      },
    });
    expect(
      screen.getByRole("heading", { name: /^Hola, Ana/ }),
    ).toBeInTheDocument();
  });
});
