import { decodeJwt, exportPKCS8, exportSPKI, generateKeyPair } from "jose";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  VARIABLE_PRIVADA,
  clavesPublicasDePase,
  comprobarPase,
} from "../compartido/pase.ts";
import { crearEntorno } from "../pruebas/entorno.ts";
import { crearPersona } from "../pruebas/semillas.ts";

let publica: string;

beforeAll(async () => {
  const par = await generateKeyPair("ES256", { extractable: true });
  vi.stubEnv(VARIABLE_PRIVADA, await exportPKCS8(par.privateKey));
  publica = await exportSPKI(par.publicKey);
});
afterAll(() => {
  vi.unstubAllEnvs();
});

const builder = (id: string) => ({
  id,
  correo: "builder@ejemplo.com",
  rol: "builder" as const,
});

describe("POST /api/pase-check", () => {
  it("sin sesión no hay pase", async () => {
    const entorno = await crearEntorno();
    const respuesta = await entorno.pedir("POST", "/api/pase-check");
    expect(respuesta.estado).toBe(401);
    expect(respuesta.cuerpo.pase).toBeUndefined();
  });

  it("solo un builder recibe pase", async () => {
    const entorno = await crearEntorno({
      identidad: {
        id: crypto.randomUUID(),
        correo: "profesional1@ejemplo.com",
        rol: "profesional",
        profesionalId: crypto.randomUUID(),
      },
    });
    expect((await entorno.pedir("POST", "/api/pase-check")).estado).toBe(403);
  });

  it("entrega un pase de check con su código y ningún dato personal", async () => {
    const entorno = await crearEntorno();
    const persona = await crearPersona(entorno.contexto.db);
    const respuesta = await entorno
      .como(builder(persona.id))
      .pedir("POST", "/api/pase-check");

    expect(respuesta.estado).toBe(200);
    expect(Object.keys(respuesta.cuerpo).sort()).toEqual(["pase", "vence_en"]);
    expect(respuesta.cuerpo.vence_en).toBe("2026-12-17T12:10:00.000Z");

    const texto = JSON.stringify(respuesta.cuerpo);
    const contenido = JSON.stringify(decodeJwt(respuesta.cuerpo.pase));
    for (const dato of [
      persona.id,
      persona.correo!,
      persona.nombre!,
      "builder@ejemplo.com",
    ]) {
      expect(texto).not.toContain(dato);
      expect(contenido).not.toContain(dato);
    }

    const comprobado = await comprobarPase(
      respuesta.cuerpo.pase,
      await clavesPublicasDePase({ FSH_PASE_CLAVE_PUBLICA: publica }),
      { uso: "check", ahora: Date.parse("2026-12-17T12:05:00Z") },
    );
    expect(comprobado).toEqual({ ok: true, codigo: persona.codigo_paciente });
  });

  it("sin sus datos guardados o con la cuenta borrada no hay pase", async () => {
    const entorno = await crearEntorno();
    const sinDatos = await entorno
      .como(builder(crypto.randomUUID()))
      .pedir("POST", "/api/pase-check");
    expect(sinDatos.estado).toBe(403);

    const borrada = await crearPersona(entorno.contexto.db, {
      borrada_en: new Date("2026-12-01T00:00:00Z"),
    });
    const respuesta = await entorno
      .como(builder(borrada.id))
      .pedir("POST", "/api/pase-check");
    expect(respuesta.estado).toBe(403);
  });

  it("sin clave configurada responde que el check no está disponible", async () => {
    const entorno = await crearEntorno();
    const persona = await crearPersona(entorno.contexto.db);
    vi.stubEnv(VARIABLE_PRIVADA, "");
    const respuesta = await entorno
      .como(builder(persona.id))
      .pedir("POST", "/api/pase-check");
    expect(respuesta.estado).toBe(503);
    expect(respuesta.cuerpo.error).toEqual({
      codigo: "no_disponible",
      mensaje: "El check no está disponible por ahora.",
    });
  });
});
