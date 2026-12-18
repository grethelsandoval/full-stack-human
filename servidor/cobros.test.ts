// Saldo de la profesional: solo lectura, en bolivianos, con el monto guardado.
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
import type {
  Inscripcion,
  Pago,
  Persona,
  Profesional,
  Sesion,
} from "./comun/tablas.ts";

const AHORA = new Date("2026-12-17T15:00:00.000Z");

let entorno: Entorno;
let db: Db;
let profesional: Profesional;
let persona: Persona;

beforeEach(async () => {
  entorno = await crearEntorno({ ahora: AHORA });
  db = entorno.contexto.db;
  profesional = await crearProfesional(db, { nombre: "Profesional 1" });
  persona = await crearPersona(db, { nombre: "Builder Ejemplo" });
  await db.consultar(
    `insert into ajustes (pago_profesional_bs, actualizado_en) values ($1, $2)`,
    [10_000, AHORA],
  );
});

afterEach(() => entorno.cerrar());

function identidadDe(quien: Profesional): Identidad {
  return {
    id: quien.persona_id ?? "",
    correo: quien.correo,
    rol: "profesional",
    profesionalId: quien.id,
  };
}

const verCobros = (quien: Profesional = profesional) =>
  entorno.como(identidadDe(quien)).pedir("GET", "/api/profesional/cobros");

async function inscribir(
  duena: Profesional,
  alumna: Persona,
  nombre: string,
  sesiones = 5,
) {
  const version = await crearModuloPublicado(db, duena.id, {
    nombre,
    sesiones,
  });
  const inscripcion = await crearInscripcion(db, alumna.id, version.id);
  return { version, inscripcion };
}

async function sesionDe(
  inscripcion: Inscripcion,
  duena: Profesional,
  inicia: string,
  cambios: Partial<Sesion> = {},
) {
  return crearSesion(db, inscripcion, duena.id, {
    inicia_en: new Date(inicia),
    estado: "confirmada",
    ...cambios,
  });
}

async function pagar(
  sesion: Sesion,
  cambios: Partial<Pago> = {},
): Promise<Pago> {
  return crearPago(db, sesion, cambios);
}

async function liberar(
  pago: Pago,
  sesion: Sesion,
  motivo: string,
  pagoProfesional: number,
) {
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
      pagoProfesional,
      motivo,
      AHORA,
    ],
  );
}

describe("mis cobros", () => {
  it("CP-M-13: ver su saldo", async () => {
    const enPesos = await inscribir(
      profesional,
      persona,
      "Regulación de metas",
    );
    const perdida = await sesionDe(
      enPesos.inscripcion,
      profesional,
      "2026-12-08T15:00:00.000Z",
      { estado: "perdida" },
    );
    const pagoPesos = await pagar(perdida, {
      moneda: "ARS",
      monto: 9_876_500,
      pago_profesional_bs: 10_000,
      estado: "liberado",
    });
    await liberar(pagoPesos, perdida, "sesion_perdida:1", 10_000);

    const enBolivianos = await inscribir(profesional, persona, "Sesión dada");
    const dada = await sesionDe(
      enBolivianos.inscripcion,
      profesional,
      "2026-12-10T15:00:00.000Z",
    );
    const pagoBolivianos = await pagar(dada, {
      moneda: "BOB",
      monto: 15_000,
      pago_profesional_bs: 12_000,
      estado: "liberado",
    });
    await liberar(pagoBolivianos, dada, "confirmada:1", 12_000);

    const retenida = await inscribir(profesional, persona, "Sesión retenida");
    const porLiberar = await sesionDe(
      retenida.inscripcion,
      profesional,
      "2026-12-11T15:00:00.000Z",
      { estado: "reservada" },
    );
    await pagar(porLiberar, {
      pago_profesional_bs: 15_000,
      estado: "protegido",
    });

    const congelada = await inscribir(profesional, persona, "Sesión en reporte");
    const enReporte = await sesionDe(
      congelada.inscripcion,
      profesional,
      "2026-12-09T15:00:00.000Z",
      { estado: "sin_respuesta" },
    );
    await pagar(enReporte, {
      pago_profesional_bs: 8_000,
      estado: "congelado",
    });
    await db.consultar(
      `insert into casos (sesion_id, motivo, abierto_en) values ($1, 'no_se_dio', $2)`,
      [enReporte.id, AHORA],
    );

    const devuelta = await inscribir(profesional, persona, "Sesión devuelta");
    const cancelada = await sesionDe(
      devuelta.inscripcion,
      profesional,
      "2026-12-04T15:00:00.000Z",
      { estado: "cancelada" },
    );
    const pagoDevuelto = await pagar(cancelada, {
      pago_profesional_bs: 7_000,
      estado: "devuelto",
    });
    await liberar(pagoDevuelto, cancelada, "devolver:1", 0);

    const modulo = await inscribir(
      profesional,
      persona,
      "Módulo completo",
      3,
    );
    const primera = await sesionDe(
      modulo.inscripcion,
      profesional,
      "2026-12-01T15:00:00.000Z",
      { numero: 1, estado: "cancelada" },
    );
    const segunda = await sesionDe(
      modulo.inscripcion,
      profesional,
      "2026-12-02T15:00:00.000Z",
      { numero: 2, estado: "perdida" },
    );
    await sesionDe(modulo.inscripcion, profesional, "2026-12-15T15:00:00.000Z", {
      numero: 3,
      estado: "reservada",
    });
    const pagoModulo = await pagar(primera, {
      alcance: "completo",
      sesion_id: null,
      monto: 45_000,
      pago_profesional_bs: 10_000,
      estado: "parcial",
    });
    await liberar(pagoModulo, primera, "devolver:1", 0);
    await liberar(pagoModulo, segunda, "sesion_perdida:2", 10_000);

    const otra = await crearProfesional(db, { nombre: "Profesional 2" });
    const ajena = await crearPersona(db, { nombre: "Otra Persona" });
    const deOtra = await inscribir(otra, ajena, "Módulo ajeno");
    const sesionAjena = await sesionDe(
      deOtra.inscripcion,
      otra,
      "2026-12-12T15:00:00.000Z",
    );
    const pagoAjeno = await pagar(sesionAjena, {
      pago_profesional_bs: 50_000,
      estado: "liberado",
    });
    await liberar(pagoAjeno, sesionAjena, "confirmada:1", 50_000);

    await db.consultar(`update ajustes set pago_profesional_bs = 25000`);

    const respuesta = await verCobros();
    expect(respuesta.estado).toBe(200);
    expect(respuesta.cuerpo).toMatchObject({
      moneda: "BOB",
      disponible: 32_000,
      porLiberar: 25_000,
      congelado: 8_000,
      montoPorSesion: 25_000,
    });
    expect(JSON.stringify(respuesta.cuerpo)).not.toContain("9876500");
    expect(JSON.stringify(respuesta.cuerpo)).not.toContain("ARS");
    expect(JSON.stringify(respuesta.cuerpo)).not.toContain("Módulo ajeno");
    expect(JSON.stringify(respuesta.cuerpo)).not.toContain("Otra Persona");
    expect(JSON.stringify(respuesta.cuerpo)).not.toContain("Sesión devuelta");

    const movimientos = respuesta.cuerpo.movimientos as {
      titulo: string;
      fecha: string | null;
      numero: number;
      total: number;
      estado: string;
      centavos: number;
    }[];
    expect(movimientos).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          titulo: "Builder Ejemplo · Regulación de metas",
          estado: "disponible",
          centavos: 10_000,
          numero: 1,
          total: 5,
          fecha: "2026-12-08T15:00:00.000Z",
        }),
        expect.objectContaining({
          titulo: "Builder Ejemplo · Sesión dada",
          estado: "disponible",
          centavos: 12_000,
          numero: 1,
          total: 5,
        }),
        expect.objectContaining({
          titulo: "Builder Ejemplo · Sesión retenida",
          estado: "por_liberar",
          centavos: 15_000,
        }),
        expect.objectContaining({
          titulo: "Builder Ejemplo · Sesión en reporte",
          estado: "congelado",
          centavos: 8_000,
        }),
        expect.objectContaining({
          titulo: "Builder Ejemplo · Módulo completo",
          numero: 2,
          total: 3,
          estado: "disponible",
          centavos: 10_000,
        }),
        expect.objectContaining({
          titulo: "Builder Ejemplo · Módulo completo",
          numero: 3,
          total: 3,
          estado: "por_liberar",
          centavos: 10_000,
        }),
      ]),
    );
    expect(
      movimientos.filter((m) => m.titulo.endsWith("Módulo completo")),
    ).toHaveLength(2);
    const fechas = movimientos.map((m) => m.fecha);
    expect(fechas.every((fecha) => fecha !== null)).toBe(true);
    expect(fechas).toEqual(
      [...fechas].sort((a, b) => (a! < b! ? 1 : a! > b! ? -1 : 0)),
    );

    const ajenaRespuesta = await verCobros(otra);
    expect(ajenaRespuesta.estado).toBe(200);
    expect(ajenaRespuesta.cuerpo.disponible).toBe(50_000);
    expect(JSON.stringify(ajenaRespuesta.cuerpo)).not.toContain(
      "Regulación de metas",
    );
  });

  it("sin movimientos el saldo está en cero", async () => {
    const respuesta = await verCobros();
    expect(respuesta.estado).toBe(200);
    expect(respuesta.cuerpo).toMatchObject({
      moneda: "BOB",
      disponible: 0,
      porLiberar: 0,
      congelado: 0,
      movimientos: [],
    });
  });

  it("una builder no ve los cobros", async () => {
    const respuesta = await entorno
      .como({
        id: persona.id,
        correo: persona.correo ?? "",
        rol: "builder",
      })
      .pedir("GET", "/api/profesional/cobros");
    expect(respuesta.estado).toBe(403);
  });
});
