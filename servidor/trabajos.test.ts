// Tareas programadas: una sola llamada a la hora, con la clave del sistema.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { crearEntorno, type Entorno } from "../pruebas/entorno.ts";
import {
  crearPago,
  crearSesion,
  sembrar,
} from "../pruebas/semillas.ts";
import { armarAviso } from "../src/dominio/avisos.ts";
import { avance } from "../src/dominio/certificados.ts";
import type { Inscripcion, Pago, Sesion } from "./comun/tablas.ts";
import type { Identidad } from "./comun/tipos.ts";

const CLAVE = "clave-de-prueba-trabajos-0000000001";
const VARIABLE = "FSH_CLAVE_TRABAJOS";
const RUTA = "/api/trabajos";

const SEGUNDO = 1000;
const MINUTO = 60 * SEGUNDO;
const HORA = 60 * MINUTO;
const SEMANA = 7 * 24 * HORA;
/** Lunes 21 de diciembre de 2026, 10:00 en La Paz. */
const LUNES = new Date("2026-12-21T14:00:00Z");
const ZONA_LA_PAZ = "America/La_Paz";
/** 19:00 en Ciudad de México; 20:00 en Lima. */
const EN_MEXICO = new Date("2026-12-22T01:00:00Z");
const ZONA_MEXICO = "America/Mexico_City";

const mas = (fecha: Date, ms: number) => new Date(fecha.getTime() + ms);

beforeEach(() => {
  vi.stubEnv(VARIABLE, CLAVE);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

interface Escena {
  entorno: Entorno;
  profesional: Entorno;
  builder: Entorno;
  db: Entorno["contexto"]["db"];
  sesiones: Sesion[];
  pagos: Pago[];
  inscripcion: Inscripcion;
  irA: (fecha: Date) => void;
  correr: () => Promise<{ estado: number }>;
  leer: (id: string) => Promise<Sesion>;
  pago: () => Promise<Pago>;
  inscrita: () => Promise<Inscripcion>;
  liberadas: () => { monto: number }[];
}

async function escena({
  modalidad = "sesion",
  agendadas = 1,
  totalModulo = 75_000,
  zona = ZONA_LA_PAZ,
}: {
  modalidad?: "sesion" | "completo";
  agendadas?: number;
  totalModulo?: number;
  zona?: string;
} = {}): Promise<Escena> {
  const entorno = await crearEntorno({ ahora: "2026-12-21T13:00:00Z" });
  const { db } = entorno.contexto;
  const datos = await sembrar(db);
  await db.consultar("update personas set zona = $1 where id = $2", [
    zona,
    datos.builder.id,
  ]);
  await db.consultar("update inscripciones set modalidad = $2 where id = $1", [
    datos.inscripcion.id,
    modalidad,
  ]);
  const sesiones: Sesion[] = [];
  for (let n = 1; n <= agendadas; n++) {
    sesiones.push(
      await crearSesion(db, datos.inscripcion, datos.profesional.id, {
        numero: n,
        inicia_en: mas(LUNES, (n - 1) * SEMANA),
      }),
    );
  }
  const pagos: Pago[] = [];
  if (modalidad === "sesion") {
    for (const sesion of sesiones) pagos.push(await crearPago(db, sesion));
  } else {
    pagos.push(
      await crearPago(db, sesiones[0], {
        alcance: "completo",
        sesion_id: null,
        monto: totalModulo,
      }),
    );
  }
  const comoProfesional: Identidad = {
    id: datos.profesional.persona_id!,
    correo: datos.profesional.correo,
    rol: "profesional",
    profesionalId: datos.profesional.id,
  };
  const comoBuilder: Identidad = {
    id: datos.builder.id,
    correo: datos.builder.correo!,
    rol: "builder",
  };
  const irA = (fecha: Date) =>
    entorno.avanzar(fecha.getTime() - entorno.contexto.reloj().getTime());
  return {
    entorno,
    profesional: entorno.como(comoProfesional),
    builder: entorno.como(comoBuilder),
    db,
    sesiones,
    pagos,
    inscripcion: datos.inscripcion,
    irA,
    correr: () =>
      entorno.pedir("POST", RUTA, {}, { authorization: `Bearer ${CLAVE}` }),
    leer: async (id) =>
      (
        await db.consultar<Sesion>("select * from sesiones where id = $1", [id])
      )[0],
    pago: async () =>
      (
        await db.consultar<Pago>("select * from pagos where id = $1", [
          pagos[0].id,
        ])
      )[0],
    inscrita: async () =>
      (
        await db.consultar<Inscripcion>(
          "select * from inscripciones where id = $1",
          [datos.inscripcion.id],
        )
      )[0],
    liberadas: () =>
      entorno.contexto.pasarela.operaciones.filter((o) => o.tipo === "liberar"),
  };
}

async function iniciar(e: Escena, sesion: Sesion) {
  e.irA(sesion.inicia_en);
  expect(
    (await e.profesional.pedir("POST", `/api/sesiones/${sesion.id}/iniciar`))
      .estado,
  ).toBe(200);
}

describe("CP-H-02 · el builder no responde", () => {
  it("a las 48 h libera el pago, deja la sesión en rojo y ya avisó con la fecha y la hora", async () => {
    const e = await escena();
    await iniciar(e, e.sesiones[0]);

    e.irA(mas(LUNES, 24 * HORA));
    expect((await e.correr()).estado).toBe(200);
    const lista = await e.builder.pedir("GET", "/api/avisos");
    const aviso = lista.cuerpo.avisos.find(
      (a: { aviso: { tipo: string } }) => a.aviso.tipo === "liberacion_proxima",
    );
    const texto = armarAviso(
      {
        tipo: "liberacion_proxima",
        sesionId: aviso.aviso.sesionId,
        iniciaEn: new Date(aviso.aviso.iniciaEn),
        liberaEn: new Date(aviso.aviso.liberaEn),
      },
      ZONA_LA_PAZ,
    ).texto;
    expect(texto).toContain("miércoles 23 de diciembre, 10:00");

    e.irA(mas(LUNES, 48 * HORA - SEGUNDO));
    await e.correr();
    expect((await e.leer(e.sesiones[0].id)).estado).toBe("iniciada");
    expect(e.liberadas()).toEqual([]);

    e.irA(mas(LUNES, 48 * HORA));
    await e.correr();
    await e.correr();
    expect((await e.leer(e.sesiones[0].id)).estado).toBe("sin_respuesta");
    expect(e.liberadas()).toHaveLength(1);
    expect((await e.pago()).estado).toBe("liberado");
    expect(
      (await e.builder.pedir("POST", `/api/sesiones/${e.sesiones[0].id}/confirmar`))
        .estado,
    ).toBe(409);
  });
});

describe("CP-H-13 · sesión que la psicóloga no inició", () => {
  it("pasados más de 5 min se ve «Sesión no realizada» y no se puede completar", async () => {
    const e = await escena();
    e.irA(mas(LUNES, 5 * MINUTO));
    await e.correr();
    expect((await e.leer(e.sesiones[0].id)).estado).toBe("reservada");

    e.irA(mas(LUNES, 5 * MINUTO + SEGUNDO));
    expect((await e.correr()).estado).toBe(200);
    await e.correr();
    expect((await e.leer(e.sesiones[0].id)).estado).toBe("no_iniciada");
    const vista = await e.builder.pedir("GET", "/api/mis-sesiones");
    expect(vista.cuerpo.sesiones[0]).toMatchObject({
      id: e.sesiones[0].id,
      estado: "no_iniciada",
      puedeConfirmar: false,
    });
    expect(
      (await e.builder.pedir("POST", `/api/sesiones/${e.sesiones[0].id}/confirmar`))
        .estado,
    ).toBe(409);
    expect((await e.pago()).estado).toBe("protegido");
    expect(e.liberadas()).toEqual([]);
  });
});

describe("CP-H-17 · módulo completo: no agenda el reemplazo", () => {
  it("a las 48 h pierde solo esa sesión, libera su parte y sigue con las demás", async () => {
    const e = await escena({ modalidad: "completo", agendadas: 2 });
    await iniciar(e, e.sesiones[0]);
    e.irA(mas(LUNES, 15 * MINUTO));
    expect(
      (await e.profesional.pedir("POST", `/api/sesiones/${e.sesiones[0].id}/falta`))
        .estado,
    ).toBe(200);

    e.irA(mas(LUNES, 15 * MINUTO + 48 * HORA + SEGUNDO));
    expect((await e.correr()).estado).toBe(200);

    const perdida = await e.leer(e.sesiones[0].id);
    expect(perdida.estado).toBe("perdida");
    expect(e.liberadas().map((o) => o.monto)).toEqual([15_000]);
    expect((await e.pago()).estado).toBe("parcial");
    expect(await e.inscrita()).toMatchObject({ estado: "en_curso", faltas: 1 });
    expect(avance([perdida], 5)).toBe(0);

    await iniciar(e, e.sesiones[1]);
    expect(
      (await e.builder.pedir("POST", `/api/sesiones/${e.sesiones[1].id}/confirmar`))
        .estado,
    ).toBe(200);
  });
});

describe("CP-L-01 · recordatorios", () => {
  it("al avanzar el reloj y llamar una vez, llegan con la hora en su zona", async () => {
    const entorno = await crearEntorno({
      ahora: new Date(EN_MEXICO.getTime() - 48 * HORA).toISOString(),
    });
    const { db } = entorno.contexto;
    const datos = await sembrar(db);
    await db.consultar("update personas set zona = $1 where id = $2", [
      ZONA_MEXICO,
      datos.builder.id,
    ]);
    await db.consultar("update profesionales set zona = $1 where id = $2", [
      "America/Lima",
      datos.profesional.id,
    ]);
    const sesion = await crearSesion(db, datos.inscripcion, datos.profesional.id, {
      inicia_en: EN_MEXICO,
    });
    const builder = entorno.como({
      id: datos.builder.id,
      correo: datos.builder.correo!,
      rol: "builder",
    });
    const irA = (fecha: Date) =>
      entorno.avanzar(fecha.getTime() - entorno.contexto.reloj().getTime());
    const correr = () =>
      entorno.pedir("POST", RUTA, {}, { authorization: `Bearer ${CLAVE}` });
    const correos = () => entorno.contexto.correo.enviados;

    irA(new Date(EN_MEXICO.getTime() - 24 * HORA));
    expect((await correr()).estado).toBe(200);
    const aLas24 = await builder.pedir("GET", "/api/avisos");
    expect(aLas24.cuerpo.avisos.map((a: { aviso: { tipo: string; antes?: string } }) => [a.aviso.tipo, a.aviso.antes])).toEqual([
      ["sesion_proxima", "24h"],
    ]);
    expect(correos()).toHaveLength(1);
    expect(correos()[0].texto).toContain("mañana a las 19:00");
    expect(correos()[0].texto).not.toContain("20:00");

    irA(new Date(EN_MEXICO.getTime() - HORA));
    expect((await correr()).estado).toBe(200);
    const aLaHora = await builder.pedir("GET", "/api/avisos");
    expect(
      aLaHora.cuerpo.avisos.map(
        (a: { aviso: { tipo: string; antes?: string } }) => a.aviso.antes,
      ),
    ).toEqual(["1h", "24h"]);
    expect(correos()).toHaveLength(2);
    expect(correos()[1].texto).toContain("hoy a las 19:00");
    expect(correos()[1].texto).not.toContain("20:00");
    expect(sesion.estado).toBe("reservada");
  });
});

describe("la clave y dos llamadas a la vez", () => {
  it("sin la clave responde 401 y no ejecuta nada", async () => {
    const e = await escena();
    await iniciar(e, e.sesiones[0]);
    e.irA(mas(LUNES, 48 * HORA));

    const sinClave = await e.entorno.pedir("POST", RUTA, {});
    expect(sinClave.estado).toBe(401);
    expect(sinClave.cuerpo.error.codigo).toBe("sin_sesion");

    const ajena = await e.entorno.pedir("POST", RUTA, {}, {
      authorization: "Bearer clave-que-no-es-la-de-los-trabajos",
    });
    expect(ajena.estado).toBe(401);

    vi.stubEnv(VARIABLE, "");
    const sinVariable = await e.entorno.pedir("POST", RUTA, {}, {
      authorization: `Bearer ${CLAVE}`,
    });
    expect(sinVariable.estado).toBe(401);

    expect((await e.leer(e.sesiones[0].id)).estado).toBe("iniciada");
    expect(e.liberadas()).toEqual([]);
    expect(e.entorno.contexto.correo.enviados).toEqual([]);
  });

  it("dos llamadas a la vez no duplican avisos ni liberaciones", async () => {
    const e = await escena({ agendadas: 2 });
    await iniciar(e, e.sesiones[0]);
    await e.db.consultar(
      "update sesiones set inicia_en = $2 where id = $1",
      [e.sesiones[1].id, mas(LUNES, 48 * HORA + HORA)],
    );
    e.irA(mas(LUNES, 48 * HORA));

    const [primera, segunda] = await Promise.all([e.correr(), e.correr()]);
    expect(primera.estado).toBe(200);
    expect(segunda.estado).toBe(200);

    expect(e.liberadas()).toHaveLength(1);
    expect((await e.pago()).estado).toBe("liberado");
    const deUnaHora = () =>
      e.entorno.contexto.correo.enviados.filter((c) =>
        c.asunto.startsWith("En una hora"),
      );
    expect(deUnaHora()).toHaveLength(1);

    const avisos = () =>
      e.db.consultar<{ id: string }>("select id from avisos");
    const antes = (await avisos()).length;
    await e.correr();
    expect(e.liberadas()).toHaveLength(1);
    expect(deUnaHora()).toHaveLength(1);
    expect(await avisos()).toHaveLength(antes);
  });
});
