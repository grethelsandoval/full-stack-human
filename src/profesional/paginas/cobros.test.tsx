/**
 * Mis cobros. Cada prueba corre contra el servidor en memoria.
 */
import { screen } from "@testing-library/react";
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
import type { Db } from "../../../servidor/comun/db.ts";
import type { Identidad } from "../../../servidor/comun/tipos.ts";
import type {
  Inscripcion,
  Pago,
  Profesional as DatosProfesional,
  Sesion,
} from "../../../servidor/comun/tablas.ts";
import { dibujarPagina } from "../../panel/prueba";
import Cobros from "./cobros";

const AHORA = "2026-12-17T15:00:00.000Z";

let entorno: Entorno;
let db: Db;
let profesional: DatosProfesional;

beforeEach(async () => {
  entorno = await crearEntorno({ ahora: AHORA });
  db = entorno.contexto.db;
  profesional = await crearProfesional(db, { nombre: "Profesional 1" });
});

afterEach(() => entorno.cerrar());

function identidadDe(quien: DatosProfesional): Identidad {
  return {
    id: quien.persona_id ?? "",
    correo: quien.correo,
    rol: "profesional",
    profesionalId: quien.id,
  };
}

async function inscribir(duena: DatosProfesional, nombre: string) {
  const alumna = await crearPersona(db, { nombre: "Builder Ejemplo" });
  const version = await crearModuloPublicado(db, duena.id, { nombre });
  return crearInscripcion(db, alumna.id, version.id);
}

async function sesionPagada(
  inscripcion: Inscripcion,
  duena: DatosProfesional,
  inicia: string,
  pago: Partial<Pago> = {},
  sesion: Partial<Sesion> = {},
) {
  const fila = await crearSesion(db, inscripcion, duena.id, {
    inicia_en: new Date(inicia),
    estado: "confirmada",
    ...sesion,
  });
  const cobro = await crearPago(db, fila, pago);
  return { fila, cobro };
}

async function liberar(pago: Pago, sesion: Sesion, motivo: string) {
  await db.consultar(
    `insert into liberaciones (
       pago_id, sesion_id, monto, moneda, pago_profesional_bs, motivo,
       estado, creada_en, liberada_en
     ) values ($1, $2, $3, $4, $5, $6, 'liberada', $7, $7)`,
    [
      pago.id,
      sesion.id,
      pago.monto,
      pago.moneda,
      pago.pago_profesional_bs,
      motivo,
      new Date(AHORA),
    ],
  );
}

async function ver() {
  await dibujarPagina(Cobros, { entorno: entorno.como(identidadDe(profesional)) });
}

describe("Mis cobros", () => {
  it("sin movimientos muestra «Aún no tienes saldo» y no ve cobros de otra profesional", async () => {
    const otra = await crearProfesional(db, { nombre: "Profesional 2" });
    const ajena = await inscribir(otra, "Módulo ajeno");
    const { fila, cobro } = await sesionPagada(ajena, otra, "2026-12-12T15:00:00.000Z", {
      pago_profesional_bs: 50_000,
      estado: "liberado",
      moneda: "ARS",
      monto: 9_876_500,
    });
    await liberar(cobro, fila, "confirmada:1");

    await ver();

    expect(
      await screen.findByRole("heading", { name: "Aún no tienes saldo" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Cuando se libere el pago de tu primera sesión, aparece aquí.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Poner mis horarios" }),
    ).toHaveAttribute("href", "/profesional/calendario");
    expect(screen.queryByText("Módulo ajeno")).not.toBeInTheDocument();
    expect(screen.queryByText("500 Bs")).not.toBeInTheDocument();
    expect(screen.queryByText(/ARS/)).not.toBeInTheDocument();
    expect(screen.queryByText("9876500")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /retirar/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /retirar/i })).not.toBeInTheDocument();
  });

  it("muestra su saldo en bolivianos y no el pago del builder ni el de otra profesional", async () => {
    await db.consultar(
      `insert into ajustes (pago_profesional_bs, actualizado_en) values ($1, $2)`,
      [7_000, new Date(AHORA)],
    );
    const suya = await inscribir(profesional, "Regulación de metas");
    const liberada = await sesionPagada(
      suya,
      profesional,
      "2026-12-10T15:00:00.000Z",
      {
        moneda: "ARS",
        monto: 9_876_500,
        pago_profesional_bs: 10_000,
        estado: "liberado",
      },
      { estado: "perdida" },
    );
    await liberar(liberada.cobro, liberada.fila, "sesion_perdida:1");

    const retenida = await inscribir(profesional, "Sesión retenida");
    await sesionPagada(
      retenida,
      profesional,
      "2026-12-11T16:00:00.000Z",
      { pago_profesional_bs: 8_000, estado: "protegido" },
      { estado: "reservada" },
    );

    const enReporte = await inscribir(profesional, "Sesión en reporte");
    const congelada = await sesionPagada(
      enReporte,
      profesional,
      "2026-12-09T16:00:00.000Z",
      { pago_profesional_bs: 4_000, estado: "congelado" },
      { estado: "sin_respuesta" },
    );
    await db.consultar(
      `insert into casos (sesion_id, motivo, abierto_en) values ($1, 'no_se_dio', $2)`,
      [congelada.fila.id, new Date(AHORA)],
    );

    const otra = await crearProfesional(db, { nombre: "Profesional 2" });
    const ajena = await inscribir(otra, "Módulo ajeno");
    const deOtra = await sesionPagada(
      ajena,
      otra,
      "2026-12-12T15:00:00.000Z",
      { pago_profesional_bs: 50_000, estado: "liberado" },
    );
    await liberar(deOtra.cobro, deOtra.fila, "confirmada:1");

    await ver();

    expect(await screen.findByText("Saldo disponible")).toBeInTheDocument();
    expect(screen.getAllByText("100 Bs").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Por liberar").length).toBeGreaterThan(0);
    expect(screen.getAllByText("80 Bs").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Congelado").length).toBeGreaterThan(0);
    expect(screen.getAllByText("40 Bs").length).toBeGreaterThan(0);
    expect(
      screen.getByText(
        "Recibes 70 Bs por cada sesión pagada, sin importar en qué moneda pagó el builder.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("Builder Ejemplo · Regulación de metas")).toBeInTheDocument();
    expect(screen.getByText(/Jueves 10 de diciembre/)).toBeInTheDocument();
    expect(screen.getAllByText(/Sesión 1 de 5/).length).toBeGreaterThan(0);
    expect(screen.getByText("Disponible")).toBeInTheDocument();
    expect(screen.getAllByText("Por liberar").length).toBeGreaterThan(1);
    expect(screen.getAllByText("Congelado").length).toBeGreaterThan(1);
    expect(screen.queryByText("Módulo ajeno")).not.toBeInTheDocument();
    expect(screen.queryByText("500 Bs")).not.toBeInTheDocument();
    expect(screen.queryByText(/ARS/)).not.toBeInTheDocument();
    expect(screen.queryByText("9876500")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /retirar/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /retirar/i })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Aún no tienes saldo" }),
    ).not.toBeInTheDocument();
  });
});
