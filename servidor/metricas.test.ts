// Métricas de administración: solo números, con las reglas de src/dapp/admin.ts.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { activity, type Payment } from "../src/dapp/admin.ts";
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
import type { Inscripcion, Profesional, Sesion } from "./comun/tablas.ts";

const ADMIN: Identidad = {
  id: "00000000-0000-4000-8000-0000000000a1",
  correo: "admin@ejemplo.com",
  rol: "administracion",
};

/** Un instante por día, lejos del cambio de hora, para no depender del redondeo. */
const ANTES = "2026-10-06T03:59:59.000Z"; // 5/10, 23:59:59 en Bolivia
const PRIMERO = "2026-10-06T04:00:00.000Z"; // 6/10, 00:00:00
const ULTIMO = "2026-10-07T03:59:59.000Z"; // 6/10, 23:59:59
const SIGUIENTE = "2026-10-07T04:00:00.000Z"; // 7/10, 00:00:00
const PAGO_OCTUBRE = "2026-10-15T16:00:00.000Z";
const LIBERADO_NOVIEMBRE = "2026-11-15T16:00:00.000Z";

let entorno: Entorno;
let db: Db;

beforeEach(async () => {
  entorno = await crearEntorno({ identidad: ADMIN });
  db = entorno.contexto.db;
});

afterEach(() => entorno.cerrar());

const ver = (consulta = "") =>
  entorno.pedir("GET", `/api/admin/metricas${consulta}`);

async function escenario() {
  const profesional = await crearProfesional(db);
  const version = await crearModuloPublicado(db, profesional.id);
  const persona = await crearPersona(db);
  const inscripcion = await crearInscripcion(db, persona.id, version.id);
  return { profesional, version, persona, inscripcion };
}

function sesionDe(
  inscripcion: Inscripcion,
  profesional: Profesional,
  numero: number,
  cuando: string,
  cambios: Partial<Sesion> = {},
) {
  return crearSesion(db, inscripcion, profesional.id, {
    numero,
    inicia_en: new Date(cuando),
    minutos: 50,
    ...cambios,
  });
}

/** Cada valor es un número, null o una fecha. Las claves no se miran. */
function soloNumerosYFechas(valor: unknown): boolean {
  if (typeof valor === "number") return Number.isFinite(valor);
  if (valor === null) return true;
  if (typeof valor === "string") return /^\d{4}-\d{2}-\d{2}$/.test(valor);
  if (Array.isArray(valor)) return valor.every(soloNumerosYFechas);
  if (typeof valor === "object")
    return Object.values(valor).every(soloNumerosYFechas);
  return false;
}

describe("Cálculo de las métricas", () => {
  it("sin datos, todas las cifras son cero", async () => {
    const { estado, cuerpo } = await ver();
    expect(estado).toBe(200);
    expect(cuerpo).toEqual({
      desde: null,
      hasta: null,
      profesionales: 0,
      sesiones: 0,
      registrados: 0,
      checkCompleto: 0,
      inscritos: 0,
      tomandoModulos: 0,
      dinero: {
        BOB: { protegido: 0, liberado: 0 },
        ARS: { protegido: 0, liberado: 0 },
        USDC: { protegido: 0, liberado: 0 },
      },
      faltas: 0,
      modulosAbandonados: 0,
      certificados: 0,
    });
  });

  it("CP-N-15: cuenta solo las profesionales activas", async () => {
    await crearProfesional(db);
    await crearProfesional(db);
    await crearProfesional(db, { estado: "invitada", activa_en: null });
    await crearProfesional(db, {
      estado: "baja",
      baja_en: new Date("2026-09-01T15:00:00.000Z"),
    });
    const { cuerpo } = await ver();
    expect(cuerpo.profesionales).toBe(2);
  });

  it("CP-N-16: cuenta las sesiones iniciadas y pagadas", async () => {
    const { profesional, inscripcion } = await escenario();
    const cita = (numero: number, hora: string, cambios: Partial<Sesion>) =>
      sesionDe(inscripcion, profesional, numero, hora, cambios);
    const pagada = async (
      numero: number,
      hora: string,
      cambios: Partial<Sesion>,
      estadoPago: "liberado" | "protegido" | "creado" = "liberado",
    ) => {
      const sesion = await cita(numero, hora, cambios);
      await crearPago(db, sesion, { estado: estadoPago });
      return sesion;
    };

    await pagada(1, "2026-10-06T15:00:00.000Z", {
      estado: "confirmada",
      iniciada_en: new Date("2026-10-06T15:02:00.000Z"),
      confirmada_en: new Date("2026-10-06T16:00:00.000Z"),
    });
    await pagada(2, "2026-10-06T17:00:00.000Z", {
      estado: "sin_respuesta",
      iniciada_en: new Date("2026-10-06T17:02:00.000Z"),
    });
    await pagada(3, "2026-10-06T19:00:00.000Z", {
      estado: "falta",
      iniciada_en: new Date("2026-10-06T19:02:00.000Z"),
      falta_en: new Date("2026-10-06T19:20:00.000Z"),
    });
    await pagada(
      4,
      "2026-10-06T21:00:00.000Z",
      {
        estado: "iniciada",
        iniciada_en: new Date("2026-10-06T21:02:00.000Z"),
      },
      "protegido",
    );
    await pagada(
      5,
      "2026-10-07T15:00:00.000Z",
      { estado: "no_iniciada" },
      "protegido",
    );
    await pagada(
      6,
      "2026-10-07T17:00:00.000Z",
      { estado: "reservada" },
      "protegido",
    );
    await pagada(
      7,
      "2026-10-07T19:00:00.000Z",
      {
        estado: "retenida",
        retenida_hasta: new Date("2026-10-07T19:15:00.000Z"),
      },
      "creado",
    );

    const { cuerpo } = await ver();
    expect(cuerpo.sesiones).toBe(2);
  });

  it("CP-N-44: cuenta a los builders registrados, sin el equipo ni las cuentas borradas", async () => {
    await crearPersona(db);
    const { profesional, inscripcion } = await escenario();
    const sesion = await sesionDe(inscripcion, profesional, 1, PRIMERO);
    await crearPago(db, sesion, { estado: "protegido" });
    await crearPersona(db, { borrada_en: new Date(PRIMERO) });
    await crearPersona(db, { correo: "equipo@ejemplo.com" });
    await db.consultar(
      "insert into administradores (correo, agregado_en) values ($1, $2)",
      ["equipo@ejemplo.com", new Date(PRIMERO)],
    );
    const vinculada = await crearPersona(db);
    await crearProfesional(db, { persona_id: vinculada.id });
    await crearPersona(db, { correo: "invitada@ejemplo.com" });
    await crearProfesional(db, {
      correo: "invitada@ejemplo.com",
      estado: "invitada",
      activa_en: null,
    });

    expect((await ver()).cuerpo.registrados).toBe(2);
    expect(
      (await ver("?desde=2026-01-01&hasta=2026-01-02")).cuerpo.registrados,
    ).toBe(2);
  });

  it("CP-N-17: cuenta a quienes terminaron el check", async () => {
    const { profesional, version } = await escenario();
    const terminar = async (estado: string, cuando: Date | null) => {
      const persona = await crearPersona(db);
      await crearInscripcion(db, persona.id, version.id);
      await db.consultar(
        `insert into estado_pruebas (persona_id, prueba, estado, completada_en)
         values ($1, 'check', $2, $3)`,
        [persona.id, estado, cuando],
      );
    };
    await terminar("completada", new Date("2026-10-02T15:00:00.000Z"));
    await terminar("en_curso", null);
    await terminar("sin_empezar", null);
    // La profesional no es una alumna, aunque haya terminado el check.
    await db.consultar(
      `insert into estado_pruebas (persona_id, prueba, estado, completada_en)
       values ($1, 'check', 'completada', $2)`,
      [profesional.persona_id, new Date("2026-10-02T15:00:00.000Z")],
    );

    const { cuerpo } = await ver();
    expect(cuerpo.checkCompleto).toBe(1);
  });

  it("CP-N-18: cuenta una vez a cada alumno que pagó", async () => {
    const { profesional, version } = await escenario();
    const alumna = async (nombre: string) => {
      const persona = await crearPersona(db, { nombre });
      const inscripcion = await crearInscripcion(db, persona.id, version.id);
      return inscripcion;
    };
    const ana = await alumna("Builder Ejemplo");
    const beto = await alumna("Builder Ejemplo");
    const caro = await alumna("Builder Ejemplo");
    const pagar = async (
      inscripcion: Inscripcion,
      numero: number,
      hora: string,
      estado: "protegido" | "creado",
    ) => {
      const sesion = await sesionDe(inscripcion, profesional, numero, hora, {
        estado: estado === "creado" ? "retenida" : "reservada",
        retenida_hasta:
          estado === "creado" ? new Date("2026-12-01T15:15:00.000Z") : null,
      });
      await crearPago(db, sesion, { estado });
    };
    await pagar(ana, 1, "2026-12-01T15:00:00.000Z", "protegido");
    await pagar(ana, 2, "2026-12-01T18:00:00.000Z", "protegido");
    await pagar(beto, 1, "2026-12-02T15:00:00.000Z", "protegido");
    await pagar(caro, 1, "2026-12-03T15:00:00.000Z", "creado");

    const { cuerpo } = await ver();
    expect(cuerpo.inscritos).toBe(2);
  });

  it("CP-N-19: cuenta una vez a quien tiene un módulo en curso", async () => {
    const profesional = await crearProfesional(db);
    const version = await crearModuloPublicado(db, profesional.id);
    const inscribir = async (estado: Inscripcion["estado"]) => {
      const persona = await crearPersona(db);
      await crearInscripcion(db, persona.id, version.id, { estado });
      return persona;
    };
    const ana = await inscribir("en_curso");
    await crearInscripcion(db, ana.id, version.id, { estado: "en_curso" });
    const beto = await inscribir("terminado");
    await crearInscripcion(db, beto.id, version.id, { estado: "en_curso" });
    await inscribir("terminado");
    await inscribir("abandonado");

    const { cuerpo } = await ver();
    expect(cuerpo.tomandoModulos).toBe(2);
  });

  it("CP-N-20: filtra sesiones, pagos y faltas por la hora de Bolivia", async () => {
    const { profesional, persona, inscripcion } = await escenario();
    await crearProfesional(db, { estado: "invitada", activa_en: null });
    await db.consultar(
      `insert into estado_pruebas (persona_id, prueba, estado, completada_en)
       values ($1, 'check', 'completada', $2)`,
      [persona.id, new Date(PRIMERO)],
    );

    const dadas = [ANTES, PRIMERO, ULTIMO, SIGUIENTE];
    for (const [i, cuando] of dadas.entries()) {
      await sesionDe(inscripcion, profesional, i + 1, `2026-10-0${i + 1}T15:00:00.000Z`, {
        estado: "confirmada",
        iniciada_en: new Date(cuando),
        confirmada_en: new Date(cuando),
      });
    }
    for (const [i, cuando] of dadas.entries()) {
      await sesionDe(
        inscripcion,
        profesional,
        i + 5,
        `2026-10-1${i + 1}T15:00:00.000Z`,
        { estado: "falta", falta_en: new Date(cuando) },
      );
    }

    const reservada = await sesionDe(
      inscripcion,
      profesional,
      9,
      "2026-10-20T15:00:00.000Z",
      { estado: "reservada" },
    );
    const pago = await crearPago(db, reservada, {
      estado: "parcial",
      monto: 10_000,
      creado_en: new Date(PAGO_OCTUBRE),
    });
    await db.consultar(
      `insert into liberaciones (
         pago_id, sesion_id, monto, moneda, pago_profesional_bs, motivo,
         estado, creada_en, liberada_en
       ) values ($1, $2, $3, 'BOB', 4000, 'confirmada', 'liberada', $4, $4)`,
      [pago.id, reservada.id, 4_000, new Date(LIBERADO_NOVIEMBRE)],
    );

    const pagoDominio: Payment = {
      paidAt: PAGO_OCTUBRE,
      currency: "BOB",
      amount: 10_000,
      releases: [{ at: LIBERADO_NOVIEMBRE, amount: 4_000 }],
      refunded: 0,
    };
    const octubreDominio = activity(
      { payments: [pagoDominio], absences: [], enrollments: [], certificates: 0 },
      { from: "2026-10-01", to: "2026-10-31" },
    );
    const noviembreDominio = activity(
      { payments: [pagoDominio], absences: [], enrollments: [], certificates: 0 },
      { from: "2026-11-01", to: "2026-11-30" },
    );

    const todo = await ver();
    const dia = await ver("?desde=2026-10-06&hasta=2026-10-06");
    const octubre = await ver("?desde=2026-10-01&hasta=2026-10-31");
    const noviembre = await ver("?desde=2026-11-01&hasta=2026-11-30");
    expect(dia.estado).toBe(200);

    const estable = {
      profesionales: 1,
      checkCompleto: 1,
      inscritos: 1,
      tomandoModulos: 1,
      modulosAbandonados: 0,
      certificados: 0,
    };
    expect(todo.cuerpo).toMatchObject({
      ...estable,
      sesiones: 4,
      faltas: 4,
      dinero: { BOB: { protegido: 6_000, liberado: 4_000 } },
    });
    // El 6/10 caen dos sesiones y dos faltas. El pago es del 15, así que no.
    expect(dia.cuerpo).toMatchObject({
      ...estable,
      desde: "2026-10-06",
      hasta: "2026-10-06",
      sesiones: 2,
      faltas: 2,
      dinero: { BOB: { protegido: 0, liberado: 0 } },
    });
    expect(octubre.cuerpo).toMatchObject({
      ...estable,
      sesiones: 4,
      faltas: 4,
      dinero: {
        BOB: {
          protegido: octubreDominio.money.BOB.held,
          liberado: octubreDominio.money.BOB.released,
        },
      },
    });
    expect(octubreDominio.money.BOB).toEqual({ held: 6_000, released: 0 });
    expect(noviembre.cuerpo).toMatchObject({
      ...estable,
      sesiones: 0,
      faltas: 0,
      dinero: {
        BOB: {
          protegido: noviembreDominio.money.BOB.held,
          liberado: noviembreDominio.money.BOB.released,
        },
      },
    });
    expect(noviembreDominio.money.BOB).toEqual({ held: 0, released: 4_000 });
  });

  it("CP-N-21: dinero por moneda, faltas, abandonados y certificados", async () => {
    const { profesional, version, inscripcion } = await escenario();
    const retenida = await sesionDe(
      inscripcion,
      profesional,
      1,
      "2026-12-01T15:00:00.000Z",
      { estado: "reservada" },
    );
    await crearPago(db, retenida, { estado: "protegido", monto: 10_000 });
    const enPesos = await sesionDe(
      inscripcion,
      profesional,
      2,
      "2026-12-01T18:00:00.000Z",
      { estado: "reservada" },
    );
    await crearPago(db, enPesos, {
      estado: "protegido",
      moneda: "ARS",
      monto: 1_500_000,
    });
    const liberada = await sesionDe(
      inscripcion,
      profesional,
      3,
      "2026-12-02T15:00:00.000Z",
      { estado: "confirmada", iniciada_en: new Date("2026-12-02T15:00:00.000Z") },
    );
    const pagoLiberado = await crearPago(db, liberada, {
      estado: "liberado",
      monto: 8_000,
    });
    await db.consultar(
      `insert into liberaciones (
         pago_id, sesion_id, monto, moneda, pago_profesional_bs, motivo,
         estado, creada_en, liberada_en
       ) values ($1, $2, 8000, 'BOB', 5000, 'confirmada', 'liberada', $3, $3)`,
      [pagoLiberado.id, liberada.id, new Date("2026-12-02T18:00:00.000Z")],
    );
    const devuelta = await sesionDe(
      inscripcion,
      profesional,
      4,
      "2026-12-02T18:00:00.000Z",
      { estado: "cancelada" },
    );
    await crearPago(db, devuelta, { estado: "devuelto", monto: 5_000 });

    await sesionDe(inscripcion, profesional, 5, "2026-12-03T15:00:00.000Z", {
      estado: "falta",
      falta_en: new Date("2026-12-03T15:20:00.000Z"),
    });
    await sesionDe(inscripcion, profesional, 6, "2026-12-03T18:00:00.000Z", {
      estado: "falta",
      falta_en: new Date("2026-12-04T15:20:00.000Z"),
    });

    const otra = await crearPersona(db);
    await crearInscripcion(db, otra.id, version.id, { estado: "abandonado" });
    const tercera = await crearPersona(db);
    await crearInscripcion(db, tercera.id, version.id, { estado: "abandonado" });
    const conCertificado = await crearPersona(db);
    const terminada = await crearInscripcion(db, conCertificado.id, version.id, {
      estado: "terminado",
    });
    await db.consultar(
      `insert into certificados (
         numero, anio, codigo, persona_id, inscripcion_id, nombre, habilidad,
         capa, profesional, emitido_en
       ) values (1, 2026, 'codigo-metricas', $1, $2, 'Builder Ejemplo',
                 'Runtime', 'runtime', 'Profesional 1', $3)`,
      [conCertificado.id, terminada.id, new Date("2026-12-10T15:00:00.000Z")],
    );

    const { cuerpo } = await ver();
    expect(cuerpo.dinero).toEqual({
      BOB: { protegido: 10_000, liberado: 8_000 },
      ARS: { protegido: 1_500_000, liberado: 0 },
      USDC: { protegido: 0, liberado: 0 },
    });
    expect(cuerpo.faltas).toBe(2);
    expect(cuerpo.modulosAbandonados).toBe(2);
    expect(cuerpo.certificados).toBe(1);
  });

  it("CP-N-22: la respuesta no tiene textos, solo números y fechas", async () => {
    const { profesional, inscripcion } = await escenario();
    const persona = await crearPersona(db, {
      nombre: "Alumno Secreto",
      correo: "alumno-secreto@ejemplo.com",
    });
    await db.consultar("update profesionales set nombre = $2 where id = $1", [
      profesional.id,
      "Profesional Visible",
    ]);
    const sesion = await sesionDe(
      inscripcion,
      profesional,
      1,
      "2026-12-01T15:00:00.000Z",
      { estado: "reservada" },
    );
    await crearPago(db, sesion, { estado: "protegido" });
    await db.consultar(
      `insert into casos (sesion_id, motivo, comentario, estado, abierto_en)
       values ($1, 'conexion', $2, 'abierto', $3)`,
      [
        sesion.id,
        "nota-privada-alfa",
        new Date("2026-12-01T16:00:00.000Z"),
      ],
    );
    await db.consultar(
      `insert into estado_pruebas (persona_id, prueba, estado, completada_en)
       values ($1, 'check', 'completada', $2)`,
      [persona.id, new Date("2026-12-01T12:00:00.000Z")],
    );

    const { estado, cuerpo } = await ver();
    expect(estado).toBe(200);
    const texto = JSON.stringify(cuerpo);
    expect(texto).not.toContain("Alumno Secreto");
    expect(texto).not.toContain("alumno-secreto@ejemplo.com");
    expect(texto).not.toContain("nota-privada-alfa");
    expect(texto).not.toContain("Profesional Visible");
    expect(soloNumerosYFechas(cuerpo)).toBe(true);
  });
});

describe("Fechas y acceso", () => {
  it("una fecha mal escrita es un error claro", async () => {
    const { estado, cuerpo } = await ver("?desde=2026-13-01");
    expect(estado).toBe(422);
    expect(cuerpo.error.codigo).toBe("no_valido");
    expect(cuerpo.error.mensaje).toMatch(/fecha no es válida/i);
  });

  it("un rango al revés es un error claro", async () => {
    const { estado, cuerpo } = await ver(
      "?desde=2026-11-01&hasta=2026-10-01",
    );
    expect(estado).toBe(422);
    expect(cuerpo.error.codigo).toBe("no_valido");
    expect(cuerpo.error.mensaje).toMatch(/posterior/);
  });

  it("otra persona no ve las métricas", async () => {
    const persona = await crearPersona(db);
    const ajena = await entorno
      .como({
        id: persona.id,
        correo: persona.correo ?? "builder@ejemplo.com",
        rol: "builder",
      })
      .pedir("GET", "/api/admin/metricas");
    expect(ajena.estado).toBe(403);
    const nadie = await entorno.como(null).pedir("GET", "/api/admin/metricas");
    expect(nadie.estado).toBe(401);
  });
});
