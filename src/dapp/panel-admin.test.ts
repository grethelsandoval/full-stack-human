/**
 * Panel de administración. Cada prueba lleva el ID de su caso en qa/casos/.
 * Las pantallas están como `it.todo`; su prueba se escribe al empezar cada una.
 */
import { describe, expect, it } from "vitest";
import {
  canActivate,
  metrics,
  paymentOptions,
  type Platform,
  type Prices,
  type Session,
} from "./admin";

const PRICES: Prices = {
  BOB: { active: true, price: 100 },
  ARS: { active: true, price: 15000 },
};
const EMPTY: Platform = {
  psychologists: [],
  students: [],
  sessions: [],
  enrollments: [],
};

describe("Reglas de las monedas", () => {
  it("CP-N-10: solo se activa una moneda con precio", () => {
    const off: Prices = { ...PRICES, ARS: { active: false, price: 15000 } };
    const noPrice: Prices = { ...PRICES, ARS: { active: false, price: null } };
    expect(canActivate(off, "ARS")).toBe(true);
    expect(canActivate(noPrice, "ARS")).toBe(false);
    expect(paymentOptions(PRICES)).toEqual([
      { currency: "BOB", price: 100 },
      { currency: "ARS", price: 15000 },
    ]);
  });

  it("CP-N-11: la moneda desactivada no aparece al pagar", () => {
    const off: Prices = { ...PRICES, ARS: { active: false, price: 15000 } };
    expect(paymentOptions(off)).toEqual([{ currency: "BOB", price: 100 }]);
  });

  it("CP-N-12: sin monedas activas no hay cómo pagar", () => {
    expect(
      paymentOptions({
        BOB: { active: false, price: 100 },
        ARS: { active: false, price: 15000 },
      }),
    ).toEqual([]);
  });
});

describe("Cálculo de las métricas", () => {
  it("CP-N-15: cuenta solo las psicólogas activas", () => {
    const psychologists: Platform["psychologists"] = [
      { status: "activa" },
      { status: "activa" },
      { status: "invitada" },
      { status: "baja" },
    ];
    expect(metrics({ ...EMPTY, psychologists }).psychologists).toBe(2);
  });

  it("CP-N-16: cuenta las sesiones iniciadas y pagadas", () => {
    const studentId = "ana";
    const startedAt = "2026-10-06T23:02:00.000Z";
    const completedAt = "2026-10-06T23:46:00.000Z";
    const sessions: Session[] = [
      { studentId, status: "released", startedAt, completedAt },
      { studentId, status: "released", startedAt }, // sin respuesta en 48 h
      { studentId, status: "released", startedAt, studentAbsent: true },
      { studentId, status: "funded", startedAt }, // espera al alumno
      { studentId, status: "funded" }, // por venir o no iniciada
      { studentId, status: "created" }, // sin pagar
    ];
    expect(metrics({ ...EMPTY, sessions }).sessionsGiven).toBe(2);
  });

  it("CP-N-17: cuenta a quienes terminaron el check", () => {
    const students: Platform["students"] = [
      { id: "ana", check: "terminado" },
      { id: "beto", check: "a medias" },
      { id: "caro", check: "sin empezar" },
    ];
    expect(metrics({ ...EMPTY, students }).onboarded).toBe(1);
  });

  it("CP-N-18: cuenta una vez a cada alumno que pagó", () => {
    const sessions: Session[] = [
      { studentId: "ana", status: "released" },
      { studentId: "ana", status: "funded" },
      { studentId: "beto", status: "disputed" }, // pagó y reportó un problema
      { studentId: "caro", status: "created" }, // no llegó a pagar
    ];
    expect(metrics({ ...EMPTY, sessions }).enrolled).toBe(2);
  });

  it("CP-N-19: cuenta una vez a quien tiene un módulo en curso", () => {
    const enrollments: Platform["enrollments"] = [
      { studentId: "ana", status: "en curso" },
      { studentId: "ana", status: "en curso" },
      { studentId: "beto", status: "terminado" },
      { studentId: "beto", status: "en curso" },
      { studentId: "caro", status: "terminado" },
      { studentId: "dani", status: "abandonado" },
    ];
    expect(metrics({ ...EMPTY, enrollments }).takingModules).toBe(2);
  });
});

describe("Administración 1. Acceso", () => {
  it.todo("CP-N-02: entrar como administrador");
  it.todo("CP-N-03: quién no puede entrar");
});

describe("Administración 2. Psicólogas", () => {
  it.todo("CP-N-04: dar de alta a una psicóloga");
  it.todo("CP-N-05: correo no válido o repetido");
  it.todo("CP-N-06: dar de baja a una psicóloga");
  it.todo("CP-N-07: baja con sesiones pendientes");
});

describe("Administración 3. Precios y monedas", () => {
  it.todo("CP-N-08: fijar el precio por moneda");
  it.todo("CP-N-09: precio no válido");
  it.todo("CP-N-27: fijar cuánto cobra la psicóloga");
});

describe("Administración 4. Módulos", () => {
  it.todo("CP-N-13: revisar y publicar un módulo");
  it.todo("CP-N-14: devolver un módulo con comentarios");
});

describe("Administración 5. Métricas", () => {
  it.todo("CP-N-20: filtrar por fechas");
  it.todo("CP-N-21: dinero, faltas y módulos");
  it.todo("CP-N-22: métricas sin datos sensibles");
});

describe("Administración 6. Por resolver", () => {
  it.todo("CP-N-24: sesiones sin iniciar");
});

describe("Administración 7. Historial y datos", () => {
  it.todo("CP-N-25: historial de cambios");
  it.todo("CP-N-26: los mismos datos en las tres partes");
});
