import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { firmarPeticion } from "../compartido/firma.ts";
import { crearEntorno as crearEntornoPacientes } from "../pacientes/pruebas/entorno.ts";
import { crearEntorno, type Entorno } from "../pruebas/entorno.ts";
import {
  crearInscripcion,
  crearModuloPublicado,
  crearPago,
  crearPersona,
  crearProfesional,
  crearSesion,
} from "../pruebas/semillas.ts";
import { crearClienteCheck } from "../src/cliente/check.ts";
import type { Db } from "./comun/db.ts";
import { rolDe } from "./comun/identidad.ts";
import type { Identidad } from "./comun/tipos.ts";
import {
  consultarEstadoPruebas,
  entregarAPacientes,
  esperaReintento,
  RUTA_ENTRADA,
} from "./pacientes-enlace.ts";
import { trabajos } from "./pacientes-enlace.rutas.ts";

const AHORA = "2026-12-17T12:00:00.000Z";
const FECHA = "2026-12-17T15:00:00.000Z";
const URL_APP = "https://app.ejemplo.com";
const URL_PACIENTES = "https://pacientes.ejemplo.com";
const CLAVE_APP = "clave-de-prueba-app-a-pacientes-0001";
const CLAVE_PACIENTES = "clave-de-prueba-pacientes-a-app-0003";
const NOTA = "QX13-NOTA";
const RESPUESTA = "QX13-RESPUESTA";
const INFORME = "QX13-INFORME";
const LUNES_10 = "2026-12-21T14:00:00.000Z";
const LUNES_11 = "2026-12-21T15:00:00.000Z";

const CODIGO = "00000000-0000-4000-8000-0000000000b1";
const PROFESIONAL = "00000000-0000-4000-8000-0000000000a1";
const OTRA = "00000000-0000-4000-8000-0000000000a2";

beforeAll(() => {
  vi.stubEnv("FSH_FIRMA_APP_A_PACIENTES", CLAVE_APP);
  vi.stubEnv("FSH_FIRMA_PACIENTES_A_APP", CLAVE_PACIENTES);
  vi.stubEnv("FSH_URL_PACIENTES", URL_PACIENTES);
  vi.stubEnv("FSH_URL_APP", URL_APP);
});
afterAll(() => {
  vi.unstubAllEnvs();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

/** Vercel reenvía `/api/:ruta*` a la función y agrega `?ruta=…` a la dirección. */
function comoVercel(solicitud: Request) {
  const url = new URL(solicitud.url);
  url.searchParams.append("ruta", url.pathname.replace("/api/", ""));
  return new Request(url, solicitud);
}

function puente(app: Entorno, pacientes: { atender: Entorno["atender"] }) {
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const solicitud = comoVercel(new Request(input, init));
    const origen = new URL(solicitud.url).origin;
    if (origen === URL_APP) return app.atender(solicitud);
    if (origen === URL_PACIENTES) return pacientes.atender(solicitud);
    return new Response(null, { status: 502 });
  };
  return fetch;
}

async function sitios() {
  const app = await crearEntorno({ ahora: AHORA });
  const pacientes = await crearEntornoPacientes({ ahora: AHORA });
  return { app, pacientes };
}

async function textoDe(db: Db) {
  const tablas = await db.consultar<{ tabla: string }>(
    `select table_name as tabla from information_schema.tables
      where table_schema = 'public' and table_type = 'BASE TABLE'`,
  );
  const filas: string[] = [];
  for (const { tabla } of tablas) {
    const leidas = await db.consultar<{ fila: string }>(
      `select t::text as fila from ${tabla} t`,
    );
    filas.push(...leidas.map((l) => l.fila));
  }
  return filas.join("\n");
}

async function pendientes(db: Db) {
  const [{ n }] = await db.consultar<{ n: number }>(
    "select count(*)::int as n from mensajes_salida where entregado_en is null",
  );
  return n;
}

describe("sincronizar la app y el sitio de pacientes", () => {
  it("deja registrado el trabajo que entrega lo pendiente", () => {
    expect(trabajos.map((t) => t.nombre)).toContain("entregar-a-pacientes");
    expect(esperaReintento(0)).toBe(0);
    expect(esperaReintento(1)).toBeGreaterThan(0);
    expect(esperaReintento(2)).toBeGreaterThan(esperaReintento(1));
    expect(esperaReintento(3)).toBeGreaterThan(esperaReintento(2));
  });

  it("CP-Q-13 · Qué sabe la app de las pruebas", async () => {
    const { app, pacientes } = await sitios();
    const persona = await crearPersona(app.contexto.db, {
      codigo_paciente: CODIGO,
    });
    const dbPacientes = pacientes.contexto.db;
    await dbPacientes.consultar(
      `insert into profesionales (id, estado) values ($1, 'activa')`,
      [PROFESIONAL],
    );
    await dbPacientes.consultar(
      `insert into checks (codigo, version, respuestas, resultado, completado_en)
       values ($1, 'v1', $2, $3, $4)`,
      [CODIGO, { marca: RESPUESTA }, { marca: INFORME }, FECHA],
    );
    await dbPacientes.consultar(
      `insert into pruebas (codigo, prueba, estado, respuestas, puntajes, completada_en)
       values ($1, 'bessi', 'completado', $2, $3, $4),
              ($1, 'bigfive', 'completado', $2, $3, $4)`,
      [CODIGO, { marca: RESPUESTA }, { marca: INFORME }, FECHA],
    );
    const [nota] = await dbPacientes.consultar<{ id: string }>(
      `insert into notas (codigo, profesional_id, sesion_id)
       values ($1, $2, $3) returning id`,
      [CODIGO, PROFESIONAL, "00000000-0000-4000-8000-0000000000d1"],
    );
    await dbPacientes.consultar(
      `insert into versiones_nota (nota_id, numero, texto) values ($1, 1, $2)`,
      [nota.id, NOTA],
    );

    const encolar = (prueba: string, estado: string) =>
      dbPacientes.consultar(
        `insert into mensajes_salida (tipo, datos, creado_en) values ('estado_prueba', $1, $2)`,
        [{ codigo: CODIGO, prueba, estado, fecha: FECHA }, new Date(AHORA)],
      );

    const cuerpos: unknown[] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const solicitud = new Request(input, init);
      if (new URL(solicitud.url).origin !== URL_APP) {
        return new Response(null, { status: 502 });
      }
      cuerpos.push(JSON.parse(String(init?.body)));
      return app.atender(solicitud);
    });

    await encolar("bessi", "pendiente");
    await entregarDesdePacientes(pacientes);
    expect(cuerpos).toEqual([
      {
        tipo: "estado_prueba",
        codigo: CODIGO,
        prueba: "bessi",
        estado: "pendiente",
        fecha: FECHA,
      },
    ]);
    expect(await consultarEstadoPruebas(app.contexto.db, persona.id)).toEqual([
      { prueba: "bessi", estado: "pendiente", fecha: null },
    ]);

    await encolar("check", "completado");
    await encolar("bessi", "completado");
    await encolar("big_five", "completado");
    await entregarDesdePacientes(pacientes);

    expect(cuerpos).toEqual([
      {
        tipo: "estado_prueba",
        codigo: CODIGO,
        prueba: "bessi",
        estado: "pendiente",
        fecha: FECHA,
      },
      {
        tipo: "estado_prueba",
        codigo: CODIGO,
        prueba: "check",
        estado: "completado",
        fecha: FECHA,
      },
      {
        tipo: "estado_prueba",
        codigo: CODIGO,
        prueba: "bessi",
        estado: "completado",
        fecha: FECHA,
      },
      {
        tipo: "estado_prueba",
        codigo: CODIGO,
        prueba: "big_five",
        estado: "completado",
        fecha: FECHA,
      },
    ]);
    for (const cuerpo of cuerpos) {
      expect(JSON.stringify(cuerpo)).not.toContain(NOTA);
      expect(JSON.stringify(cuerpo)).not.toContain(RESPUESTA);
      expect(JSON.stringify(cuerpo)).not.toContain(INFORME);
    }

    expect(await consultarEstadoPruebas(app.contexto.db, persona.id)).toEqual([
      { prueba: "bessi", estado: "completado", fecha: FECHA },
      { prueba: "big_five", estado: "completado", fecha: FECHA },
      { prueba: "check", estado: "completado", fecha: FECHA },
    ]);
    const guardado = await app.contexto.db.consultar(
      `select prueba, estado, completada_en from estado_pruebas
        where persona_id = $1 order by prueba`,
      [persona.id],
    );
    expect(guardado).toEqual([
      { prueba: "bessi", estado: "completada", completada_en: new Date(FECHA) },
      {
        prueba: "bigfive",
        estado: "completada",
        completada_en: new Date(FECHA),
      },
      { prueba: "check", estado: "completada", completada_en: new Date(FECHA) },
    ]);
    const enLaApp = await textoDe(app.contexto.db);
    expect(enLaApp).not.toContain(NOTA);
    expect(enLaApp).not.toContain(RESPUESTA);
    expect(enLaApp).not.toContain(INFORME);

    await app.cerrar();
    await pacientes.cerrar();
  });

  it("CP-Q-04 · Pierde el acceso al darla de baja", async () => {
    const { app, pacientes } = await sitios();
    const profesional = await crearProfesional(app.contexto.db);
    const cuenta = "00000000-0000-4000-8000-0000000000c1";
    await pacientes.contexto.db.consultar(
      `insert into profesionales (id, cuenta_id, correo, estado, actualizada_en)
       values ($1, $2, $3, 'activa', $4)`,
      [profesional.id, cuenta, profesional.correo, new Date(AHORA)],
    );
    const { entrar } = await import("../pacientes/servidor/entrada.ts");
    expect(await entrar(pacientes.contexto.db, profesional.id, cuenta)).toBe(
      true,
    );

    await app.contexto.db.consultar(
      "update profesionales set estado = 'baja', baja_en = $2 where id = $1",
      [profesional.id, new Date(AHORA)],
    );
    await app.contexto.db.consultar(
      `insert into mensajes_salida (destino, tipo, datos, clave, creado_en)
       values ('pacientes', 'profesional_baja', $1, $2, $3)`,
      [
        { tipo: "profesional_baja", profesional: profesional.id },
        `profesional_baja:${profesional.id}`,
        new Date(AHORA),
      ],
    );
    const rol = await rolDe(app.contexto.db, {
      id: profesional.persona_id!,
      correo: profesional.correo,
    });
    expect(rol.rol).toBe("builder");
    expect(rol.profesionalId).toBeUndefined();

    vi.stubGlobal("fetch", puente(app, pacientes));
    await entregarAPacientes(app.contexto);

    const [fila] = await pacientes.contexto.db.consultar<{
      estado: string;
      cuenta_id: string | null;
    }>("select estado, cuenta_id from profesionales where id = $1", [
      profesional.id,
    ]);
    expect(fila).toEqual({ estado: "baja", cuenta_id: null });
    expect(await entrar(pacientes.contexto.db, profesional.id, cuenta)).toBe(
      false,
    );

    await app.cerrar();
    await pacientes.cerrar();
  });

  it("CP-Q-15 · El sitio de pacientes no responde", async () => {
    const app = await crearEntorno({ ahora: AHORA });
    const pacientes = await crearEntornoPacientes({ ahora: AHORA });
    const db = app.contexto.db;
    const profesional = await crearProfesional(db);
    const version = await crearModuloPublicado(db, profesional.id);
    const persona = await crearPersona(db);
    const inscripcion = await crearInscripcion(db, persona.id, version.id);
    const sesion = await crearSesion(db, inscripcion, profesional.id, {
      inicia_en: new Date(LUNES_10),
      estado: "confirmada",
    });
    const pago = await crearPago(db, sesion);
    await db.consultar(
      "insert into casillas (profesional_id, inicia_en) values ($1, $2)",
      [profesional.id, LUNES_11],
    );
    const builder: Identidad = {
      id: persona.id,
      correo: persona.correo ?? "builder@ejemplo.com",
      rol: "builder",
    };
    const suyo = app.como(builder);

    vi.stubGlobal("fetch", async () => {
      throw new TypeError("Failed to fetch");
    });
    const lista = await suyo.pedir("GET", "/api/mis-sesiones");
    expect(lista.estado).toBe(200);
    expect(lista.cuerpo.sesiones).toEqual([
      expect.objectContaining({ id: sesion.id, estado: "confirmada" }),
    ]);
    const cobro = await app.contexto.pasarela.cobrar({
      clave: "pago-con-pacientes-caido",
      monto: pago.monto,
      moneda: pago.moneda,
    });
    expect(cobro.estado).toBe("hecha");
    const reserva = await suyo.pedir("POST", "/api/reservas", {
      moduloId: version.modulo_id,
      iniciaEn: LUNES_11,
    });
    expect(reserva.estado).toBe(201);

    const almacen = new Map<string, string>();
    const cliente = crearClienteCheck({
      urlPacientes: URL_PACIENTES,
      cuenta: persona.id,
      pedirPase: async () => ({ pase: "pase-de-ejemplo" }),
      fetch: async () => {
        throw new TypeError("Failed to fetch");
      },
      almacen: {
        getItem: (k) => almacen.get(k) ?? null,
        setItem: (k, v) => void almacen.set(k, v),
        removeItem: (k) => void almacen.delete(k),
      },
    });
    expect(await cliente.leer()).toEqual({
      estado: "no_disponible",
      mensaje: "El check no está disponible por ahora.",
    });

    await entregarAPacientes(app.contexto);
    expect(await pendientes(db)).toBe(1);
    expect(
      await pacientes.contexto.db.consultar("select 1 from asignaciones"),
    ).toEqual([]);

    app.avanzar(esperaReintento(1));
    pacientes.avanzar(esperaReintento(1));
    vi.stubGlobal("fetch", puente(app, pacientes));
    await entregarAPacientes(app.contexto);

    expect(await pendientes(db)).toBe(0);
    expect(
      await pacientes.contexto.db.consultar<{
        codigo: string;
        profesional_id: string;
      }>("select codigo, profesional_id from asignaciones"),
    ).toEqual([{ codigo: persona.codigo_paciente, profesional_id: profesional.id }]);
    const listaDespues = await suyo.pedir("GET", "/api/mis-sesiones");
    expect(listaDespues.estado).toBe(200);
    expect(listaDespues.cuerpo.sesiones).toHaveLength(2);

    await app.cerrar();
    await pacientes.cerrar();
  });

  it("reintenta con más espera, y una baja sale antes sin esperar", async () => {
    const { app, pacientes } = await sitios();
    const t0 = Date.parse(AHORA);
    await app.contexto.db.consultar(
      `insert into mensajes_salida (destino, tipo, datos, clave, creado_en) values
         ('pacientes', 'asignacion', $1, 'asignacion:1', $2),
         ('pacientes', 'profesional_baja', $3, 'baja:1', $4)`,
      [
        { tipo: "asignacion", codigo: CODIGO, profesional: PROFESIONAL },
        new Date(t0),
        { tipo: "profesional_baja", profesional: OTRA },
        new Date(t0 + 1),
      ],
    );
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("Failed to fetch");
    });
    await entregarAPacientes(app.contexto);
    expect(await pendientes(app.contexto.db)).toBe(2);

    let enviados: unknown[] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      enviados.push(JSON.parse(String(init?.body)));
      const solicitud = new Request(input, init);
      return pacientes.atender(solicitud);
    });
    app.avanzar(esperaReintento(1) - 1);
    pacientes.avanzar(esperaReintento(1) - 1);
    await entregarAPacientes(app.contexto);
    expect(enviados).toEqual([
      { tipo: "profesional_baja", profesional: OTRA },
    ]);
    expect(await pendientes(app.contexto.db)).toBe(1);

    enviados = [];
    app.avanzar(1);
    pacientes.avanzar(1);
    await entregarAPacientes(app.contexto);
    expect(enviados).toEqual([
      { tipo: "asignacion", codigo: CODIGO, profesional: PROFESIONAL },
    ]);
    expect(await pendientes(app.contexto.db)).toBe(0);

    await app.cerrar();
    await pacientes.cerrar();
  });

  it("si un builder falla, el otro sigue, y el mismo espera su orden", async () => {
    const { app, pacientes } = await sitios();
    const t0 = Date.parse(AHORA);
    const codigoB = "00000000-0000-4000-8000-0000000000b2";
    await app.contexto.db.consultar(
      `insert into mensajes_salida (destino, tipo, datos, clave, creado_en) values
         ('pacientes', 'asignacion', $1, 'a1', $2),
         ('pacientes', 'asignacion', $3, 'b1', $4),
         ('pacientes', 'borrar_builder', $5, 'a2', $6)`,
      [
        { tipo: "asignacion", codigo: CODIGO, profesional: PROFESIONAL },
        new Date(t0),
        { tipo: "asignacion", codigo: codigoB, profesional: PROFESIONAL },
        new Date(t0 + 1),
        { tipo: "borrar_builder", codigo: CODIGO },
        new Date(t0 + 2),
      ],
    );
    app.avanzar(2);
    pacientes.avanzar(2);
    let fallos = 1;
    const enviados: unknown[] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      if (fallos > 0) {
        fallos -= 1;
        return new Response(null, { status: 503 });
      }
      enviados.push(JSON.parse(String(init?.body)));
      return pacientes.atender(new Request(input, init));
    });
    await entregarAPacientes(app.contexto);
    expect(enviados).toEqual([
      { tipo: "asignacion", codigo: codigoB, profesional: PROFESIONAL },
    ]);
    expect(await pendientes(app.contexto.db)).toBe(2);

    app.avanzar(esperaReintento(1));
    pacientes.avanzar(esperaReintento(1));
    await entregarAPacientes(app.contexto);
    expect(enviados).toEqual([
      { tipo: "asignacion", codigo: codigoB, profesional: PROFESIONAL },
      { tipo: "asignacion", codigo: CODIGO, profesional: PROFESIONAL },
      { tipo: "borrar_builder", codigo: CODIGO },
    ]);
    expect(await pendientes(app.contexto.db)).toBe(0);

    await app.cerrar();
    await pacientes.cerrar();
  });

  it("un acceso llega como registro, y bigfive se traduce al enviarlo", async () => {
    const { app, pacientes } = await sitios();
    const profesional = await crearProfesional(app.contexto.db);
    await pacientes.contexto.db.consultar(
      "insert into profesionales (id, estado) values ($1, 'activa')",
      [profesional.id],
    );
    await pacientes.contexto.db.consultar(
      `insert into mensajes_salida (tipo, datos, creado_en) values
         ('acceso', $1, $2),
         ('estado_prueba', $3, $4)`,
      [
        {
          profesional_id: profesional.id,
          codigo: CODIGO,
          accion: "escribir_nota",
          en: FECHA,
        },
        new Date(AHORA),
        { codigo: CODIGO, prueba: "bigfive", estado: "completado", fecha: FECHA },
        new Date(Date.parse(AHORA) + 1),
      ],
    );
    const persona = await crearPersona(app.contexto.db, {
      codigo_paciente: CODIGO,
    });
    const cuerpos: unknown[] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      cuerpos.push(JSON.parse(String(init?.body)));
      return app.atender(new Request(input, init));
    });
    app.avanzar(1);
    pacientes.avanzar(1);
    const { entregarAApp } = await import("../pacientes/servidor/salida.ts");
    await entregarAApp(pacientes.contexto);
    expect(cuerpos).toEqual([
      {
        tipo: "acceso",
        profesional: profesional.id,
        codigo: CODIGO,
        accion: "cambiar",
        fecha: FECHA,
      },
      {
        tipo: "estado_prueba",
        codigo: CODIGO,
        prueba: "big_five",
        estado: "completado",
        fecha: FECHA,
      },
    ]);
    expect(
      await app.contexto.db.consultar(
        "select profesional_id, codigo_paciente, accion, en from accesos_pacientes",
      ),
    ).toEqual([
      {
        profesional_id: profesional.id,
        codigo_paciente: CODIGO,
        accion: "cambiar",
        en: new Date(FECHA),
      },
    ]);
    expect(await consultarEstadoPruebas(app.contexto.db, persona.id)).toEqual([
      { prueba: "big_five", estado: "completado", fecha: FECHA },
    ]);
    const enLaApp = await textoDe(app.contexto.db);
    expect(enLaApp).not.toContain("escribir_nota");

    await app.cerrar();
    await pacientes.cerrar();
  });

  it("una petición sin firma no guarda el estado", async () => {
    const app = await crearEntorno({ ahora: AHORA });
    const persona = await crearPersona(app.contexto.db, {
      codigo_paciente: CODIGO,
    });
    const cuerpo = {
      tipo: "estado_prueba",
      codigo: CODIGO,
      prueba: "check",
      estado: "completado",
      fecha: FECHA,
    };
    const sinFirma = await app.pedir("POST", RUTA_ENTRADA, cuerpo);
    expect(sinFirma.estado).toBe(401);
    expect(
      await app.contexto.db.consultar("select 1 from estado_pruebas"),
    ).toEqual([]);

    const texto = JSON.stringify(cuerpo);
    const encabezados = await firmarPeticion(
      { metodo: "POST", ruta: RUTA_ENTRADA, cuerpo: texto },
      CLAVE_PACIENTES,
      Date.parse(AHORA),
    );
    const conFirma = await app.pedir("POST", RUTA_ENTRADA, texto, encabezados);
    expect(conFirma.estado).toBe(204);
    expect(await consultarEstadoPruebas(app.contexto.db, persona.id)).toEqual([
      { prueba: "check", estado: "completado", fecha: FECHA },
    ]);
    const otraVez = await app.pedir("POST", RUTA_ENTRADA, texto, encabezados);
    expect(otraVez.estado).toBe(204);
    await app.contexto.db.consultar(
      "update estado_pruebas set estado = 'sin_empezar', completada_en = null where persona_id = $1",
      [persona.id],
    );
    const reintento = await app.pedir("POST", RUTA_ENTRADA, texto, encabezados);
    expect(reintento.estado).toBe(204);
    expect(await consultarEstadoPruebas(app.contexto.db, persona.id)).toEqual([
      { prueba: "check", estado: "pendiente", fecha: null },
    ]);

    await app.cerrar();
  });
});

async function entregarDesdePacientes(pacientes: {
  atender: Entorno["atender"];
  contexto: { db: Db; reloj: () => Date };
}) {
  const { entregarAApp } = await import("../pacientes/servidor/salida.ts");
  await entregarAApp(pacientes.contexto);
}
