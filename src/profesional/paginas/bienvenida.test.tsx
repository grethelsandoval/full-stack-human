import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { crearEntorno, type Entorno } from "../../../pruebas/entorno.ts";
import { crearProfesional } from "../../../pruebas/semillas.ts";
import type { Identidad } from "../../../servidor/comun/tipos.ts";
import { dibujarPagina } from "../../panel/prueba";
import Bienvenida from "./bienvenida";

const PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const FOTO_MALA =
  "Ese archivo no sirve: no es una imagen o pesa demasiado. Elige otro. Lo demás que escribiste sigue aquí.";
const BIO = "Acompaño a builders en sesiones individuales.";

let entorno: Entorno;
let profesionalId: string;

function png(nombre = "retrato.png") {
  const binario = atob(PNG);
  const bytes = Uint8Array.from(binario, (letra) => letra.charCodeAt(0));
  return new File([bytes], nombre, { type: "image/png" });
}

beforeEach(async () => {
  const base = await crearEntorno();
  const profesional = await crearProfesional(base.contexto.db, {
    estado: "invitada",
    nombre: null,
    biografia: null,
    foto: null,
    zona: null,
    sala_meet: null,
    activa_en: null,
  });
  profesionalId = profesional.id;
  const identidad: Identidad = {
    id: profesional.persona_id!,
    correo: profesional.correo,
    rol: "profesional",
    profesionalId: profesional.id,
  };
  entorno = base.como(identidad);
});

async function escribirLoBasico() {
  await userEvent.type(
    screen.getByLabelText("Nombre que verán tus builders"),
    "Profesional 1",
  );
  await userEvent.type(screen.getByLabelText("Biografía"), BIO);
}

describe("bienvenida de la profesional", () => {
  it("CP-M-03: el primer ingreso pide los datos y después va al inicio", async () => {
    const primera = await dibujarPagina(Bienvenida, { entorno });
    expect(
      await screen.findByRole("heading", { name: "Preséntate a tus builders" }),
    ).toBeInTheDocument();
    expect(primera.ir).not.toHaveBeenCalled();
    primera.unmount();

    await entorno.contexto.db.consultar(
      `update profesionales
       set estado = 'activa', nombre = 'Profesional 1', biografia = $2,
           idiomas = '{Español}', foto = 'profesionales/foto.png', activa_en = $3
       where id = $1`,
      [profesionalId, BIO, new Date("2026-12-17T12:00:00Z")],
    );
    const siguiente = await dibujarPagina(Bienvenida, { entorno });
    await waitFor(() => expect(siguiente.ir).toHaveBeenCalledWith(""));
    expect(
      screen.queryByRole("heading", { name: "Preséntate a tus builders" }),
    ).not.toBeInTheDocument();
  });

  it("CP-M-05: al completar sus datos se guardan, siguen al volver y pasa al inicio", async () => {
    const vista = await dibujarPagina(Bienvenida, { entorno });
    await screen.findByRole("heading", { name: "Preséntate a tus builders" });
    await escribirLoBasico();
    await userEvent.click(screen.getByRole("button", { name: "Español" }));
    await userEvent.upload(screen.getByLabelText("Tu foto"), png());
    await userEvent.click(
      screen.getByRole("button", { name: "Guardar mi perfil" }),
    );

    await waitFor(() => expect(vista.ir).toHaveBeenCalledWith(""));
    const guardado = await entorno.pedir("GET", "/api/profesional/perfil");
    expect(guardado.cuerpo).toMatchObject({
      estado: "activa",
      nombre: "Profesional 1",
      biografia: BIO,
      idiomas: ["Español"],
      fotoEstado: "lista",
    });
    expect(guardado.cuerpo.fotoUrl).toMatch(
      /^https:\/\/archivos\.ejemplo\.com\/profesionales\//,
    );

    vista.unmount();
    const alVolver = await dibujarPagina(Bienvenida, { entorno });
    await waitFor(() => expect(alVolver.ir).toHaveBeenCalledWith(""));
    const otraVez = await entorno.pedir("GET", "/api/profesional/perfil");
    expect(otraVez.cuerpo).toMatchObject({
      nombre: "Profesional 1",
      biografia: BIO,
      idiomas: ["Español"],
      fotoEstado: "lista",
    });
  });

  it("CP-M-06: si falta un dato no avanza y no borra lo escrito", async () => {
    const vista = await dibujarPagina(Bienvenida, { entorno });
    await screen.findByRole("heading", { name: "Preséntate a tus builders" });
    await userEvent.click(
      screen.getByRole("button", { name: "Guardar mi perfil" }),
    );

    expect(screen.getByText("Escribe tu nombre.")).toBeInTheDocument();
    expect(
      screen.getByText("Agrega tu foto para que te reconozcan."),
    ).toBeInTheDocument();
    expect(screen.getByText("Cuenta algo sobre ti.")).toBeInTheDocument();
    expect(screen.getByText("Elige al menos un idioma.")).toBeInTheDocument();
    expect(vista.ir).not.toHaveBeenCalled();

    await escribirLoBasico();
    await userEvent.click(
      screen.getByRole("button", { name: "Guardar mi perfil" }),
    );
    expect(screen.queryByText("Escribe tu nombre.")).not.toBeInTheDocument();
    expect(screen.queryByText("Cuenta algo sobre ti.")).not.toBeInTheDocument();
    expect(
      screen.getByText("Agrega tu foto para que te reconozcan."),
    ).toBeInTheDocument();
    expect(screen.getByText("Elige al menos un idioma.")).toBeInTheDocument();
    expect(screen.getByLabelText("Nombre que verán tus builders")).toHaveValue(
      "Profesional 1",
    );
    expect(screen.getByLabelText("Biografía")).toHaveValue(BIO);

    await userEvent.click(screen.getByRole("button", { name: "Español" }));
    await userEvent.click(
      screen.getByRole("button", { name: "Guardar mi perfil" }),
    );
    expect(
      screen.queryByText("Elige al menos un idioma."),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Español" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("Biografía")).toHaveValue(BIO);

    const perfil = await entorno.pedir("GET", "/api/profesional/perfil");
    expect(perfil.cuerpo).toMatchObject({ estado: "invitada", nombre: null });
    expect(vista.ir).not.toHaveBeenCalled();
  });

  it("CP-M-07: una foto que no sirve se explica y lo escrito sigue", async () => {
    const vista = await dibujarPagina(Bienvenida, { entorno });
    await screen.findByRole("heading", { name: "Preséntate a tus builders" });
    await escribirLoBasico();
    await userEvent.click(screen.getByRole("button", { name: "Español" }));

    const foto = screen.getByLabelText("Tu foto");
    await userEvent.upload(
      foto,
      new File(["esto no es una imagen"], "foto.jpg", { type: "image/jpeg" }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Guardar mi perfil" }),
    );
    expect(await screen.findByText(FOTO_MALA)).toBeInTheDocument();
    expect(screen.getByLabelText("Nombre que verán tus builders")).toHaveValue(
      "Profesional 1",
    );
    expect(screen.getByLabelText("Biografía")).toHaveValue(BIO);
    expect(screen.getByRole("button", { name: "Español" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(foto).toBeEnabled();
    expect(vista.ir).not.toHaveBeenCalled();

    await userEvent.upload(
      foto,
      new File([new Uint8Array(5 * 1024 * 1024 + 1)], "grande.png", {
        type: "image/png",
      }),
    );
    expect(screen.getByText(FOTO_MALA)).toBeInTheDocument();
    expect(screen.getByLabelText("Biografía")).toHaveValue(BIO);
    expect(foto).toBeEnabled();

    await userEvent.upload(foto, png("otra.png"));
    expect(screen.queryByText(FOTO_MALA)).not.toBeInTheDocument();
    expect(screen.getByLabelText("Nombre que verán tus builders")).toHaveValue(
      "Profesional 1",
    );
  });
});
