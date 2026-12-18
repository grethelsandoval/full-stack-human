// Administración fija el precio en USDC y la comisión. El builder solo ve la moneda activa.
import { onTestFinished, describe, expect, it } from "vitest";
import { crearEntorno, type Entorno } from "../pruebas/entorno.ts";
import {
  crearModuloPublicado,
  crearPersona,
  crearProfesional,
} from "../pruebas/semillas.ts";
import type { Identidad } from "./comun/tipos.ts";

const AHORA = "2026-12-17T12:00:00.000Z";

const ADMIN: Identidad = {
  id: "00000000-0000-4000-8000-0000000000a1",
  correo: "admin@ejemplo.com",
  rol: "administracion",
};

interface MonedaVista {
  moneda: string;
  centavos: number | null;
  activa: boolean;
  actualizadoEn: string | null;
}

interface ComisionVista {
  porcentaje: number | null;
  actualizadoEn: string | null;
}

interface Vista {
  monedas: MonedaVista[];
  usdc: MonedaVista;
  comision: ComisionVista;
  profesional: { centavos: number | null; actualizadoEn: string | null };
}

async function preparar() {
  const admin = await crearEntorno({ identidad: ADMIN, ahora: AHORA });
  onTestFinished(() => admin.cerrar());
  const db = admin.contexto.db;
  const profesional = await crearProfesional(db);
  const modulo = await crearModuloPublicado(db, profesional.id);
  const persona = await crearPersona(db);
  const builder = admin.como({
    id: persona.id,
    correo: persona.correo ?? "builder@ejemplo.com",
    rol: "builder",
  });
  return { admin, builder, modulo };
}

async function leer(admin: Entorno) {
  const respuesta = await admin.pedir("GET", "/api/admin/precios");
  expect(respuesta.estado).toBe(200);
  return respuesta.cuerpo as Vista;
}

const monedaDe = (vista: Vista, moneda: string) =>
  vista.monedas.find((item) => item.moneda === moneda);

async function cambiar(
  admin: Entorno,
  moneda: string,
  texto: string,
  visto: Pick<MonedaVista, "centavos" | "activa" | "actualizadoEn">,
) {
  return admin.pedir("POST", `/api/admin/precios/${moneda}`, { texto, visto });
}

async function activar(
  admin: Entorno,
  moneda: string,
  activa: boolean,
  visto: Pick<MonedaVista, "centavos" | "activa" | "actualizadoEn">,
) {
  return admin.pedir("POST", `/api/admin/precios/${moneda}/activa`, {
    activa,
    visto,
  });
}

async function comision(
  admin: Entorno,
  texto: string,
  visto: ComisionVista,
) {
  return admin.pedir("POST", "/api/admin/precios/comision", { texto, visto });
}

async function monedasDelBuilder(builder: Entorno, moduloId: string) {
  const respuesta = await builder.pedir("GET", `/api/precios?modulo=${moduloId}`);
  expect(respuesta.estado).toBe(200);
  return respuesta.cuerpo.opciones as {
    moneda: string;
    precioPorSesion: number;
    totalSesion: number;
  }[];
}

describe("precio y comisión en USDC", () => {
  it("administración guarda el precio y la comisión, y el builder ve USDC solo activa", async () => {
    const { admin, builder, modulo } = await preparar();

    const vacia = await leer(admin);
    expect(vacia.monedas.map((m) => m.moneda)).toEqual(["BOB", "ARS"]);
    expect(vacia.usdc).toEqual({
      moneda: "USDC",
      centavos: null,
      activa: false,
      actualizadoEn: null,
    });
    expect(vacia.comision).toEqual({ porcentaje: null, actualizadoEn: null });

    const bob = await cambiar(admin, "BOB", "100", monedaDe(await leer(admin), "BOB")!);
    expect(bob.estado).toBe(200);
    await activar(admin, "BOB", true, monedaDe(await leer(admin), "BOB")!);
    const ars = await cambiar(admin, "ARS", "15000", monedaDe(await leer(admin), "ARS")!);
    expect(ars.estado).toBe(200);
    await activar(admin, "ARS", true, monedaDe(await leer(admin), "ARS")!);
    const conFiat = await leer(admin);

    const guardado = await cambiar(admin, "USDC", "3", (await leer(admin)).usdc);
    expect(guardado.estado).toBe(200);
    expect(guardado.cuerpo).toMatchObject({
      moneda: "USDC",
      centavos: 300,
      activa: false,
    });
    expect(
      (await monedasDelBuilder(builder, modulo.modulo_id)).map((o) => o.moneda),
    ).toEqual(["BOB", "ARS"]);

    const encendida = await activar(admin, "USDC", true, (await leer(admin)).usdc);
    expect(encendida.estado).toBe(200);
    expect(encendida.cuerpo).toMatchObject({ centavos: 300, activa: true });
    const opciones = await monedasDelBuilder(builder, modulo.modulo_id);
    expect(opciones.map((o) => o.moneda)).toEqual(["BOB", "ARS", "USDC"]);
    expect(opciones.find((o) => o.moneda === "USDC")).toMatchObject({
      precioPorSesion: 300,
      totalSesion: 300,
    });
    expect(opciones.find((o) => o.moneda === "BOB")?.precioPorSesion).toBe(10_000);
    expect(opciones.find((o) => o.moneda === "ARS")?.precioPorSesion).toBe(1_500_000);

    const cero = await comision(admin, "0", (await leer(admin)).comision);
    expect(cero.estado).toBe(200);
    expect(cero.cuerpo.porcentaje).toBe(0);
    const puesta = await comision(admin, "2,5", (await leer(admin)).comision);
    expect(puesta.estado).toBe(200);
    expect(puesta.cuerpo.porcentaje).toBe(2.5);

    const despues = await leer(admin);
    expect(despues.usdc).toMatchObject({ centavos: 300, activa: true });
    expect(despues.comision.porcentaje).toBe(2.5);
    expect(monedaDe(despues, "BOB")).toEqual(monedaDe(conFiat, "BOB"));
    expect(monedaDe(despues, "ARS")).toEqual(monedaDe(conFiat, "ARS"));
    expect(despues.profesional.centavos).toBe(conFiat.profesional.centavos);

    const apagada = await activar(admin, "USDC", false, despues.usdc);
    expect(apagada.estado).toBe(200);
    expect(
      (await monedasDelBuilder(builder, modulo.modulo_id)).map((o) => o.moneda),
    ).toEqual(["BOB", "ARS"]);
  });

  it("una comisión de 100 o negativa no se guarda", async () => {
    const { admin } = await preparar();
    const primera = await comision(admin, "2,5", (await leer(admin)).comision);
    expect(primera.estado).toBe(200);

    for (const texto of ["100", "100,0", "-1", "-0,1"]) {
      const respuesta = await comision(admin, texto, (await leer(admin)).comision);
      expect(respuesta.estado, texto).toBe(422);
      expect(respuesta.cuerpo.error.codigo).toBe("no_valido");
    }
    expect((await leer(admin)).comision.porcentaje).toBe(2.5);
  });
});
