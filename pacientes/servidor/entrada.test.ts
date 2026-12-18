import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { firmarPeticion } from "../../compartido/firma.ts";
import { crearEntorno as crearEntornoApp } from "../../pruebas/entorno.ts";
import {
  crearPersona,
  crearProfesional,
  crearSesion,
  crearInscripcion,
  crearModuloPublicado,
} from "../../pruebas/semillas.ts";
import type { Db } from "../../servidor/comun/db.ts";
import { crearEntorno, type Entorno } from "../pruebas/entorno.ts";
import { sembrar } from "../pruebas/semillas.ts";
import { RUTA_ENTRADA } from "./entrada.ts";
import { pedirNombres } from "./salida.ts";

const AHORA = "2026-12-17T12:00:00.000Z";
const URL_APP = "https://app.ejemplo.com";
const CLAVE_APP = "clave-de-prueba-app-a-pacientes-0001";
const CLAVE_PACIENTES = "clave-de-prueba-pacientes-a-app-0003";

const CODIGO = "00000000-0000-4000-8000-0000000000b1";
const OTRO_CODIGO = "00000000-0000-4000-8000-0000000000b2";
const PROFESIONAL = "00000000-0000-4000-8000-0000000000a1";

beforeAll(() => {
  vi.stubEnv("FSH_FIRMA_APP_A_PACIENTES", CLAVE_APP);
  vi.stubEnv("FSH_FIRMA_PACIENTES_A_APP", CLAVE_PACIENTES);
  vi.stubEnv("FSH_URL_APP", URL_APP);
});
afterAll(() => {
  vi.unstubAllEnvs();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

async function firmado(
  entorno: Entorno,
  cuerpo: unknown,
  id = crypto.randomUUID(),
  clave = CLAVE_APP,
) {
  const texto = JSON.stringify(cuerpo);
  const encabezados = await firmarPeticion(
    { metodo: "POST", ruta: RUTA_ENTRADA, cuerpo: texto, id },
    clave,
    entorno.contexto.reloj().getTime(),
  );
  return {
    id,
    respuesta: await entorno.pedir("POST", RUTA_ENTRADA, texto, encabezados),
  };
}

async function contar(db: Db, tabla: string) {
  const [{ n }] = await db.consultar<{ n: number }>(
    `select count(*)::int as n from ${tabla}`,
  );
  return n;
}

describe("entrada del sitio de pacientes", () => {
  it("un mensaje repetido no se aplica dos veces", async () => {
    const entorno = await crearEntorno({ ahora: AHORA });
    const semillas = await sembrar(entorno.contexto.db);
    const id = crypto.randomUUID();
    const cuerpo = { tipo: "borrar_builder", codigo: semillas.codigo };
    expect((await firmado(entorno, cuerpo, id)).respuesta.estado).toBe(204);
    expect(await contar(entorno.contexto.db, "checks")).toBe(0);
    expect(await contar(entorno.contexto.db, "notas")).toBe(0);
    expect(await contar(entorno.contexto.db, "pruebas")).toBe(0);
    expect(await contar(entorno.contexto.db, "asignaciones")).toBe(0);

    await entorno.contexto.db.consultar(
      `insert into checks (codigo, version, respuestas, resultado, completado_en)
       values ($1, 'v1', '[]', '{}', $2)`,
      [semillas.codigo, new Date(AHORA)],
    );
    expect((await firmado(entorno, cuerpo, id)).respuesta.estado).toBe(204);
    expect(await contar(entorno.contexto.db, "checks")).toBe(1);
    expect(await contar(entorno.contexto.db, "mensajes_recibidos")).toBe(1);

    await entorno.cerrar();
  });

  it("uno sin firma no cambia nada", async () => {
    const entorno = await crearEntorno({ ahora: AHORA });
    await sembrar(entorno.contexto.db);
    const antes = await contar(entorno.contexto.db, "checks");
    const sinFirma = await entorno.pedir("POST", RUTA_ENTRADA, {
      tipo: "borrar_builder",
      codigo: CODIGO,
    });
    expect(sinFirma.estado).toBe(401);
    expect(await contar(entorno.contexto.db, "checks")).toBe(antes);
    expect(await contar(entorno.contexto.db, "mensajes_recibidos")).toBe(0);

    const texto = JSON.stringify({
      tipo: "borrar_builder",
      codigo: CODIGO,
    });
    const encabezados = await firmarPeticion(
      { metodo: "POST", ruta: RUTA_ENTRADA, cuerpo: texto },
      CLAVE_APP,
      Date.parse(AHORA),
    );
    encabezados["x-fsh-firma"] = "a".repeat(43);
    const mal = await entorno.pedir("POST", RUTA_ENTRADA, texto, encabezados);
    expect(mal.estado).toBe(401);
    expect(await contar(entorno.contexto.db, "checks")).toBe(antes);

    await entorno.cerrar();
  });

  it("una asignación que llega antes que el alta se conserva", async () => {
    const entorno = await crearEntorno({ ahora: AHORA });
    const asignacion = await firmado(entorno, {
      tipo: "asignacion",
      codigo: CODIGO,
      profesional: PROFESIONAL,
    });
    expect(asignacion.respuesta.estado).toBe(204);
    expect(
      await entorno.contexto.db.consultar(
        "select codigo, profesional_id from asignaciones",
      ),
    ).toEqual([{ codigo: CODIGO, profesional_id: PROFESIONAL }]);
    expect(await contar(entorno.contexto.db, "profesionales")).toBe(0);

    const alta = await firmado(entorno, {
      tipo: "profesional_activa",
      profesional: PROFESIONAL,
    });
    expect(alta.respuesta.estado).toBe(204);
    expect(
      await entorno.contexto.db.consultar(
        "select id, estado from profesionales",
      ),
    ).toEqual([{ id: PROFESIONAL, estado: "activa" }]);
    expect(await contar(entorno.contexto.db, "asignaciones")).toBe(1);

    await entorno.cerrar();
  });

  it("borrar_builder borra toda la carpeta y deja a la profesional", async () => {
    const entorno = await crearEntorno({ ahora: AHORA });
    const semillas = await sembrar(entorno.contexto.db);
    const respuesta = await firmado(entorno, {
      tipo: "borrar_builder",
      codigo: semillas.codigo,
    });
    expect(respuesta.respuesta.estado).toBe(204);
    for (const tabla of ["checks", "pruebas", "enlaces", "notas", "asignaciones"]) {
      expect(await contar(entorno.contexto.db, tabla)).toBe(0);
    }
    expect(await contar(entorno.contexto.db, "profesionales")).toBe(2);

    await entorno.cerrar();
  });

  it("pedir nombres de builders ajenos no los devuelve y no se guardan", async () => {
    const app = await crearEntornoApp({ ahora: AHORA });
    const pacientes = await crearEntorno({ ahora: AHORA });
    const profesional = await crearProfesional(app.contexto.db, {
      nombre: "Profesional 1",
    });
    const otra = await crearProfesional(app.contexto.db, {
      nombre: "Profesional 2",
    });
    const version = await crearModuloPublicado(app.contexto.db, profesional.id);
    const otraVersion = await crearModuloPublicado(app.contexto.db, otra.id);
    const propio = await crearPersona(app.contexto.db, {
      nombre: "Builder Uno",
      codigo_paciente: CODIGO,
    });
    const ajeno = await crearPersona(app.contexto.db, {
      nombre: "Builder Dos",
      codigo_paciente: OTRO_CODIGO,
    });
    const inscripcion = await crearInscripcion(
      app.contexto.db,
      propio.id,
      version.id,
    );
    const inscripcionAjena = await crearInscripcion(
      app.contexto.db,
      ajeno.id,
      otraVersion.id,
    );
    await crearSesion(app.contexto.db, inscripcion, profesional.id);
    await crearSesion(app.contexto.db, inscripcionAjena, otra.id, {
      inicia_en: new Date("2026-12-22T14:00:00.000Z"),
    });

    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) =>
      app.atender(new Request(input, init)),
    );
    const nombres = await pedirNombres(pacientes.contexto, profesional.id, [
      CODIGO,
      OTRO_CODIGO,
    ]);
    expect(nombres).toEqual([{ codigo: CODIGO, nombre: "Builder Uno" }]);

    const directo = await firmado(
      app as unknown as Entorno,
      {
        tipo: "nombres",
        profesional: profesional.id,
        codigos: [CODIGO, OTRO_CODIGO],
      },
      crypto.randomUUID(),
      CLAVE_PACIENTES,
    );
    expect(directo.respuesta.estado).toBe(200);
    expect(directo.respuesta.cuerpo.nombres).toEqual([
      { codigo: CODIGO, nombre: "Builder Uno" },
    ]);

    const texto = await todo(pacientes.contexto.db);
    expect(texto).not.toContain("Builder Uno");
    expect(texto).not.toContain("Builder Dos");

    vi.stubGlobal("fetch", async () => {
      throw new TypeError("Failed to fetch");
    });
    const caido = await pedirNombres(pacientes.contexto, profesional.id, [
      CODIGO,
    ]);
    expect(caido).toEqual([{ codigo: CODIGO, nombre: `Builder ${CODIGO.slice(-4)}` }]);
    expect(await todo(pacientes.contexto.db)).not.toContain("Builder");

    await app.cerrar();
    await pacientes.cerrar();
  });
});

async function todo(db: Db) {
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
