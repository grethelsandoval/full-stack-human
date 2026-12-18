// USDC entra en su propia columna. Bs y ARS no se mezclan con ella.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { crearEntorno, type Entorno } from "../pruebas/entorno.ts";
import {
  crearInscripcion,
  crearModuloPublicado,
  crearPago,
  crearPersona,
  crearProfesional,
  crearSesion,
} from "../pruebas/semillas.ts";
import type { Db } from "./comun/db.ts";
import type { Identidad } from "./comun/tipos.ts";
import type { Inscripcion, Profesional } from "./comun/tablas.ts";

const ADMIN: Identidad = {
  id: "00000000-0000-4000-8000-0000000000a1",
  correo: "admin@ejemplo.com",
  rol: "administracion",
};

interface Dinero {
  protegido: number;
  liberado: number;
}

interface Cifras {
  dinero: { BOB: Dinero; ARS: Dinero; USDC: Dinero };
}

let entorno: Entorno;
let db: Db;

beforeEach(async () => {
  entorno = await crearEntorno({ identidad: ADMIN });
  db = entorno.contexto.db;
});

afterEach(() => entorno.cerrar());

async function ver() {
  const respuesta = await entorno.pedir("GET", "/api/admin/metricas");
  expect(respuesta.estado).toBe(200);
  return respuesta.cuerpo as Cifras;
}

describe("métricas en USDC", () => {
  it("un pago USDC protegido y otro liberado aparecen en su columna, y Bs y ARS no cambian", async () => {
    const profesional = await crearProfesional(db);
    const version = await crearModuloPublicado(db, profesional.id);
    const persona = await crearPersona(db);
    const inscripcion = await crearInscripcion(db, persona.id, version.id);
    const cita = (numero: number, hora: string) =>
      crearSesion(db, inscripcion, profesional.id, {
        numero,
        inicia_en: new Date(hora),
        estado: "reservada",
      });

    const protegidoBs = await cita(1, "2026-12-01T15:00:00.000Z");
    await crearPago(db, protegidoBs, { estado: "protegido", monto: 10_000 });
    const enPesos = await cita(2, "2026-12-01T18:00:00.000Z");
    await crearPago(db, enPesos, {
      estado: "protegido",
      moneda: "ARS",
      monto: 1_500_000,
    });
    await liberar(
      db,
      inscripcion,
      profesional,
      3,
      "2026-12-02T15:00:00.000Z",
      "BOB",
      8_000,
    );

    const antes = await ver();
    expect(antes.dinero.BOB).toEqual({ protegido: 10_000, liberado: 8_000 });
    expect(antes.dinero.ARS).toEqual({ protegido: 1_500_000, liberado: 0 });

    const protegidoUsdc = await cita(4, "2026-12-03T15:00:00.000Z");
    await crearPago(db, protegidoUsdc, {
      estado: "protegido",
      moneda: "USDC",
      monto: 300,
      pago_profesional_bs: 0,
    });
    await liberar(
      db,
      inscripcion,
      profesional,
      5,
      "2026-12-03T18:00:00.000Z",
      "USDC",
      500,
    );

    const despues = await ver();
    expect(despues.dinero.USDC).toEqual({ protegido: 300, liberado: 500 });
    expect(despues.dinero.BOB).toEqual(antes.dinero.BOB);
    expect(despues.dinero.ARS).toEqual(antes.dinero.ARS);
  });
});

async function liberar(
  db: Db,
  inscripcion: Inscripcion,
  profesional: Profesional,
  numero: number,
  hora: string,
  moneda: "BOB" | "USDC",
  monto: number,
) {
  const sesion = await crearSesion(db, inscripcion, profesional.id, {
    numero,
    inicia_en: new Date(hora),
    estado: "confirmada",
    iniciada_en: new Date(hora),
  });
  const pago = await crearPago(db, sesion, {
    estado: "liberado",
    moneda,
    monto,
    pago_profesional_bs: moneda === "USDC" ? 0 : 5_000,
  });
  const cuando = new Date(hora);
  await db.consultar(
    `insert into liberaciones (
       pago_id, sesion_id, monto, moneda, pago_profesional_bs, motivo,
       estado, creada_en, liberada_en
     ) values ($1, $2, $3, $4, $5, 'confirmada', 'liberada', $6, $6)`,
    [
      pago.id,
      sesion.id,
      monto,
      moneda,
      moneda === "USDC" ? 0 : 5_000,
      cuando,
    ],
  );
}
