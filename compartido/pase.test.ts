import { describe, expect, it } from "vitest";
import { exportPKCS8, exportSPKI, generateKeyPair } from "jose";
import {
  DURACION_PASE_MS,
  clavePrivadaDePase,
  clavesPublicasDePase,
  comprobarPase,
  emitirPase,
} from "./pase.ts";

const codigo = "6f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b";
const ahora = Date.parse("2026-12-17T15:00:00.000Z");

async function parDeClaves() {
  const { privateKey, publicKey } = await generateKeyPair("ES256", { extractable: true });
  return { privada: await exportPKCS8(privateKey), publica: await exportSPKI(publicKey) };
}

const app = await parDeClaves();
const ajena = await parDeClaves();
const entornoApp = { FSH_PASE_CLAVE_PRIVADA: app.privada };
const entornoPacientes = { FSH_PASE_CLAVE_PUBLICA: app.publica };

describe("pase del navegador al sitio de pacientes", () => {
  it("la app lo firma y pacientes lo comprueba durante 10 minutos", async () => {
    expect(DURACION_PASE_MS).toBe(10 * 60_000);
    const pase = await emitirPase({ codigo, uso: "check" }, await clavePrivadaDePase(entornoApp), ahora);
    const publicas = await clavesPublicasDePase(entornoPacientes);
    expect(await comprobarPase(pase, publicas, { uso: "check", ahora })).toEqual({ ok: true, codigo });
    expect(
      await comprobarPase(pase, publicas, { uso: "check", ahora: ahora + DURACION_PASE_MS - 1000 }),
    ).toEqual({ ok: true, codigo });
  });

  it("vencido, se rechaza", async () => {
    const pase = await emitirPase({ codigo, uso: "check" }, await clavePrivadaDePase(entornoApp), ahora);
    const publicas = await clavesPublicasDePase(entornoPacientes);
    expect(await comprobarPase(pase, publicas, { uso: "check", ahora: ahora + DURACION_PASE_MS })).toEqual({
      ok: false,
      motivo: "vencido",
    });
    expect(
      (await comprobarPase(pase, publicas, { uso: "check", ahora: ahora + DURACION_PASE_MS + 60_000 })).ok,
    ).toBe(false);
  });

  it("tolera unos segundos de diferencia entre los relojes de los dos sitios", async () => {
    const publicas = await clavesPublicasDePase(entornoPacientes);
    for (const adelanto of [100, 1000, 2000, 30_000]) {
      const pase = await emitirPase(
        { codigo, uso: "check" },
        await clavePrivadaDePase(entornoApp),
        ahora + 900 + adelanto,
      );
      expect(await comprobarPase(pase, publicas, { uso: "check", ahora: ahora + 900 })).toEqual({ ok: true, codigo });
    }
  });

  it("emitido en el futuro, se rechaza", async () => {
    const pase = await emitirPase({ codigo, uso: "check" }, await clavePrivadaDePase(entornoApp), ahora + 60_000);
    const publicas = await clavesPublicasDePase(entornoPacientes);
    expect((await comprobarPase(pase, publicas, { uso: "check", ahora })).ok).toBe(false);
  });

  it("con otro uso, se rechaza", async () => {
    const pase = await emitirPase({ codigo, uso: "check" }, await clavePrivadaDePase(entornoApp), ahora);
    const publicas = await clavesPublicasDePase(entornoPacientes);
    expect(
      await comprobarPase(pase, publicas, { uso: "notas" as unknown as "check", ahora }),
    ).toEqual({ ok: false, motivo: "otro_uso" });
    await expect(
      emitirPase({ codigo, uso: "notas" as unknown as "check" }, await clavePrivadaDePase(entornoApp), ahora),
    ).rejects.toThrow();
  });

  it("firmado con otra clave, se rechaza", async () => {
    const pase = await emitirPase(
      { codigo, uso: "check" },
      await clavePrivadaDePase({ FSH_PASE_CLAVE_PRIVADA: ajena.privada }),
      ahora,
    );
    const publicas = await clavesPublicasDePase(entornoPacientes);
    expect(await comprobarPase(pase, publicas, { uso: "check", ahora })).toEqual({
      ok: false,
      motivo: "no_valido",
    });
  });

  it("cambiado, mal formado o sin firmar, se rechaza", async () => {
    const pase = await emitirPase({ codigo, uso: "check" }, await clavePrivadaDePase(entornoApp), ahora);
    const publicas = await clavesPublicasDePase(entornoPacientes);
    const [cabecera, , firma] = pase.split(".");
    const otroCuerpo = Buffer.from(
      JSON.stringify({ codigo: "00000000-0000-4000-8000-000000000000", uso: "check" }),
    ).toString("base64url");
    const sinFirma = Buffer.from(JSON.stringify({ alg: "none" })).toString("base64url");
    for (const malo of ["", "a.b.c", `${cabecera}.${otroCuerpo}.${firma}`, `${sinFirma}.${pase.split(".")[1]}.`]) {
      expect((await comprobarPase(malo, publicas, { uso: "check", ahora })).ok).toBe(false);
    }
  });

  it("pacientes solo tiene la clave pública: con ella no puede firmar", async () => {
    await expect(clavePrivadaDePase({ FSH_PASE_CLAVE_PRIVADA: app.publica })).rejects.toThrow(
      /FSH_PASE_CLAVE_PRIVADA/,
    );
    await expect(clavesPublicasDePase({})).rejects.toThrow(/FSH_PASE_CLAVE_PUBLICA/);
  });

  it("durante un cambio de clave valen las dos públicas", async () => {
    const pase = await emitirPase(
      { codigo, uso: "check" },
      await clavePrivadaDePase({ FSH_PASE_CLAVE_PRIVADA: ajena.privada }),
      ahora,
    );
    const publicas = await clavesPublicasDePase({
      FSH_PASE_CLAVE_PUBLICA: app.publica,
      FSH_PASE_CLAVE_PUBLICA_ANTERIOR: ajena.publica,
    });
    expect(await comprobarPase(pase, publicas, { uso: "check", ahora })).toEqual({ ok: true, codigo });
  });

  it("las claves no aparecen en los errores", async () => {
    const mala = "-----BEGIN PRIVATE KEY-----\nNOESUNACLAVESECRETA\n-----END PRIVATE KEY-----";
    let mensaje = "";
    try {
      await clavePrivadaDePase({ FSH_PASE_CLAVE_PRIVADA: mala });
    } catch (e) {
      mensaje = String(e) + JSON.stringify(e) + String((e as Error).cause ?? "");
    }
    expect(mensaje).toMatch(/FSH_PASE_CLAVE_PRIVADA/);
    expect(mensaje).not.toContain("NOESUNACLAVESECRETA");
  });

  it("solo emite pases para un código de builder válido", async () => {
    await expect(
      emitirPase({ codigo: "Builder Ejemplo", uso: "check" }, await clavePrivadaDePase(entornoApp), ahora),
    ).rejects.toThrow();
  });

  it("un pase de vincular se comprueba con ese uso y devuelve el id de la profesional", async () => {
    const profesionalId = "11111111-1111-4111-8111-111111111111";
    const pase = await emitirPase(
      { codigo: profesionalId, uso: "vincular" },
      await clavePrivadaDePase(entornoApp),
      ahora,
    );
    const publicas = await clavesPublicasDePase(entornoPacientes);
    expect(await comprobarPase(pase, publicas, { uso: "vincular", ahora })).toEqual({
      ok: true,
      codigo: profesionalId,
    });
  });

  it("un pase de check presentado como vincular se rechaza, y al revés", async () => {
    const profesionalId = "11111111-1111-4111-8111-111111111111";
    const clave = await clavePrivadaDePase(entornoApp);
    const publicas = await clavesPublicasDePase(entornoPacientes);
    const deCheck = await emitirPase({ codigo, uso: "check" }, clave, ahora);
    const deVincular = await emitirPase({ codigo: profesionalId, uso: "vincular" }, clave, ahora);
    expect(await comprobarPase(deCheck, publicas, { uso: "vincular", ahora })).toEqual({
      ok: false,
      motivo: "otro_uso",
    });
    expect(await comprobarPase(deVincular, publicas, { uso: "check", ahora })).toEqual({
      ok: false,
      motivo: "otro_uso",
    });
  });
});
