import { describe, expect, it } from "vitest";
import {
  clavesDeFirma,
  firmar,
  firmarPeticion,
  verificar,
  verificarPeticion,
  type Firmable,
} from "./firma.ts";

const clave = "clave-de-prueba-app-a-pacientes-0001";
const nueva = "clave-de-prueba-app-a-pacientes-0002";
const otra = "clave-de-prueba-pacientes-a-app-0003";
const ahora = Date.parse("2026-12-17T15:00:00.000Z");

const base: Firmable = {
  metodo: "POST",
  ruta: "/api/entrada",
  fecha: "2026-12-17T15:00:00.000Z",
  id: "c7a1e7f4-2b5d-4e8a-9f10-112233445566",
  cuerpo: '{"tipo":"borrar_builder","codigo":"6f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b"}',
};

function cambiarUnCaracter(texto: string, posicion: number) {
  const c = texto[posicion] === "a" ? "b" : "a";
  return texto.slice(0, posicion) + c + texto.slice(posicion + 1);
}

describe("firma de los mensajes entre sitios", () => {
  it("acepta un mensaje firmado con la clave", async () => {
    const firma = await firmar(base, clave);
    expect(await verificar({ ...base, firma }, [clave], ahora)).toEqual({ ok: true });
  });

  it("cambiar un carácter del cuerpo, la ruta, la fecha, el id o el método invalida la firma", async () => {
    const firma = await firmar(base, clave);
    const cambios: Firmable[] = [
      { ...base, cuerpo: cambiarUnCaracter(base.cuerpo, 10) },
      { ...base, cuerpo: base.cuerpo + " " },
      { ...base, ruta: cambiarUnCaracter(base.ruta, 6) },
      { ...base, fecha: "2026-12-17T15:00:01.000Z" },
      { ...base, id: cambiarUnCaracter(base.id, 0) },
      { ...base, metodo: "PUT" },
    ];
    for (const cambiado of cambios) {
      expect(await verificar({ ...cambiado, firma }, [clave], ahora)).toEqual({
        ok: false,
        motivo: "firma_no_valida",
      });
    }
  });

  it("no se puede correr texto de un campo a otro sin invalidar la firma", async () => {
    const a = await firmar({ ...base, ruta: "/api/a", id: "b-1" }, clave);
    const b = await firmar({ ...base, ruta: "/api/a-b", id: "1" }, clave);
    expect(a).not.toBe(b);
  });

  it("a los 5 minutos se acepta y a los 5 minutos y 1 segundo se rechaza, hacia atrás y hacia adelante", async () => {
    const firma = await firmar(base, clave);
    const minuto = 60_000;
    expect((await verificar({ ...base, firma }, [clave], ahora + 5 * minuto)).ok).toBe(true);
    expect((await verificar({ ...base, firma }, [clave], ahora - 5 * minuto)).ok).toBe(true);
    expect(await verificar({ ...base, firma }, [clave], ahora + 5 * minuto + 1000)).toEqual({
      ok: false,
      motivo: "fuera_de_plazo",
    });
    expect(await verificar({ ...base, firma }, [clave], ahora - 5 * minuto - 1000)).toEqual({
      ok: false,
      motivo: "fuera_de_plazo",
    });
  });

  it("rechaza una fecha que no es una fecha UTC completa", async () => {
    for (const fecha of ["ayer", "2026-12-17", "2026-12-17T15:00:00+04:00", "2026-02-30T15:00:00.000Z"]) {
      const firma = await firmar({ ...base, fecha }, clave);
      expect((await verificar({ ...base, fecha, firma }, [clave], ahora)).ok).toBe(false);
    }
  });

  it("durante un cambio de clave valen las dos, y ninguna otra", async () => {
    const conVieja = await firmar(base, clave);
    const conNueva = await firmar(base, nueva);
    const conOtra = await firmar(base, otra);
    expect((await verificar({ ...base, firma: conVieja }, [nueva, clave], ahora)).ok).toBe(true);
    expect((await verificar({ ...base, firma: conNueva }, [nueva, clave], ahora)).ok).toBe(true);
    expect((await verificar({ ...base, firma: conOtra }, [nueva, clave], ahora)).ok).toBe(false);
    // Terminado el cambio, la vieja deja de valer.
    expect((await verificar({ ...base, firma: conVieja }, [nueva], ahora)).ok).toBe(false);
  });

  it("rechaza firmas vacías, mal formadas o recortadas sin fallar", async () => {
    const firma = await firmar(base, clave);
    for (const mala of ["", "%%%", firma.slice(0, -2), firma + "AA", "a".repeat(5000)]) {
      expect(await verificar({ ...base, firma: mala }, [clave], ahora)).toEqual({
        ok: false,
        motivo: "firma_no_valida",
      });
    }
  });

  it("firma y verifica una petición real, con sus encabezados", async () => {
    const cuerpo = base.cuerpo;
    const encabezados = await firmarPeticion(
      { metodo: "POST", ruta: "/api/entrada?x=1", cuerpo, id: base.id },
      clave,
      ahora,
    );
    const peticion = new Request("https://pacientes.ejemplo.com/api/entrada?x=1", {
      method: "POST",
      headers: { ...encabezados, "content-type": "application/json" },
      body: cuerpo,
    });
    expect(await verificarPeticion(peticion, [clave], ahora + 1000)).toEqual({
      ok: true,
      id: base.id,
      cuerpo,
    });

    const otraRuta = new Request("https://pacientes.ejemplo.com/api/entrada?x=2", {
      method: "POST",
      headers: encabezados,
      body: cuerpo,
    });
    expect((await verificarPeticion(otraRuta, [clave], ahora)).ok).toBe(false);

    const sinFirma = new Request("https://pacientes.ejemplo.com/api/entrada?x=1", {
      method: "POST",
      body: cuerpo,
    });
    expect(await verificarPeticion(sinFirma, [clave], ahora)).toEqual({ ok: false, motivo: "sin_firma" });
  });

  it("cada dirección usa su clave, se leen del entorno y nunca aparecen en errores", async () => {
    const entorno = {
      FSH_FIRMA_APP_A_PACIENTES: clave,
      FSH_FIRMA_APP_A_PACIENTES_ANTERIOR: nueva,
      FSH_FIRMA_PACIENTES_A_APP: otra,
    };
    expect(clavesDeFirma("a_pacientes", entorno)).toEqual({ actual: clave, validas: [clave, nueva] });
    expect(clavesDeFirma("a_app", entorno)).toEqual({ actual: otra, validas: [otra] });

    expect(() => clavesDeFirma("a_app", {})).toThrow(/FSH_FIRMA_PACIENTES_A_APP/);
    const corta = "corta";
    let mensaje = "";
    try {
      clavesDeFirma("a_app", { FSH_FIRMA_PACIENTES_A_APP: corta });
    } catch (e) {
      mensaje = String(e) + JSON.stringify(e);
    }
    expect(mensaje).toMatch(/FSH_FIRMA_PACIENTES_A_APP/);
    expect(mensaje).not.toContain(corta);
    // Una misma clave para las dos direcciones permitiría devolver un mensaje a su origen.
    expect(() =>
      clavesDeFirma("a_app", { FSH_FIRMA_PACIENTES_A_APP: clave, FSH_FIRMA_APP_A_PACIENTES: clave }),
    ).toThrow(/misma clave/);

    const firma = await firmar(base, clave);
    const resultado = await verificar({ ...base, firma }, [otra], ahora);
    expect(JSON.stringify(resultado)).not.toContain(otra);
  });
});
