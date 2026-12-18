import { createHash, randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { validarMensaje } from "../../compartido/contrato.ts";
import type { Db } from "../../servidor/comun/db.ts";
import { SEMILLAS } from "../pruebas/semillas.ts";
import {
  crearEntorno,
  profesional,
  type Entorno,
} from "../pruebas/entorno.ts";
import {
  VIGENCIA_MS,
  clasificarEnlace,
  reiniciarIntentos,
  usarInstrumentos,
  type Instrumento,
} from "./enlaces.ts";

const INICIO = "2026-12-17T12:00:00.000Z";
const VENCE = "2026-12-18T12:00:00.000Z";
const DIA_MS = 24 * 60 * 60 * 1000;
const HORA_MS = 60 * 60 * 1000;

/** Preguntas inventadas: este build no trae el BESSI ni el Big Five. */
const INVENTADOS: Instrumento[] = [
  {
    id: "bessi",
    preguntas: [
      { id: "b1", texto: "Pregunta inventada de la primera prueba" },
    ],
    opciones: [
      { id: "si", texto: "Opción inventada sí" },
      { id: "no", texto: "Opción inventada no" },
    ],
  },
  {
    id: "bigfive",
    preguntas: [
      { id: "f1", texto: "Pregunta inventada de la segunda prueba" },
    ],
    opciones: [
      { id: "a", texto: "Opción inventada A" },
      { id: "b", texto: "Opción inventada B" },
    ],
  },
];

const RESPUESTAS = {
  bessi: { b1: "si" },
  bigfive: { f1: "a" },
};

const QUIEN = profesional(
  SEMILLAS.profesionalId,
  "profesional1@ejemplo.com",
);

const MENSAJE_VENCE =
  "Pide uno nuevo a tu profesional. Puedes hacerlo en el chat de tu sesión.";
const MENSAJE_USADO =
  "Se usa una sola vez y no muestra tus respuestas. Tu profesional te dará la devolución en las sesiones.";
const MENSAJE_COMPLETAS =
  "Este builder ya completó las pruebas. No hace falta otro enlace.";
const MENSAJE_INVALIDO =
  "Pide uno nuevo a tu profesional. Puedes hacerlo en el chat de tu sesión.";

let entorno: Entorno;

beforeEach(async () => {
  usarInstrumentos(INVENTADOS);
  reiniciarIntentos();
  entorno = await crearEntorno({ identidad: QUIEN, ahora: INICIO });
  await entorno.contexto.db.consultar(
    `insert into profesionales (id, correo, estado) values
       ($1, 'profesional1@ejemplo.com', 'activa'),
       ($2, 'profesional2@ejemplo.com', 'activa')`,
    [SEMILLAS.profesionalId, SEMILLAS.otraProfesionalId],
  );
  await entorno.contexto.db.consultar(
    `insert into asignaciones (codigo, profesional_id) values ($1, $2)`,
    [SEMILLAS.codigo, SEMILLAS.profesionalId],
  );
  return () => entorno.cerrar();
});

afterEach(() => {
  usarInstrumentos([]);
  reiniciarIntentos();
});

function cabeceras(secreto: string, agente = "prueba-enlace") {
  return { "user-agent": agente, "fsh-enlace": secreto };
}

async function crear(agente = "prueba-crear") {
  return entorno.pedir(
    "POST",
    "/api/enlaces",
    { codigo: SEMILLAS.codigo },
    { "user-agent": agente },
  );
}

async function abrir(secreto: string, agente = "prueba-abrir") {
  return entorno.pedir("GET", "/api/pruebas", undefined, cabeceras(secreto, agente));
}

async function responder(
  secreto: string,
  respuestas: unknown = RESPUESTAS,
  agente = "prueba-responder",
) {
  return entorno.pedir(
    "POST",
    "/api/pruebas",
    { respuestas },
    cabeceras(secreto, agente),
  );
}

/** Every row of every table, as text. One query, so the secret cannot hide. */
async function todoComoTexto(db: Db): Promise<string> {
  const tablas = await db.consultar<{ tabla: string }>(
    `select table_name as tabla from information_schema.tables
      where table_schema = 'public' and table_type = 'BASE TABLE'`,
  );
  const uniones = tablas
    .map(({ tabla }) => {
      const citada = `"${tabla.replaceAll('"', '""')}"`;
      const etiqueta = tabla.replaceAll("'", "''");
      return `select '${etiqueta}: ' || t::text as fila from ${citada} t`;
    })
    .join(" union all ");
  const leidas = await db.consultar<{ fila: string }>(uniones);
  return leidas.map((fila) => fila.fila).join("\n");
}

function sinDatosDeMas(cuerpo: unknown) {
  const json = JSON.stringify(cuerpo);
  expect(json).not.toContain("Pregunta inventada");
  expect(json).not.toContain("Opción inventada");
  expect(json).not.toContain(SEMILLAS.codigo);
  expect(json).not.toContain(SEMILLAS.profesionalId);
  expect(json).not.toContain("ejemplo.com");
  expect(json).not.toContain("puntaje");
}

describe("enlace de pruebas", () => {
  it("la vigencia es de 24 h y el límite es exacto", () => {
    expect(VIGENCIA_MS).toBe(DIA_MS);
    const creado = new Date(INICIO);
    const venceEn = new Date(creado.getTime() + VIGENCIA_MS);
    const abierto = {
      venceEn,
      usadoEn: null,
      anuladoEn: null,
    };
    expect(
      clasificarEnlace(abierto, new Date(venceEn.getTime() - 1000)),
    ).toBe("bienvenida");
    expect(clasificarEnlace(abierto, venceEn)).toBe("vencido");
    expect(
      clasificarEnlace(abierto, new Date(venceEn.getTime() + 1000)),
    ).toBe("vencido");
    expect(
      clasificarEnlace(
        { venceEn, usadoEn: creado, anuladoEn: null },
        new Date(venceEn.getTime() + 1000),
      ),
    ).toBe("usado");
    expect(
      clasificarEnlace(
        { venceEn, usadoEn: null, anuladoEn: creado },
        creado,
      ),
    ).toBe("no_valido");
    expect(clasificarEnlace(null, creado)).toBe("no_valido");
  });

  it("CP-Q-06 · Enlace vencido o ya usado", async () => {
    const alta = await crear();
    expect(alta.estado).toBe(200);
    const secreto = alta.cuerpo.secreto as string;

    entorno.avanzar(DIA_MS - 1000);
    const vigente = await abrir(secreto);
    expect(vigente.estado).toBe(200);
    expect(vigente.cuerpo.estado).toBe("bienvenida");
    expect(JSON.stringify(vigente.cuerpo)).toContain(
      "Pregunta inventada de la primera prueba",
    );

    entorno.avanzar(1000);
    const vencido = await abrir(secreto);
    expect(vencido.estado).toBe(200);
    expect(vencido.cuerpo).toEqual({
      estado: "vencido",
      titulo: "Este enlace ya venció",
      mensaje: MENSAJE_VENCE,
    });
    sinDatosDeMas(vencido.cuerpo);

    entorno.avanzar(1000);
    const despues = await abrir(secreto);
    expect(despues.cuerpo).toEqual({
      estado: "vencido",
      titulo: "Este enlace ya venció",
      mensaje: MENSAJE_VENCE,
    });

    const otra = await crear("prueba-crear-2");
    const nuevo = otra.cuerpo.secreto as string;
    const enviado = await responder(nuevo, RESPUESTAS, "prueba-responder-usado");
    expect(enviado.estado).toBe(200);
    const usado = await abrir(nuevo, "prueba-abrir-usado");
    expect(usado.estado).toBe(200);
    expect(usado.cuerpo).toEqual({
      estado: "usado",
      titulo: "Ya respondiste con este enlace",
      mensaje: MENSAJE_USADO,
    });
    sinDatosDeMas(usado.cuerpo);

    const desconocido = await abrir(
      randomBytes(32).toString("base64url"),
      "prueba-abrir-malo",
    );
    expect(desconocido.cuerpo).toEqual({
      estado: "no_valido",
      titulo: "Este enlace no es válido",
      mensaje: MENSAJE_INVALIDO,
    });
    sinDatosDeMas(desconocido.cuerpo);
  });

  it("dos envíos a la vez guardan una sola vez", async () => {
    const alta = await crear();
    const secreto = alta.cuerpo.secreto as string;
    const otra = {
      bessi: { b1: "no" },
      bigfive: { f1: "b" },
    };
    const [primera, segunda] = await Promise.all([
      responder(secreto, RESPUESTAS, "prueba-carrera"),
      responder(secreto, otra, "prueba-carrera"),
    ]);
    const exitos = [primera, segunda].filter((r) => r.estado === 200);
    expect(exitos).toHaveLength(1);
    expect(exitos[0].cuerpo).toEqual({ estado: "terminado" });
    const fallo = [primera, segunda].find((r) => r.estado !== 200);
    expect(fallo?.estado).toBe(409);
    expect(JSON.stringify(fallo?.cuerpo)).not.toContain("Pregunta inventada");
    expect(JSON.stringify(fallo?.cuerpo)).not.toContain(SEMILLAS.codigo);

    const pruebas = await entorno.contexto.db.consultar<{
      prueba: string;
      respuestas: Record<string, string>;
    }>(
      `select prueba, respuestas from pruebas where codigo = $1 order by prueba`,
      [SEMILLAS.codigo],
    );
    expect(pruebas.map((fila) => fila.prueba)).toEqual(["bessi", "bigfive"]);
    const deBessi = pruebas[0].respuestas.b1;
    const deCinco = pruebas[1].respuestas.f1;
    const coherente =
      (deBessi === "si" && deCinco === "a") ||
      (deBessi === "no" && deCinco === "b");
    expect(coherente).toBe(true);

    const avisos = await entorno.contexto.db.consultar<{
      tipo: string;
      datos: { prueba: string };
    }>(
      `select tipo, datos from mensajes_salida where tipo = 'estado_prueba' order by id`,
    );
    expect(avisos).toHaveLength(2);
    expect(avisos.map((fila) => fila.datos.prueba).sort()).toEqual([
      "bessi",
      "big_five",
    ]);
  });

  it("en la base no está el enlace, solo su huella", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => {});
    const registro = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      const alta = await crear();
      const secreto = alta.cuerpo.secreto as string;
      expect(Buffer.from(secreto, "base64url")).toHaveLength(32);
      expect(alta.cuerpo.venceEn).toBe(VENCE);

      const [fila] = await entorno.contexto.db.consultar<{ huella: string }>(
        "select huella from enlaces",
      );
      expect(fila.huella).toBe(
        createHash("sha256").update(secreto).digest("hex"),
      );
      expect(fila.huella).not.toBe(secreto);

      await abrir(secreto);
      const texto = await todoComoTexto(entorno.contexto.db);
      expect(texto).not.toContain(secreto);
      expect(texto).toContain(fila.huella);
      const logs = JSON.stringify([
        error.mock.calls,
        aviso.mock.calls,
        registro.mock.calls,
      ]);
      expect(logs).not.toContain(secreto);
    } finally {
      error.mockRestore();
      aviso.mockRestore();
      registro.mockRestore();
    }
  });

  it("crear otro anula el anterior y terminar deja el estado en la cola", async () => {
    const primero = await crear();
    const secreto = primero.cuerpo.secreto as string;
    const segundo = await crear("prueba-crear-nuevo");
    const nuevo = segundo.cuerpo.secreto as string;
    expect(nuevo).not.toBe(secreto);

    const anulado = await abrir(secreto, "prueba-abrir-anulado");
    expect(anulado.cuerpo).toEqual({
      estado: "no_valido",
      titulo: "Este enlace no es válido",
      mensaje: MENSAJE_INVALIDO,
    });
    sinDatosDeMas(anulado.cuerpo);

    const listo = await responder(nuevo);
    expect(listo.estado).toBe(200);
    expect(listo.cuerpo).toEqual({ estado: "terminado" });

    const pruebas = await entorno.contexto.db.consultar<{
      prueba: string;
      estado: string;
      respuestas: unknown;
      puntajes: unknown;
      completada_en: Date;
    }>(
      `select prueba, estado, respuestas, puntajes, completada_en
         from pruebas order by prueba`,
    );
    expect(pruebas).toEqual([
      {
        prueba: "bessi",
        estado: "completado",
        respuestas: { b1: "si" },
        puntajes: null,
        completada_en: new Date(INICIO),
      },
      {
        prueba: "bigfive",
        estado: "completado",
        respuestas: { f1: "a" },
        puntajes: null,
        completada_en: new Date(INICIO),
      },
    ]);

    const avisos = await entorno.contexto.db.consultar<{
      tipo: string;
      datos: Record<string, unknown>;
    }>(
      `select tipo, datos from mensajes_salida
        where tipo = 'estado_prueba' order by id`,
    );
    expect(avisos).toEqual([
      {
        tipo: "estado_prueba",
        datos: {
          codigo: SEMILLAS.codigo,
          prueba: "bessi",
          estado: "completado",
          fecha: INICIO,
        },
      },
      {
        tipo: "estado_prueba",
        datos: {
          codigo: SEMILLAS.codigo,
          prueba: "big_five",
          estado: "completado",
          fecha: INICIO,
        },
      },
    ]);
    for (const aviso of avisos) {
      expect(validarMensaje("a_app", { tipo: aviso.tipo, ...aviso.datos }).ok).toBe(
        true,
      );
    }

    const accesos = await entorno.contexto.db.consultar<{
      datos: Record<string, unknown>;
    }>(`select datos from mensajes_salida where tipo = 'acceso'`);
    expect(accesos).toHaveLength(2);
    expect(JSON.stringify(accesos)).not.toContain(secreto);
    expect(JSON.stringify(accesos)).not.toContain(nuevo);
    expect(accesos[0].datos.accion).toBe("crear_enlace");
  });

  it("con las pruebas completas no crea otro enlace", async () => {
    const primero = await crear();
    const enviado = await responder(primero.cuerpo.secreto as string);
    expect(enviado.estado).toBe(200);

    const otro = await crear("prueba-crear-otra-vez");
    expect(otro.estado).toBe(409);
    expect(otro.cuerpo.error.mensaje).toBe(MENSAJE_COMPLETAS);
    expect(otro.cuerpo.secreto).toBeUndefined();
    const enlaces = await entorno.contexto.db.consultar<{ n: number }>(
      `select count(*)::int as n from enlaces`,
    );
    expect(enlaces[0].n).toBe(1);
  });

  it("si una prueba ya está completa, el enlace pide solo la que falta", async () => {
    await entorno.contexto.db.consultar(
      `insert into pruebas (codigo, prueba, estado, respuestas, completada_en)
       values ($1, 'bessi', 'completado', $2, $3)`,
      [SEMILLAS.codigo, { b1: "no" }, new Date(INICIO)],
    );
    const alta = await crear();
    expect(alta.estado).toBe(200);
    const secreto = alta.cuerpo.secreto as string;

    const abierto = await abrir(secreto);
    expect(abierto.cuerpo.estado).toBe("bienvenida");
    expect(
      (abierto.cuerpo.instrumentos as { id: string }[]).map((item) => item.id),
    ).toEqual(["bigfive"]);

    const conDeMas = await responder(secreto, RESPUESTAS, "prueba-responder-de-mas");
    expect(conDeMas.estado).toBe(422);
    const enviado = await responder(
      secreto,
      { bigfive: { f1: "b" } },
      "prueba-responder-falta",
    );
    expect(enviado.estado).toBe(200);

    const pruebas = await entorno.contexto.db.consultar<{
      prueba: string;
      respuestas: Record<string, string>;
    }>(`select prueba, respuestas from pruebas order by prueba`);
    expect(pruebas).toEqual([
      { prueba: "bessi", respuestas: { b1: "no" } },
      { prueba: "bigfive", respuestas: { f1: "b" } },
    ]);
    const avisos = await entorno.contexto.db.consultar<{
      datos: { prueba: string };
    }>(`select datos from mensajes_salida where tipo = 'estado_prueba'`);
    expect(avisos.map((fila) => fila.datos.prueba)).toEqual(["big_five"]);
  });

  it("sin instrumentos no crea el enlace, y un cuerpo de más tampoco", async () => {
    usarInstrumentos([]);
    const sin = await crear();
    expect(sin.estado).toBe(422);
    expect(sin.cuerpo.error.mensaje).toMatch(/licencia/i);
    expect(
      await entorno.contexto.db.consultar("select 1 from enlaces"),
    ).toEqual([]);

    usarInstrumentos(INVENTADOS);
    const deMas = await entorno.pedir(
      "POST",
      "/api/enlaces",
      { codigo: SEMILLAS.codigo, secreto: "no-se-guarda" },
      { "user-agent": "prueba-de-mas" },
    );
    expect(deMas.estado).toBe(422);
    expect(
      await entorno.contexto.db.consultar("select 1 from enlaces"),
    ).toEqual([]);
  });

  it("otra profesional no crea el enlace ni se entera de que existe", async () => {
    const ajena = await entorno
      .como(
        profesional(SEMILLAS.otraProfesionalId, "profesional2@ejemplo.com"),
      )
      .pedir(
        "POST",
        "/api/enlaces",
        { codigo: SEMILLAS.codigo },
        { "user-agent": "prueba-ajena" },
      );
    expect(ajena.estado).toBe(404);
    expect(JSON.stringify(ajena.cuerpo)).not.toContain(SEMILLAS.codigo);
    expect(
      await entorno.contexto.db.consultar("select 1 from enlaces"),
    ).toEqual([]);
  });

  it("unas respuestas incompletas no marcan el enlace ni avisan", async () => {
    const alta = await crear();
    const secreto = alta.cuerpo.secreto as string;
    const mal = await responder(secreto, { bessi: { b1: "si" } });
    expect(mal.estado).toBe(422);
    const [enlace] = await entorno.contexto.db.consultar<{
      usado_en: Date | null;
    }>("select usado_en from enlaces");
    expect(enlace.usado_en).toBeNull();
    expect(
      await entorno.contexto.db.consultar(
        "select 1 from pruebas where estado = 'completado'",
      ),
    ).toEqual([]);
    expect(
      await entorno.contexto.db.consultar(
        "select 1 from mensajes_salida where tipo = 'estado_prueba'",
      ),
    ).toEqual([]);
  });

  it("limita los intentos de una conexión y al cumplirse la hora vuelve a aceptar", async () => {
    const secreto = randomBytes(32).toString("base64url");
    const agente = "prueba-cupo";
    for (let i = 0; i < 5; i += 1) {
      const respuesta = await abrir(secreto, agente);
      expect(respuesta.estado).toBe(200);
      expect(respuesta.cuerpo.estado).toBe("no_valido");
    }
    const bloqueado = await abrir(secreto, agente);
    expect(bloqueado.estado).toBe(429);
    expect(bloqueado.cuerpo.error.codigo).toBe("demasiados_intentos");
    expect(JSON.stringify(bloqueado.cuerpo)).not.toContain(secreto);
    sinDatosDeMas(bloqueado.cuerpo);

    const otraConexion = await abrir(secreto, "prueba-cupo-otra");
    expect(otraConexion.estado).toBe(200);

    entorno.avanzar(HORA_MS - 1000);
    expect((await abrir(secreto, agente)).estado).toBe(429);
    entorno.avanzar(1000);
    expect((await abrir(secreto, agente)).estado).toBe(200);
  });
});
