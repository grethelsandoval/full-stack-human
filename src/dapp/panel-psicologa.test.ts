/**
 * Panel de la psicóloga. Cada prueba lleva el ID de su caso en qa/casos/.
 *
 * Los colores del calendario ya tienen pruebas: son la regla central del panel.
 * Las pantallas viven en `src/profesional/paginas/`.
 */
import { describe, expect, it } from "vitest";
import { canComplete, canStart, type Slot, slotColor } from "./agenda";

const free: Slot = { startsAt: "2026-10-06T23:00:00.000Z", available: true };
const reserved: Slot = { ...free, studentId: "ana" };
const started: Slot = { ...reserved, startedAt: "2026-10-06T23:02:00.000Z" };
const completed: Slot = { ...started, completedAt: "2026-10-06T23:46:00.000Z" };

/** Minutos (y segundos) desde la hora de la sesión. */
const at = (minutes: number, seconds = 0) =>
  new Date(Date.parse(free.startsAt) + (minutes * 60 + seconds) * 1000);
const DAY_BEFORE = at(-24 * 60);

describe("Colores del calendario", () => {
  it("CP-M-20: vacía hasta que la marca disponible; luego celeste", () => {
    expect(slotColor({ ...free, available: false }, DAY_BEFORE)).toBe("vacia");
    expect(slotColor(free, DAY_BEFORE)).toBe("celeste");
  });

  it("CP-M-22: amarillo cuando el alumno la reserva", () => {
    expect(slotColor(reserved, DAY_BEFORE)).toBe("amarillo");
  });

  it("CP-M-23: vuelve a celeste si el alumno mueve su reserva", () => {
    expect(slotColor({ ...reserved, studentId: undefined }, DAY_BEFORE)).toBe(
      "celeste",
    );
  });

  it("CP-M-24: se puede iniciar de 5 min antes a 5 min después; queda naranja", () => {
    for (const minute of [-5, 0, 5])
      expect(canStart(reserved, at(minute))).toBe(true);
    expect(slotColor(started, at(2))).toBe("naranja");
    expect(slotColor(started, at(30))).toBe("naranja");
  });

  it("CP-M-25: un segundo fuera del margen ya no se puede iniciar", () => {
    expect(canStart(reserved, at(0))).toBe(true);
    expect(canStart(reserved, at(-5, -1))).toBe(false);
    expect(canStart(reserved, at(5, 1))).toBe(false);
  });

  it("CP-M-26: verde cuando el alumno la completa", () => {
    expect(canComplete(started, at(46))).toBe(true);
    expect(slotColor(completed, at(46))).toBe("verde");
  });

  it("CP-M-27: rojo si nadie la inició pasados los 5 min", () => {
    expect(slotColor(reserved, at(5))).toBe("amarillo");
    expect(slotColor(reserved, at(5, 1))).toBe("rojo");
  });

  it("CP-M-28: rojo si el alumno no se presentó, y no puede completarla", () => {
    const absent = { ...started, studentAbsent: true };
    expect(slotColor(absent, at(20))).toBe("rojo");
    expect(canComplete(absent, at(46))).toBe(false);
  });

  it("CP-M-29: no se puede iniciar sin reserva, ni completar sin iniciar", () => {
    expect(canStart(free, at(0))).toBe(false);
    expect(canStart(started, at(3))).toBe(false); // ya iniciada
    expect(canComplete(reserved, at(3))).toBe(false);
    expect(canComplete(completed, at(50))).toBe(false); // ya completada
  });

  it("CP-M-30: rojo si el alumno no responde en 48 h desde el inicio", () => {
    const limit = 2 + 48 * 60; // la marcó en el minuto 2
    expect(slotColor(started, at(limit))).toBe("naranja");
    expect(slotColor(started, at(limit, 1))).toBe("rojo");
    expect(canComplete(started, at(limit, 1))).toBe(false);
    expect(slotColor(completed, at(limit, 1))).toBe("verde");
  });
});
