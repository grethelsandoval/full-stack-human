import { exportPKCS8, exportSPKI, generateKeyPair } from "jose";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  VARIABLE_PRIVADA,
  clavesPublicasDePase,
  comprobarPase,
} from "../compartido/pase.ts";
import { crearEntorno, type Entorno } from "../pruebas/entorno.ts";
import { crearProfesional } from "../pruebas/semillas.ts";
import type { Identidad } from "./comun/tipos.ts";

const URL = "https://pacientes.ejemplo.com";
let publica: string;

beforeAll(async () => {
  const par = await generateKeyPair("ES256", { extractable: true });
  vi.stubEnv(VARIABLE_PRIVADA, await exportPKCS8(par.privateKey));
  vi.stubEnv("URL_PACIENTES", URL);
  publica = await exportSPKI(par.publicKey);
});
afterAll(() => {
  vi.unstubAllEnvs();
});

const quien = (
  rol: Identidad["rol"],
  profesionalId?: string,
): Identidad => ({
  id: crypto.randomUUID(),
  correo: `${rol}@ejemplo.com`,
  rol,
  profesionalId,
});

async function profesionalActiva(entorno: Entorno) {
  const profesional = await crearProfesional(entorno.contexto.db, {
    correo: "profesional1@ejemplo.com",
    estado: "activa",
  });
  return entorno.como(quien("profesional", profesional.id));
}

describe("POST /api/profesional/pase-pacientes", () => {
  it("una profesional activa recibe el pase, su vencimiento y la dirección", async () => {
    const entorno = await crearEntorno();
    const profesional = await crearProfesional(entorno.contexto.db, {
      correo: "profesional1@ejemplo.com",
      estado: "activa",
    });
    const respuesta = await entorno
      .como(quien("profesional", profesional.id))
      .pedir("POST", "/api/profesional/pase-pacientes");

    expect(respuesta.estado).toBe(200);
    expect(Object.keys(respuesta.cuerpo).sort()).toEqual([
      "pase",
      "url",
      "vence_en",
    ]);
    expect(respuesta.cuerpo.url).toBe(URL);
    expect(respuesta.cuerpo.vence_en).toBe("2026-12-17T12:10:00.000Z");
    expect(JSON.stringify(respuesta.cuerpo)).not.toContain(profesional.correo);

    const comprobado = await comprobarPase(
      respuesta.cuerpo.pase,
      await clavesPublicasDePase({ FSH_PASE_CLAVE_PUBLICA: publica }),
      { uso: "vincular", ahora: Date.parse("2026-12-17T12:05:00Z") },
    );
    expect(comprobado).toEqual({ ok: true, codigo: profesional.id });
  });

  it("un builder, administración, una invitada, una de baja o sin sesión no reciben nada", async () => {
    const entorno = await crearEntorno();
    const invitada = await crearProfesional(entorno.contexto.db, {
      correo: "invitada@ejemplo.com",
      estado: "invitada",
      persona_id: null,
    });
    const baja = await crearProfesional(entorno.contexto.db, {
      correo: "baja@ejemplo.com",
      estado: "baja",
    });

    const casos: Array<[string, Entorno]> = [
      ["sin sesión", entorno],
      ["builder", entorno.como(quien("builder"))],
      ["administración", entorno.como(quien("administracion"))],
      ["invitada", entorno.como(quien("profesional", invitada.id))],
      ["baja", entorno.como(quien("profesional", baja.id))],
    ];
    for (const [nombre, visto] of casos) {
      const respuesta = await visto.pedir(
        "POST",
        "/api/profesional/pase-pacientes",
      );
      expect(respuesta.estado, nombre).toBeGreaterThanOrEqual(400);
      expect(respuesta.cuerpo.pase, nombre).toBeUndefined();
      expect(respuesta.cuerpo.url, nombre).toBeUndefined();
    }
  });

  it("sin URL_PACIENTES responde 503", async () => {
    const entorno = await crearEntorno();
    const visto = await profesionalActiva(entorno);
    vi.stubEnv("URL_PACIENTES", "");
    const respuesta = await visto.pedir(
      "POST",
      "/api/profesional/pase-pacientes",
    );
    expect(respuesta.estado).toBe(503);
    expect(respuesta.cuerpo.error).toEqual({
      codigo: "no_disponible",
      mensaje: "Disponible pronto",
    });
    expect(respuesta.cuerpo.pase).toBeUndefined();
  });
});
