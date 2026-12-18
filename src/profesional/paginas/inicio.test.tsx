/**
 * Inicio de la profesional: la semana apilada por día.
 * Corre contra el servidor en memoria.
 */
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fechaLarga } from "../../dominio/avisos";
import { enZona } from "../../dominio/horarios";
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
import { dibujarPagina } from "../../panel/prueba";
import Inicio from "./inicio";

// Jueves 17 de diciembre de 2026, 8:00 en La Paz (UTC−4).
const AHORA = "2026-12-17T12:00:00.000Z";
const LUNES_10 = "2026-12-14T14:00:00.000Z";
const JUEVES_12 = "2026-12-17T16:00:00.000Z";
const VIERNES_15 = "2026-12-18T19:00:00.000Z";

const DIAS = [
  "Lunes 14",
  "Martes 15",
  "Miércoles 16",
  "Jueves 17 · hoy",
  "Viernes 18",
];

let entorno: Entorno;
let db: Db;
let profesional: DatosProfesional;
let inscripcion: Inscripcion;
let persona: Persona;
let prof: Entorno;

beforeEach(async () => {
  entorno = await crearEntorno({ ahora: AHORA });
  db = entorno.contexto.db;
  profesional = await crearProfesional(db, {
    nombre: "Profesional 1",
    zona: "America/La_Paz",
  });
  const version = await crearModuloPublicado(db, profesional.id, {
    nombre: "Regulación de metas",
    sesiones: 5,
  });
  persona = await crearPersona(db, { nombre: "Builder Ejemplo" });
  inscripcion = await crearInscripcion(db, persona.id, version.id);
  prof = entorno.como(identidadDe(profesional));
});

afterEach(async () => {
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

async function programar(
  iniciaEn: string,
  deQuien: Inscripcion = inscripcion,
  numero = 1,
) {
  const sesion = await crearSesion(db, deQuien, profesional.id, {
    numero,
    inicia_en: new Date(iniciaEn),
    estado: "reservada",
  });
  await crearPago(db, sesion);
  return sesion;
}

function panelDe(nombre: string) {
  const boton = screen.getByRole("button", { name: nombre });
  const id = boton.getAttribute("aria-controls");
  const panel = id ? document.getElementById(id) : null;
  if (!panel) throw new Error(`Sin panel para ${nombre}`);
  return panel;
}

async function abrirInicio() {
  const vista = await dibujarPagina(Inicio, { entorno: prof });
  await screen.findByRole("button", { name: "Jueves 17 · hoy" });
  return vista;
}

describe("Psicóloga 5. Inicio: sesiones de la semana", () => {
  it("CP-M-16: ve la semana apilada por día, con el de hoy abierto", async () => {
    const user = userEvent.setup();
    await programar(LUNES_10, inscripcion, 1);
    await programar(JUEVES_12, inscripcion, 2);

    await abrirInicio();

    const botones = DIAS.map((nombre) => screen.getByRole("button", { name: nombre }));
    for (let i = 1; i < botones.length; i += 1) {
      expect(
        botones[i - 1].compareDocumentPosition(botones[i]) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
    expect(botones[3]).toHaveAttribute("aria-expanded", "true");
    expect(botones[0]).toHaveAttribute("aria-expanded", "false");

    const hoy = panelDe("Jueves 17 · hoy");
    expect(hoy).not.toHaveAttribute("hidden");
    expect(hoy).toHaveTextContent("Tu hora 12:00");
    expect(hoy).toHaveTextContent("Builder Ejemplo");
    expect(hoy).toHaveTextContent("Regulación de metas");
    expect(hoy).not.toHaveTextContent("Tu hora 10:00");

    expect(panelDe("Lunes 14")).toHaveAttribute("hidden");
    await user.click(botones[0]);
    expect(botones[0]).toHaveAttribute("aria-expanded", "true");
    const lunes = panelDe("Lunes 14");
    expect(lunes).not.toHaveAttribute("hidden");
    expect(lunes).toHaveTextContent("Tu hora 10:00");
    expect(panelDe("Jueves 17 · hoy")).toHaveTextContent("Tu hora 12:00");
  });

  it("CP-M-17: un día sin sesiones lo dice, y puede mirar los otros", async () => {
    const user = userEvent.setup();
    await programar(VIERNES_15);

    await abrirInicio();

    const hoy = panelDe("Jueves 17 · hoy");
    expect(hoy).not.toHaveAttribute("hidden");
    expect(hoy).toHaveTextContent("Este día no tienes sesiones.");
    expect(panelDe("Viernes 18")).toHaveAttribute("hidden");

    await user.click(screen.getByRole("button", { name: "Viernes 18" }));
    const viernes = panelDe("Viernes 18");
    expect(viernes).not.toHaveAttribute("hidden");
    expect(viernes).toHaveTextContent("Builder Ejemplo");
    expect(viernes).toHaveTextContent("Tu hora 15:00");
    expect(hoy).toHaveTextContent("Este día no tienes sesiones.");
  });

  it("CP-M-18: la hora está en su zona y es el mismo instante que la del alumno", async () => {
    await db.consultar("update personas set zona = $2 where id = $1", [
      persona.id,
      "America/Mexico_City",
    ]);
    const instante = new Date(JUEVES_12);
    const deElla = enZona(instante, "America/La_Paz").hora;
    const delAlumno = enZona(instante, "America/Mexico_City").hora;
    expect(deElla).toBe("12:00");
    expect(delAlumno).toBe("10:00");
    expect(fechaLarga(instante, "America/La_Paz")).toContain(deElla);

    await programar(JUEVES_12);
    await abrirInicio();

    const hoy = panelDe("Jueves 17 · hoy");
    expect(hoy).toHaveTextContent(`Tu hora ${deElla}`);
    expect(hoy).toHaveTextContent(`Hora del alumno ${delAlumno}`);
    expect(hoy).not.toHaveTextContent(`Tu hora ${delAlumno}`);
  });
});
