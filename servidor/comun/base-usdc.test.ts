// La migración 0011 sobre las anteriores, y los campos que la pasarela guarda.
import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { crearEntorno } from "../../pruebas/entorno.ts";
import {
  crearPago,
  crearPersona,
  crearSesion,
  sembrar,
} from "../../pruebas/semillas.ts";
import { pasarelaSimulada } from "./conectores.ts";
import type { Db } from "./db.ts";

const CHECK = "23514";
const UNICO = "23505";
const AHORA = new Date("2026-12-18T00:00:00Z");

let db: Db;

/** Código de error de Postgres con que falla la promesa. */
async function codigoDeError(promesa: Promise<unknown>) {
  try {
    await promesa;
  } catch (error) {
    return (error as { code?: string }).code;
  }
  throw new Error("Se esperaba que la base lo rechazara.");
}

describe("migración 0011", () => {
  beforeEach(async () => {
    const entorno = await crearEntorno({ base: "app" });
    db = entorno.contexto.db;
    return () => entorno.cerrar();
  });

  it("se aplica después de las anteriores", async () => {
    const archivos = readdirSync(resolve("supabase/app/migrations"))
      .filter((archivo) => archivo.endsWith(".sql"))
      .sort();
    const esta = "0011_pollar_usdc.sql";
    expect(archivos).toContain("0001_base.sql");
    expect(archivos).toContain("0010_empresas.sql");
    expect(archivos.indexOf("0001_base.sql")).toBeLessThan(
      archivos.indexOf(esta),
    );
    expect(archivos.indexOf("0010_empresas.sql")).toBeLessThan(
      archivos.indexOf(esta),
    );

    const tablas = await db.consultar<{ tabla: string }>(
      `select table_name as tabla from information_schema.tables
       where table_schema = 'public'
         and table_name in ('pagos', 'empresas', 'cuentas_pollar')
       order by 1`,
    );
    expect(tablas.map((fila) => fila.tabla)).toEqual([
      "cuentas_pollar",
      "empresas",
      "pagos",
    ]);
    const columnas = await db.consultar<{ tabla: string; columna: string }>(
      `select table_name as tabla, column_name as columna
       from information_schema.columns
       where (table_name = 'pagos' and column_name = 'escrow')
          or (table_name = 'ajustes' and column_name = 'comision_usdc_pct')
       order by 1`,
    );
    expect(columnas).toEqual([
      { tabla: "ajustes", columna: "comision_usdc_pct" },
      { tabla: "pagos", columna: "escrow" },
    ]);
  });

  it("guarda un pago en USDC y rechaza una moneda EUR", async () => {
    const { profesional, inscripcion } = await sembrar(db);
    const sesion = await crearSesion(db, inscripcion, profesional.id);
    const pago = await crearPago(db, sesion, { moneda: "USDC", monto: 300 });
    expect(pago.moneda).toBe("USDC");
    expect(pago.escrow).toBeNull();

    expect(
      await codigoDeError(
        crearPago(db, sesion, { moneda: "EUR" as never, clave: "pago-eur" }),
      ),
    ).toBe(CHECK);

    await db.consultar(
      "insert into precios (moneda, monto) values ('USDC', 300)",
    );
    expect(
      await codigoDeError(
        db.consultar("insert into precios (moneda, monto) values ('EUR', 300)"),
      ),
    ).toBe(CHECK);

    await db.consultar(
      `insert into liberaciones
         (pago_id, sesion_id, monto, moneda, pago_profesional_bs, motivo, creada_en)
       values ($1, $2, 300, 'USDC', 0, 'confirmada', $3)`,
      [pago.id, sesion.id, AHORA],
    );
  });

  it("no admite dos cuentas de Pollar para la misma persona", async () => {
    const persona = await crearPersona(db);
    await db.consultar(
      `insert into cuentas_pollar (pollar_id, persona_id, billetera, actualizada_en)
       values ($1, $2, null, $3)`,
      ["pollar-1", persona.id, AHORA],
    );
    expect(
      await codigoDeError(
        db.consultar(
          `insert into cuentas_pollar (pollar_id, persona_id, actualizada_en)
           values ($1, $2, $3)`,
          ["pollar-2", persona.id, AHORA],
        ),
      ),
    ).toBe(UNICO);
  });

  it("rechaza una comisión USDC de 100 o negativa", async () => {
    expect(
      await codigoDeError(
        db.consultar("insert into ajustes (comision_usdc_pct) values (100)"),
      ),
    ).toBe(CHECK);
    expect(
      await codigoDeError(
        db.consultar("insert into ajustes (comision_usdc_pct) values (-1)"),
      ),
    ).toBe(CHECK);
    await db.consultar("insert into ajustes (comision_usdc_pct) values (0)");
  });
});

describe("pasarela simulada", () => {
  it("devuelve firmar cuando se le programa una operación pendiente", async () => {
    const pasarela = pasarelaSimulada();
    pasarela.programar("pendiente");
    const operacion = await pasarela.cobrar({
      clave: "cobro-usdc-1",
      monto: 300,
      moneda: "USDC",
      pagador: "GBUILDER",
      destino: "GPROFESIONAL",
      comisionPct: 2.5,
    });

    expect(operacion.estado).toBe("pendiente");
    expect(operacion.firmar?.red).toBe("testnet");
    expect(operacion.firmar?.xdr).toEqual(expect.any(String));
    expect(operacion.firmar?.xdr.length).toBeGreaterThan(0);
    expect(pasarela.operaciones[0]).toMatchObject({
      pagador: "GBUILDER",
      destino: "GPROFESIONAL",
      comisionPct: 2.5,
      estado: "pendiente",
    });
    expect(await pasarela.consultar("cobro-usdc-1")).toEqual(operacion);

    await expect(
      pasarela.cobrar({
        clave: "cobro-usdc-1",
        monto: 300,
        moneda: "USDC",
        pagador: "GBUILDER",
        destino: "OTRA",
        comisionPct: 2.5,
      }),
    ).rejects.toThrow(/clave/);

    const hecha = await pasarelaSimulada().cobrar({
      clave: "cobro-bob",
      monto: 100,
      moneda: "BOB",
    });
    expect(hecha).toEqual({ id: "sim_cobro-bob", estado: "hecha" });
    expect(hecha.firmar).toBeUndefined();
  });
});
