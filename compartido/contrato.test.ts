import { describe, expect, it } from "vitest";
import { validarMensaje } from "./contrato.ts";

const codigo = "6f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b";
const profesional = "0b1c2d3e-4f50-4617-8829-3a4b5c6d7e8f";
const fecha = "2026-12-17T15:00:00.000Z";

describe("contrato entre los dos sitios", () => {
  it("CP-Q-13 · la app recibe solo el estado y la fecha de una prueba, nunca el contenido", () => {
    const estado = { tipo: "estado_prueba", codigo, prueba: "check", estado: "completado", fecha };
    expect(validarMensaje("a_app", estado)).toEqual({ ok: true, mensaje: estado });

    const conPuntaje = { ...estado, puntaje: 42 };
    expect(validarMensaje("a_app", conPuntaje)).toEqual({ ok: false, motivo: "campo_de_mas" });

    for (const campo of ["respuestas", "notas", "resultado", "informe"]) {
      expect(validarMensaje("a_app", { ...estado, [campo]: "algo" }).ok).toBe(false);
    }
    // El estado es solo «pendiente» o «completado»: no sirve para colar un puntaje.
    expect(validarMensaje("a_app", { ...estado, estado: "puntaje 42" }).ok).toBe(false);
    expect(validarMensaje("a_app", { ...estado, estado: "pendiente" }).ok).toBe(true);
    expect(validarMensaje("a_app", { ...estado, prueba: "check 42" }).ok).toBe(false);
  });

  it("acepta cada mensaje de la lista solo en su dirección", () => {
    const aPacientes = [
      { tipo: "profesional_activa", profesional },
      { tipo: "profesional_baja", profesional },
      { tipo: "asignacion", codigo, profesional },
      { tipo: "borrar_builder", codigo },
    ];
    const aApp = [
      { tipo: "estado_prueba", codigo, prueba: "check", estado: "pendiente", fecha },
      { tipo: "acceso", profesional, codigo, accion: "abrir", fecha },
      { tipo: "nombres", profesional, codigos: [codigo] },
      { tipo: "lista_accesos", profesional, desde: "", hasta: "", pagina: 1 },
    ];
    for (const mensaje of aPacientes) {
      expect(validarMensaje("a_pacientes", mensaje)).toEqual({ ok: true, mensaje });
      expect(validarMensaje("a_app", mensaje)).toEqual({ ok: false, motivo: "tipo_desconocido" });
    }
    for (const mensaje of aApp) {
      expect(validarMensaje("a_app", mensaje)).toEqual({ ok: true, mensaje });
      expect(validarMensaje("a_pacientes", mensaje)).toEqual({ ok: false, motivo: "tipo_desconocido" });
    }
  });

  it("rechaza un campo de más en cualquier mensaje", () => {
    expect(validarMensaje("a_pacientes", { tipo: "borrar_builder", codigo, nombre: "Builder Ejemplo" }))
      .toEqual({ ok: false, motivo: "campo_de_mas" });
    expect(validarMensaje("a_app", { tipo: "acceso", profesional, codigo, accion: "abrir", fecha, detalle: "x" }))
      .toEqual({ ok: false, motivo: "campo_de_mas" });
  });

  it("rechaza tipos desconocidos, campos que faltan y valores con otra forma", () => {
    expect(validarMensaje("a_app", { tipo: "puntajes", codigo })).toEqual({ ok: false, motivo: "tipo_desconocido" });
    expect(validarMensaje("a_app", null).ok).toBe(false);
    expect(validarMensaje("a_app", [codigo]).ok).toBe(false);
    expect(validarMensaje("a_app", "estado_prueba").ok).toBe(false);
    expect(validarMensaje("a_pacientes", { tipo: "asignacion", codigo })).toEqual({ ok: false, motivo: "campo_no_valido" });
    expect(validarMensaje("a_pacientes", { tipo: "asignacion", codigo: "123", profesional }).ok).toBe(false);
    expect(validarMensaje("a_app", { tipo: "estado_prueba", codigo, prueba: "check", estado: "completado", fecha: "ayer" }).ok).toBe(false);
    expect(validarMensaje("a_app", { tipo: "estado_prueba", codigo, prueba: "check", estado: "completado", fecha: "2026-02-30T10:00:00Z" }).ok).toBe(false);
    expect(validarMensaje("a_app", { tipo: "acceso", profesional, codigo, accion: "borrar", fecha }).ok).toBe(false);
    expect(validarMensaje("a_app", { tipo: "nombres", profesional, codigos: [codigo, 7] }).ok).toBe(false);
    expect(validarMensaje("a_app", { tipo: "nombres", profesional, codigos: "todos" }).ok).toBe(false);
  });

  it("no deja pasar propiedades heredadas ni un prototipo cambiado", () => {
    const heredado = Object.assign(Object.create({ puntaje: 42 }), { tipo: "borrar_builder", codigo });
    expect(validarMensaje("a_pacientes", heredado).ok).toBe(false);
    const json = JSON.parse(`{"tipo":"borrar_builder","codigo":"${codigo}","__proto__":{"puntaje":42}}`);
    expect(validarMensaje("a_pacientes", json)).toEqual({ ok: false, motivo: "campo_de_mas" });
  });

  it("limita cuántos códigos se piden de una vez y no admite repetidos", () => {
    const muchos = Array.from({ length: 501 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`);
    expect(validarMensaje("a_app", { tipo: "nombres", profesional, codigos: muchos.slice(0, 500) }).ok).toBe(true);
    expect(validarMensaje("a_app", { tipo: "nombres", profesional, codigos: muchos }).ok).toBe(false);
    expect(validarMensaje("a_app", { tipo: "nombres", profesional, codigos: [codigo, codigo] }).ok).toBe(false);
  });

  it("lista_accesos pide una página del registro y no admite contenido", () => {
    const pedido = {
      tipo: "lista_accesos",
      profesional,
      desde: fecha,
      hasta: fecha,
      pagina: 1,
    };
    expect(validarMensaje("a_app", pedido)).toEqual({ ok: true, mensaje: pedido });
    expect(validarMensaje("a_app", { ...pedido, desde: "", hasta: "" }).ok).toBe(true);
    expect(validarMensaje("a_pacientes", pedido)).toEqual({
      ok: false,
      motivo: "tipo_desconocido",
    });
    expect(validarMensaje("a_app", { ...pedido, contenido: "una nota" })).toEqual({
      ok: false,
      motivo: "campo_de_mas",
    });
    for (const campo of ["nota", "notas", "respuestas", "informe", "puntaje"]) {
      expect(validarMensaje("a_app", { ...pedido, [campo]: "algo" }).ok).toBe(false);
    }
    expect(validarMensaje("a_app", { ...pedido, pagina: 0 }).ok).toBe(false);
    expect(validarMensaje("a_app", { ...pedido, pagina: 1.5 }).ok).toBe(false);
    expect(validarMensaje("a_app", { ...pedido, pagina: "1" }).ok).toBe(false);
    expect(validarMensaje("a_app", { ...pedido, desde: "2026-12-17" }).ok).toBe(false);
    expect(validarMensaje("a_app", { ...pedido, hasta: "ayer" }).ok).toBe(false);
    expect(
      validarMensaje("a_app", { tipo: "lista_accesos", profesional, pagina: 1 }).ok,
    ).toBe(false);
  });
});
