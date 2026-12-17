import { exportPKCS8, exportSPKI, generateKeyPair, type CryptoKey } from "jose";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { validarMensaje } from "../../compartido/contrato.ts";
import {
  VARIABLE_PRIVADA,
  VARIABLE_PUBLICA,
  emitirPase,
} from "../../compartido/pase.ts";
import { crearEntorno as crearEntornoApp } from "../../pruebas/entorno.ts";
import { crearPersona } from "../../pruebas/semillas.ts";
import type { Db } from "../../servidor/comun/db.ts";
import { crearEntorno, type Entorno } from "../pruebas/entorno.ts";
import { consultaPreviaCheck, VARIABLE_ORIGEN } from "./check.rutas.ts";

const APP = "https://app.ejemplo.com";
const AHORA = Date.parse("2026-12-17T12:00:00Z");
const CODIGO = "00000000-0000-4000-8000-0000000000b1";
const OTRO = "00000000-0000-4000-8000-0000000000b2";
// Un patrón poco común, para buscarlo en las bases.
const RESPUESTAS = [5, 1, 4, 2, 3, 3, 2, 4, 1, 5];
const NUEVAS = [4, 4, 4, 4, 4, 4, 4, 4, 4, 4];

let privada: CryptoKey;

beforeAll(async () => {
  const par = await generateKeyPair("ES256", { extractable: true });
  privada = par.privateKey;
  vi.stubEnv(VARIABLE_PRIVADA, await exportPKCS8(par.privateKey));
  vi.stubEnv(VARIABLE_PUBLICA, await exportSPKI(par.publicKey));
  vi.stubEnv(VARIABLE_ORIGEN, APP);
});
afterAll(() => {
  vi.unstubAllEnvs();
});

const pase = (codigo = CODIGO, ahora = AHORA, clave = privada) =>
  emitirPase({ codigo, uso: "check" }, clave, ahora);

const cabeceras = (paseDado: string, origen = APP) => ({
  origin: origen,
  authorization: `Bearer ${paseDado}`,
});

const enviar = async (
  entorno: Entorno,
  respuestas: unknown = RESPUESTAS,
  paseDado?: string,
) =>
  entorno.pedir(
    "PUT",
    "/api/check",
    { version: "hsc-v1", respuestas },
    cabeceras(paseDado ?? (await pase())),
  );

const leer = async (entorno: Entorno, paseDado?: string) =>
  entorno.pedir(
    "GET",
    "/api/check",
    undefined,
    cabeceras(paseDado ?? (await pase())),
  );

/** Filas de todas las tablas de una base, como texto. El volcado va en una consulta. */
async function todoComoTexto(db: Db): Promise<string[]> {
  const tablas = await db.consultar<{ tabla: string }>(
    `select table_name as tabla from information_schema.tables
      where table_schema = 'public' and table_type = 'BASE TABLE'`,
  );
  if (tablas.length === 0) return [];
  const uniones = tablas
    .map(({ tabla }) => {
      const citada = `"${tabla.replaceAll('"', '""')}"`;
      const etiqueta = tabla.replaceAll("'", "''");
      return `select '${etiqueta}: ' || t::text as fila from ${citada} t`;
    })
    .join(" union all ");
  const leidas = await db.consultar<{ fila: string }>(uniones);
  return leidas.map((l) => l.fila);
}

describe("check en el sitio de pacientes", () => {
  // Las dos bases a la vez. Con la suite en paralelo, en un equipo cargado
  // los 30 s de siempre no alcanzan para levantarlas.
  it(
    "CP-B-07 · Dónde se guardan las respuestas",
    async () => {
      const app = await crearEntornoApp();
      const persona = await crearPersona(app.contexto.db);
      const { cuerpo: dePase } = await app
        .como({ id: persona.id, correo: persona.correo!, rol: "builder" })
        .pedir("POST", "/api/pase-check");

      const pacientes = await crearEntorno();
      const respuesta = await enviar(pacientes, RESPUESTAS, dePase.pase);
      expect(respuesta.estado).toBe(200);
      expect(respuesta.cuerpo).toEqual({
        version: "hsc-v1",
        respuestas: RESPUESTAS,
        resultado: { runtime: 6, api: 6, merge: 6, firewall: 6, fork: 6 },
        completado_en: "2026-12-17T12:00:00.000Z",
      });

      // Las respuestas están en esta base, con el código del builder.
      const [check] = await pacientes.contexto.db.consultar<{
        respuestas: number[];
      }>("select respuestas from checks where codigo = $1", [
        persona.codigo_paciente,
      ]);
      expect(check.respuestas).toEqual(RESPUESTAS);

      // Y en ninguna tabla de la app.
      const enLaApp = (await todoComoTexto(app.contexto.db)).filter(
        (fila) =>
          fila.includes(RESPUESTAS.join(",")) ||
          fila.includes(RESPUESTAS.join(", ")) ||
          fila.includes("hsc-v1"),
      );
      expect(enLaApp).toEqual([]);
    },
    120_000,
  );

  it("CP-B-05 · Repetir el check", async () => {
    const entorno = await crearEntorno();
    expect((await enviar(entorno)).estado).toBe(200);
    entorno.avanzar(60 * 60_000);
    const otra = await enviar(
      entorno,
      NUEVAS,
      await pase(CODIGO, AHORA + 60 * 60_000),
    );
    expect(otra.estado).toBe(200);

    const leido = await leer(entorno, await pase(CODIGO, AHORA + 60 * 60_000));
    expect(leido.cuerpo.check).toEqual({
      version: "hsc-v1",
      respuestas: NUEVAS,
      resultado: { runtime: 8, api: 8, merge: 8, firewall: 8, fork: 8 },
      completado_en: "2026-12-17T13:00:00.000Z",
    });
    const filas = await entorno.contexto.db.consultar(
      "select 1 from checks where codigo = $1",
      [CODIGO],
    );
    expect(filas).toHaveLength(1);
  });

  it("avisa a la app solo el estado y la fecha, con un mensaje del contrato", async () => {
    const entorno = await crearEntorno();
    await enviar(entorno);
    const mensajes = await entorno.contexto.db.consultar<{
      tipo: string;
      datos: Record<string, unknown>;
    }>("select tipo, datos from mensajes_salida");
    expect(mensajes).toEqual([
      {
        tipo: "estado_prueba",
        datos: {
          codigo: CODIGO,
          prueba: "check",
          estado: "completado",
          fecha: "2026-12-17T12:00:00.000Z",
        },
      },
    ]);
    const [{ tipo, datos }] = mensajes;
    expect(validarMensaje("a_app", { tipo, ...datos }).ok).toBe(true);
  });

  it("un builder lee solo el suyo", async () => {
    const entorno = await crearEntorno();
    await enviar(entorno);
    const ajeno = await leer(entorno, await pase(OTRO));
    expect(ajeno.estado).toBe(200);
    expect(ajeno.cuerpo).toEqual({ check: null });
    expect((await leer(entorno)).cuerpo.check.respuestas).toEqual(RESPUESTAS);
  });

  it.each([
    ["9 respuestas", { version: "hsc-v1", respuestas: RESPUESTAS.slice(1) }],
    ["11 respuestas", { version: "hsc-v1", respuestas: [...RESPUESTAS, 3] }],
    ["un 0", { version: "hsc-v1", respuestas: [0, ...RESPUESTAS.slice(1)] }],
    ["un 6", { version: "hsc-v1", respuestas: [6, ...RESPUESTAS.slice(1)] }],
    [
      "un decimal",
      { version: "hsc-v1", respuestas: [2.5, ...RESPUESTAS.slice(1)] },
    ],
    [
      "un texto",
      { version: "hsc-v1", respuestas: ["3", ...RESPUESTAS.slice(1)] },
    ],
    ["otra versión", { version: "hsc-v0", respuestas: RESPUESTAS }],
    [
      "un campo de más",
      { version: "hsc-v1", respuestas: RESPUESTAS, resultado: {} },
    ],
  ])("rechaza %s y no guarda nada", async (_caso, cuerpo) => {
    const entorno = await crearEntorno();
    const respuesta = await entorno.pedir(
      "PUT",
      "/api/check",
      cuerpo,
      cabeceras(await pase()),
    );
    expect(respuesta.estado).toBe(422);
    expect(await entorno.contexto.db.consultar("select 1 from checks")).toEqual(
      [],
    );
    expect(
      await entorno.contexto.db.consultar("select 1 from mensajes_salida"),
    ).toEqual([]);
  });

  describe("pase", () => {
    it("sin pase, vencido o firmado con otra clave: no entra", async () => {
      const entorno = await crearEntorno();
      const sinPase = await entorno.pedir(
        "PUT",
        "/api/check",
        { version: "hsc-v1", respuestas: RESPUESTAS },
        { origin: APP },
      );
      expect(sinPase.estado).toBe(401);

      const viejo = await pase(CODIGO, AHORA - 10 * 60_000 - 1000);
      const vencido = await enviar(entorno, RESPUESTAS, viejo);
      expect(vencido.estado).toBe(401);
      expect(vencido.cuerpo.error.codigo).toBe("pase_vencido");

      const ajena = (await generateKeyPair("ES256")).privateKey;
      const falso = await enviar(
        entorno,
        RESPUESTAS,
        await pase(CODIGO, AHORA, ajena),
      );
      expect(falso.estado).toBe(401);

      expect(
        await entorno.contexto.db.consultar("select 1 from checks"),
      ).toEqual([]);
    });

    it("un pase en la dirección no sirve", async () => {
      const entorno = await crearEntorno();
      const respuesta = await entorno.pedir(
        "GET",
        `/api/check?pase=${await pase()}`,
        undefined,
        { origin: APP },
      );
      expect(respuesta.estado).toBe(401);
    });
  });

  describe("origen", () => {
    it("acepta solo el de la app y le responde con permiso de CORS", async () => {
      const entorno = await crearEntorno();
      const deOtro = await entorno.pedir(
        "PUT",
        "/api/check",
        { version: "hsc-v1", respuestas: RESPUESTAS },
        cabeceras(await pase(), "https://otro.ejemplo.com"),
      );
      expect(deOtro.estado).toBe(403);
      expect(deOtro.cabeceras.get("access-control-allow-origin")).toBeNull();

      const sinOrigen = await entorno.pedir("GET", "/api/check", undefined, {
        authorization: `Bearer ${await pase()}`,
      });
      expect(sinOrigen.estado).toBe(403);

      const bien = await enviar(entorno);
      expect(bien.cabeceras.get("access-control-allow-origin")).toBe(APP);
      expect(bien.cabeceras.get("cache-control")).toBe("no-store");
    });

    it("un error también llega con permiso de CORS, para que la app lo lea", async () => {
      const entorno = await crearEntorno();
      const vencido = await enviar(
        entorno,
        RESPUESTAS,
        await pase(CODIGO, AHORA - 11 * 60_000),
      );
      expect(vencido.cabeceras.get("access-control-allow-origin")).toBe(APP);
    });

    it("la consulta previa del navegador se permite solo desde la app", () => {
      const consulta = (origen: string) =>
        consultaPreviaCheck(
          new Request("https://pacientes.ejemplo.com/api/check", {
            method: "OPTIONS",
            headers: { origin: origen },
          }),
        );
      const bien = consulta(APP);
      expect(bien.status).toBe(204);
      expect(bien.headers.get("access-control-allow-origin")).toBe(APP);
      expect(bien.headers.get("access-control-allow-methods")).toBe("GET, PUT");
      expect(consulta("https://otro.ejemplo.com").status).toBe(403);
    });

    it("sin origen configurado, el check no está disponible", async () => {
      const entorno = await crearEntorno();
      vi.stubEnv(VARIABLE_ORIGEN, "");
      try {
        const respuesta = await enviar(entorno);
        expect(respuesta.estado).toBe(503);
        expect(respuesta.cuerpo.error.codigo).toBe("no_disponible");
      } finally {
        vi.stubEnv(VARIABLE_ORIGEN, APP);
      }
    });
  });

  it("las respuestas no se escriben en los registros", async () => {
    const espias = (["log", "info", "warn", "error", "debug"] as const).map(
      (metodo) => vi.spyOn(console, metodo).mockImplementation(() => {}),
    );
    try {
      const entorno = await crearEntorno();
      await enviar(entorno);
      await enviar(entorno, [...RESPUESTAS.slice(1), 9]);
      await leer(entorno);
      await enviar(entorno, RESPUESTAS, "no-es-un-pase");
      // Una falla interna se registra sin el contenido.
      await entorno.contexto.db.consultar("drop table checks cascade");
      expect((await enviar(entorno)).estado).toBe(500);

      const escrito = JSON.stringify(espias.flatMap((e) => e.mock.calls));
      expect(escrito).not.toContain(RESPUESTAS.join(","));
      expect(escrito).not.toContain("hsc-v1");
    } finally {
      for (const espia of espias) espia.mockRestore();
    }
  });
});
