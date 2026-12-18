import { fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { crearEntorno, type Entorno } from "../../../pruebas/entorno.ts";
import {
  crearInscripcion,
  crearModuloPublicado,
  crearPago,
  crearPersona,
  crearProfesional,
  crearSesion,
} from "../../../pruebas/semillas.ts";
import type { Identidad } from "../../../servidor/comun/tipos.ts";
import { dibujarPagina } from "../../panel/prueba";
import Metricas from "./metricas";

const ADMIN: Identidad = {
  id: "00000000-0000-4000-8000-0000000000a1",
  correo: "admin@ejemplo.com",
  rol: "administracion",
};

const TARJETAS = [
  "Profesionales activas",
  "Sesiones dadas",
  "Builders registrados",
  "Terminaron el check",
  "Builders inscritos",
  "Tomando un módulo",
  "Faltas de builders",
  "Módulos abandonados",
  "Certificados emitidos",
];

let entorno: Entorno;

beforeEach(async () => {
  entorno = await crearEntorno({ identidad: ADMIN });
});

afterEach(() => entorno.cerrar());

function tarjeta(nombre: string) {
  const titulo = screen.getByRole("heading", { name: nombre });
  const caja = titulo.closest("article");
  if (!caja) throw new Error(`Sin tarjeta: ${nombre}`);
  return caja;
}

describe("Métricas", () => {
  it("sin datos muestra ceros", async () => {
    await dibujarPagina(Metricas, { entorno });

    expect(
      await screen.findByRole("heading", { name: "Profesionales activas" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Todo" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "Este mes" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "7 días" })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Personalizado" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Hora de Bolivia/)).toBeInTheDocument();

    for (const nombre of TARJETAS) {
      expect(within(tarjeta(nombre)).getByText("0")).toBeInTheDocument();
    }
    expect(within(tarjeta("Bolivianos (Bs)")).getAllByText("0 Bs")).toHaveLength(
      2,
    );
    expect(
      within(tarjeta("Pesos argentinos (ARS)")).getAllByText("0 ARS"),
    ).toHaveLength(2);
    expect(
      screen.getByText("Las monedas nunca se suman entre sí."),
    ).toBeInTheDocument();
  });

  it("cambiar el rango actualiza las cifras", async () => {
    const db = entorno.contexto.db;
    const profesional = await crearProfesional(db);
    const version = await crearModuloPublicado(db, profesional.id);
    const persona = await crearPersona(db);
    const inscripcion = await crearInscripcion(db, persona.id, version.id);
    const octubre = await crearSesion(db, inscripcion, profesional.id, {
      numero: 1,
      estado: "confirmada",
      inicia_en: new Date("2026-10-06T15:00:00.000Z"),
      iniciada_en: new Date("2026-10-06T15:00:00.000Z"),
      confirmada_en: new Date("2026-10-06T16:00:00.000Z"),
    });
    await crearPago(db, octubre, {
      estado: "protegido",
      monto: 10_000,
      creado_en: new Date("2026-10-15T16:00:00.000Z"),
    });
    const noviembre = await crearSesion(db, inscripcion, profesional.id, {
      numero: 2,
      estado: "confirmada",
      inicia_en: new Date("2026-11-06T15:00:00.000Z"),
      iniciada_en: new Date("2026-11-06T15:00:00.000Z"),
      confirmada_en: new Date("2026-11-06T16:00:00.000Z"),
    });
    await crearPago(db, noviembre, {
      estado: "protegido",
      monto: 5_000,
      creado_en: new Date("2026-11-15T16:00:00.000Z"),
    });

    await dibujarPagina(Metricas, { entorno });
    const todas = await screen.findByRole("article", { name: /Sesiones dadas/ });
    expect(await within(todas).findByText("2")).toBeInTheDocument();
    expect(
      within(tarjeta("Bolivianos (Bs)")).getByText("150 Bs"),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Personalizado" }));
    fireEvent.change(screen.getByLabelText("Desde"), {
      target: { value: "2026-10-01" },
    });
    fireEvent.change(screen.getByLabelText("Hasta"), {
      target: { value: "2026-10-31" },
    });

    const sesiones = (
      await screen.findByRole("heading", { name: "Sesiones dadas" })
    ).closest("article");
    expect(sesiones).not.toBeNull();
    expect(await within(sesiones!).findByText("1")).toBeInTheDocument();
    expect(
      within(tarjeta("Bolivianos (Bs)")).getByText("100 Bs"),
    ).toBeInTheDocument();
    expect(within(tarjeta("Bolivianos (Bs)")).queryByText("150 Bs")).toBeNull();
  });
});
