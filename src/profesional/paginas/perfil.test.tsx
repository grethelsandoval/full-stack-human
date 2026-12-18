import { exportPKCS8, generateKeyPair } from "jose";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VARIABLE_PRIVADA } from "../../../compartido/pase.ts";
import { crearEntorno, type Entorno } from "../../../pruebas/entorno.ts";
import {
  crearModuloPublicado,
  crearProfesional,
} from "../../../pruebas/semillas.ts";
import type { Identidad } from "../../../servidor/comun/tipos.ts";
import { dibujarPagina } from "../../panel/prueba";
import Perfil from "./perfil";

const PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const BIO_NUEVA =
  "Acompaño a personas que trabajan en tecnología. Texto de ejemplo.";

let entorno: Entorno;
let moduloId: string;

function png() {
  const binario = atob(PNG);
  const bytes = Uint8Array.from(binario, (letra) => letra.charCodeAt(0));
  return new File([bytes], "nueva.png", { type: "image/png" });
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

beforeEach(async () => {
  const base = await crearEntorno();
  const profesional = await crearProfesional(base.contexto.db, {
    nombre: "Profesional 1",
    biografia: "Biografía inicial de ejemplo.",
    idiomas: ["Español"],
    foto: "profesionales/foto-1.jpg",
    zona: "America/La_Paz",
    sala_meet: "https://meet.google.com/abc-defg-hij",
  });
  moduloId = (await crearModuloPublicado(base.contexto.db, profesional.id))
    .modulo_id;
  const identidad: Identidad = {
    id: profesional.persona_id!,
    correo: profesional.correo,
    rol: "profesional",
    profesionalId: profesional.id,
  };
  entorno = base.como(identidad);
});

describe("perfil de la profesional", () => {
  it("muestra la zona y la sala, y omite la matrícula", async () => {
    await dibujarPagina(Perfil, { entorno });
    expect(
      await screen.findByRole("heading", { name: "Profesional 1" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Zona horaria")).toBeInTheDocument();
    expect(screen.getByText("America/La_Paz")).toBeInTheDocument();
    expect(screen.getByText("Sala de Meet")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "https://meet.google.com/abc-defg-hij" }),
    ).toHaveAttribute("href", "https://meet.google.com/abc-defg-hij");
    expect(screen.queryByText(/matrícula/i)).not.toBeInTheDocument();
  });

  it("CP-M-12: al cambiar sus datos se guardan y el alumno ve los nuevos", async () => {
    await dibujarPagina(Perfil, { entorno });
    await screen.findByRole("heading", { name: "Profesional 1" });
    await userEvent.click(screen.getByRole("button", { name: "Editar" }));

    const nombre = screen.getByLabelText("Nombre que verán tus builders");
    await userEvent.clear(nombre);
    await userEvent.type(nombre, "Profesional Editada");
    const bio = screen.getByLabelText("Biografía");
    await userEvent.clear(bio);
    await userEvent.type(bio, BIO_NUEVA);
    await userEvent.click(screen.getByRole("button", { name: "Inglés" }));
    await userEvent.upload(screen.getByLabelText("Tu foto"), png());
    await userEvent.click(
      screen.getByRole("button", { name: "Guardar mi perfil" }),
    );

    expect(
      await screen.findByRole("heading", { name: "Profesional Editada" }),
    ).toBeInTheDocument();
    expect(screen.getByText(BIO_NUEVA)).toBeInTheDocument();
    expect(await screen.findByText("Guardamos tu perfil.")).toBeInTheDocument();

    const catalogo = await entorno
      .como(null)
      .pedir("GET", `/api/catalogo/${moduloId}`);
    expect(catalogo.estado).toBe(200);
    expect(catalogo.cuerpo.profesional).toMatchObject({
      nombre: "Profesional Editada",
      biografia: BIO_NUEVA,
      idiomas: ["Español", "Inglés"],
    });
    expect(catalogo.cuerpo.profesional.foto).toMatch(/\.png$/);
    expect(catalogo.cuerpo.profesional.foto).not.toBe(
      "profesionales/foto-1.jpg",
    );

    await waitFor(() =>
      expect(
        screen.getByRole("img", { name: "Profesional Editada" }),
      ).toHaveAttribute("src", expect.stringMatching(/^https:\/\//)),
    );
  });

  it("«Abrir el sitio de pacientes» pide el pase y lo abre en el fragmento", async () => {
    const par = await generateKeyPair("ES256", { extractable: true });
    vi.stubEnv(VARIABLE_PRIVADA, await exportPKCS8(par.privateKey));
    vi.stubEnv("URL_PACIENTES", "https://pacientes.ejemplo.com/sitio");
    const abrir = vi.spyOn(window, "open").mockReturnValue(null);

    await dibujarPagina(Perfil, { entorno });
    await userEvent.click(
      await screen.findByRole("button", {
        name: "Abrir el sitio de pacientes",
      }),
    );

    await waitFor(() => expect(abrir).toHaveBeenCalledTimes(1));
    const destino = new URL(String(abrir.mock.calls[0][0]));
    expect(destino.origin + destino.pathname).toBe(
      "https://pacientes.ejemplo.com/sitio",
    );
    expect(destino.searchParams.has("pase")).toBe(false);
    expect(destino.hash).toMatch(/^#pase=\S+/);
    expect(String(abrir.mock.calls[0][0])).not.toContain("?pase=");
  });

  it("si el servidor responde 503 muestra «Disponible pronto» y no abre nada", async () => {
    vi.stubEnv("URL_PACIENTES", "");
    const abrir = vi.spyOn(window, "open").mockReturnValue(null);
    await dibujarPagina(Perfil, { entorno });
    await userEvent.click(
      await screen.findByRole("button", {
        name: "Abrir el sitio de pacientes",
      }),
    );
    expect(await screen.findByText(/Disponible pronto/)).toBeInTheDocument();
    expect(abrir).not.toHaveBeenCalled();
  });
});
