/**
 * Ficha del builder. Cada prueba lleva el ID de su caso.
 * Corre contra el servidor en memoria.
 */
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { crearEntorno, type Entorno } from "../../../pruebas/entorno.ts";
import {
  crearInscripcion,
  crearModuloPublicado,
  crearPago,
  crearPersona,
  crearProfesional,
  crearSesion,
} from "../../../pruebas/semillas.ts";
import type { Db } from "../../../servidor/comun/db.ts";
import type { Identidad } from "../../../servidor/comun/tipos.ts";
import type {
  Inscripcion,
  Persona,
  Profesional as DatosProfesional,
} from "../../../servidor/comun/tablas.ts";
import { crearPedir } from "../../panel/usarDatos";
import { dibujarPagina } from "../../panel/prueba";
import Profesional from "../Profesional";
import Builder from "./builder";

const AHORA = "2026-12-17T12:00:00.000Z";

let entorno: Entorno;
let db: Db;
let profesional: DatosProfesional;

beforeEach(async () => {
  entorno = await crearEntorno({ ahora: AHORA });
  db = entorno.contexto.db;
  profesional = await crearProfesional(db, { nombre: "Profesional 1" });
});

afterEach(async () => {
  window.history.replaceState(null, "", "/");
  vi.unstubAllEnvs();
  await entorno.cerrar();
});

function identidadDe(quien: DatosProfesional): Identidad {
  return {
    id: quien.persona_id ?? "",
    correo: quien.correo,
    rol: "profesional",
    profesionalId: quien.id,
  };
}

const prof = () => entorno.como(identidadDe(profesional));

async function inscribir(
  persona: Persona,
  nombre: string,
  sesiones: number,
  cambios: Partial<Inscripcion> = {},
) {
  const version = await crearModuloPublicado(db, profesional.id, {
    nombre,
    sesiones,
  });
  return crearInscripcion(db, persona.id, version.id, cambios);
}

async function sesionPagada(
  inscripcion: Inscripcion,
  cambios: Parameters<typeof crearSesion>[3] = {},
  pago: Parameters<typeof crearPago>[2] = {},
) {
  const sesion = await crearSesion(db, inscripcion, profesional.id, cambios);
  await crearPago(db, sesion, pago);
  return sesion;
}

function renderProfesional() {
  return render(
    <Profesional
      configurado
      cuenta={{
        sesion: { correo: profesional.correo, rol: "profesional" },
        pedir: crearPedir(prof().atender, "https://app.ejemplo.com"),
        ingresar: () => {},
        salir: () => {},
      }}
    />,
  );
}

async function fichaDe(persona: Persona) {
  await dibujarPagina(Builder, { entorno: prof(), parametro: persona.id });
}

describe("Psicóloga 8. Detalle de la sesión y perfil del alumno", () => {
  it("CP-M-32: ir al perfil del alumno abre su ficha y permite volver al calendario", async () => {
    const user = userEvent.setup();
    const persona = await crearPersona(db, { nombre: "Builder Ejemplo" });
    const otra = await crearPersona(db, {
      nombre: "Otra Persona",
      profesion: "Diseño",
    });
    const suya = await inscribir(persona, "Regulación de metas", 5);
    const sesion = await sesionPagada(suya, {
      numero: 3,
      estado: "reservada",
      inicia_en: new Date("2026-12-18T15:00:00Z"),
    });
    const ajena = await inscribir(otra, "Otro módulo", 5);
    await sesionPagada(ajena, {
      estado: "reservada",
      inicia_en: new Date("2026-12-18T18:00:00Z"),
    });

    window.history.replaceState(null, "", `/profesional/sesion/${sesion.id}`);
    renderProfesional();

    expect(await screen.findByText("Builder Ejemplo")).toBeInTheDocument();
    expect(screen.queryByText("Otra Persona")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Ver su perfil" }));

    expect(
      await screen.findByRole("heading", { level: 2, name: "Builder Ejemplo" }),
    ).toBeInTheDocument();
    expect(window.location.pathname).toBe(`/profesional/builder/${persona.id}`);
    expect(screen.queryByText("Otra Persona")).not.toBeInTheDocument();
    expect(screen.queryByText("Diseño")).not.toBeInTheDocument();
    expect(screen.queryByText(persona.correo!)).not.toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: "Volver al calendario" }));
    expect(
      await screen.findByRole("heading", { level: 1, name: "Calendario" }),
    ).toBeInTheDocument();
    expect(await screen.findByRole("grid")).toBeInTheDocument();
  });

  it("CP-M-33: el perfil muestra nombre, profesión, edad, módulo actual y módulos pasados", async () => {
    const persona = await crearPersona(db, {
      nombre: "Builder Ejemplo",
      profesion: "Desarrollo de software",
      edad: 29,
    });
    const actual = await inscribir(persona, "Regulación de metas", 5, {
      creada_en: new Date("2026-12-01T12:00:00Z"),
    });
    await sesionPagada(actual, {
      numero: 1,
      estado: "confirmada",
      inicia_en: new Date("2026-12-07T15:00:00Z"),
      confirmada_en: new Date("2026-12-07T16:00:00Z"),
    });
    await sesionPagada(
      actual,
      {
        numero: 2,
        estado: "sin_respuesta",
        inicia_en: new Date("2026-12-08T15:00:00Z"),
      },
      { estado: "liberado" },
    );

    const media = await inscribir(persona, "Módulo a medias", 4, {
      creada_en: new Date("2026-11-01T12:00:00Z"),
    });
    await sesionPagada(media, {
      numero: 1,
      estado: "confirmada",
      inicia_en: new Date("2026-11-02T15:00:00Z"),
      confirmada_en: new Date("2026-11-02T16:00:00Z"),
    });

    const dejado = await inscribir(persona, "Módulo dejado", 5, {
      estado: "abandonado",
      faltas: 2,
      creada_en: new Date("2026-06-01T12:00:00Z"),
    });
    await sesionPagada(
      dejado,
      {
        estado: "perdida",
        inicia_en: new Date("2026-06-02T15:00:00Z"),
        falta_en: new Date("2026-12-12T16:00:00Z"),
      },
      { estado: "liberado" },
    );

    const ejemplo = await inscribir(persona, "Módulo de ejemplo", 3, {
      estado: "terminado",
      creada_en: new Date("2026-01-01T12:00:00Z"),
    });
    await sesionPagada(
      ejemplo,
      {
        numero: 3,
        estado: "confirmada",
        inicia_en: new Date("2026-03-02T15:00:00Z"),
        confirmada_en: new Date("2026-12-10T16:00:00Z"),
      },
      { estado: "liberado" },
    );

    await fichaDe(persona);

    expect(
      await screen.findByRole("heading", { level: 2, name: "Builder Ejemplo" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Profesión").nextElementSibling).toHaveTextContent(
      "Desarrollo de software",
    );
    expect(screen.getByText("Edad").nextElementSibling).toHaveTextContent(
      "29 años",
    );
    expect(
      screen.getByRole("heading", { level: 3, name: "Regulación de metas" }),
    ).toBeInTheDocument();
    expect(screen.getByText("2 de 5 sesiones completadas")).toBeInTheDocument();
    expect(
      screen.getByRole("listitem", { name: "Sesión 1, completada" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("listitem", { name: "Sesión 2, completada" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("listitem", { name: "Sesión 3, pendiente" }),
    ).toBeInTheDocument();

    const pasados = screen.getByRole("list", { name: "Módulos pasados" });
    const items = within(pasados).getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("Módulo a medias");
    expect(items[0]).toHaveTextContent("Sin completar");
    expect(items[1]).toHaveTextContent("Módulo dejado");
    expect(items[1]).toHaveTextContent("Abandonado");
    expect(items[1]).toHaveTextContent("Faltó 2 veces · 12 de diciembre de 2026");
    expect(items[2]).toHaveTextContent("Módulo de ejemplo");
    expect(items[2]).toHaveTextContent("Completado");
    expect(items[2]).toHaveTextContent(
      "3 sesiones · terminó en 10 de diciembre de 2026",
    );
    expect(screen.queryByText(persona.correo!)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "sitio de pacientes" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("note")).toHaveTextContent("sitio de pacientes");
  });

  it("CP-M-34: los datos vacíos dicen Sin completar o Ninguno todavía", async () => {
    const persona = await crearPersona(db, {
      nombre: "Builder Ejemplo",
      profesion: null,
      edad: null,
    });
    const actual = await inscribir(persona, "Regulación de metas", 5);
    await sesionPagada(actual, {
      estado: "reservada",
      inicia_en: new Date("2026-12-18T15:00:00Z"),
    });

    await fichaDe(persona);

    expect(
      await screen.findByRole("heading", { level: 2, name: "Builder Ejemplo" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Profesión").nextElementSibling).toHaveTextContent(
      "Sin completar",
    );
    expect(screen.getByText("Edad").nextElementSibling).toHaveTextContent(
      "Sin completar",
    );
    const pasados = screen.getByRole("region", { name: "Módulos pasados" });
    expect(pasados).toHaveTextContent("Ninguno todavía.");
    expect(pasados.textContent?.trim()).not.toBe("");
    expect(
      within(pasados).queryByRole("list"),
    ).not.toBeInTheDocument();
    for (const etiqueta of ["Profesión", "Edad"]) {
      expect(screen.getByText(etiqueta).nextElementSibling?.textContent?.trim()).not.toBe(
        "",
      );
    }
  });

  it("muestra el enlace al sitio de pacientes solo si está configurado", async () => {
    vi.stubEnv("FSH_URL_PACIENTES", "https://pacientes.ejemplo.com");
    const persona = await crearPersona(db);
    const actual = await inscribir(persona, "Regulación de metas", 5);
    await sesionPagada(actual, {
      estado: "reservada",
      inicia_en: new Date("2026-12-18T15:00:00Z"),
    });

    await fichaDe(persona);

    const enlace = await screen.findByRole("link", { name: "sitio de pacientes" });
    expect(enlace).toHaveAttribute("href", "https://pacientes.ejemplo.com");
  });
});
