/**
 * Panel de la psicóloga. Cada prueba lleva el ID de su caso en qa/casos/.
 *
 * Los colores del calendario ya tienen pruebas: son la regla central del panel.
 * Las pantallas están como `it.todo`; su prueba se escribe al empezar cada una.
 *
 * `it.fails` = en rojo: la regla todavía no existe en la app.
 */
import { describe, expect, it } from "vitest";

/** Una casilla del calendario. Nombres provisionales, se definen al programar. */
interface Slot {
  startsAt: string;
  available: boolean;
  /** Alumno que la reservó y pagó. */
  studentId?: string;
  /** Cuándo la marcó la psicóloga como iniciada. */
  startedAt?: string;
  /** Cuándo la marcó el alumno como completada. */
  completedAt?: string;
  studentAbsent?: boolean;
}

interface Agenda {
  slotColor: (
    slot: Slot,
    now: Date,
  ) => "vacia" | "celeste" | "amarillo" | "naranja" | "verde" | "rojo";
  canStart: (slot: Slot, now: Date) => boolean;
  canComplete: (slot: Slot, now: Date) => boolean;
}

/** `agenda.ts` aún no existe: mientras falte, estas pruebas quedan en rojo. */
async function agenda(): Promise<Agenda> {
  const load = import.meta.glob<Agenda>("./agenda.ts")["./agenda.ts"];
  if (!load) throw new Error("Falta programar src/dapp/agenda.ts");
  return load();
}

const free: Slot = { startsAt: "2026-10-06T23:00:00.000Z", available: true };
const reserved: Slot = { ...free, studentId: "ana" };
const started: Slot = { ...reserved, startedAt: "2026-10-06T23:02:00.000Z" };
const completed: Slot = { ...started, completedAt: "2026-10-06T23:46:00.000Z" };

/** Minutos (y segundos) desde la hora de la sesión. */
const at = (minutes: number, seconds = 0) =>
  new Date(Date.parse(free.startsAt) + (minutes * 60 + seconds) * 1000);
const DAY_BEFORE = at(-24 * 60);

describe("Colores del calendario", () => {
  it.fails(
    "CP-M-20: vacía hasta que la marca disponible; luego celeste",
    async () => {
      const { slotColor } = await agenda();
      expect(slotColor({ ...free, available: false }, DAY_BEFORE)).toBe(
        "vacia",
      );
      expect(slotColor(free, DAY_BEFORE)).toBe("celeste");
    },
  );

  it.fails("CP-M-22: amarillo cuando el alumno la reserva", async () => {
    const { slotColor } = await agenda();
    expect(slotColor(reserved, DAY_BEFORE)).toBe("amarillo");
  });

  it.fails(
    "CP-M-23: vuelve a celeste si el alumno mueve su reserva",
    async () => {
      const { slotColor } = await agenda();
      expect(slotColor({ ...reserved, studentId: undefined }, DAY_BEFORE)).toBe(
        "celeste",
      );
    },
  );

  it.fails(
    "CP-M-24: se puede iniciar de 5 min antes a 5 min después; queda naranja",
    async () => {
      const { canStart, slotColor } = await agenda();
      for (const minute of [-5, 0, 5])
        expect(canStart(reserved, at(minute))).toBe(true);
      expect(slotColor(started, at(2))).toBe("naranja");
      expect(slotColor(started, at(30))).toBe("naranja");
    },
  );

  it.fails(
    "CP-M-25: un segundo fuera del margen ya no se puede iniciar",
    async () => {
      const { canStart } = await agenda();
      expect(canStart(reserved, at(0))).toBe(true);
      expect(canStart(reserved, at(-5, -1))).toBe(false);
      expect(canStart(reserved, at(5, 1))).toBe(false);
    },
  );

  it.fails("CP-M-26: verde cuando el alumno la completa", async () => {
    const { canComplete, slotColor } = await agenda();
    expect(canComplete(started, at(46))).toBe(true);
    expect(slotColor(completed, at(46))).toBe("verde");
  });

  it.fails("CP-M-27: rojo si nadie la inició pasados los 5 min", async () => {
    const { slotColor } = await agenda();
    expect(slotColor(reserved, at(5))).toBe("amarillo");
    expect(slotColor(reserved, at(5, 1))).toBe("rojo");
  });

  it.fails(
    "CP-M-28: rojo si el alumno no se presentó, y no puede completarla",
    async () => {
      const { canComplete, slotColor } = await agenda();
      const absent = { ...started, studentAbsent: true };
      expect(slotColor(absent, at(20))).toBe("rojo");
      expect(canComplete(absent, at(46))).toBe(false);
    },
  );

  it.fails(
    "CP-M-29: no se puede iniciar sin reserva, ni completar sin iniciar",
    async () => {
      const { canComplete, canStart } = await agenda();
      expect(canStart(free, at(0))).toBe(false);
      expect(canStart(started, at(3))).toBe(false); // ya iniciada
      expect(canComplete(reserved, at(3))).toBe(false);
      expect(canComplete(completed, at(50))).toBe(false); // ya completada
    },
  );

  it.fails(
    "CP-M-30: rojo si el alumno no responde en 48 h desde el inicio",
    async () => {
      const { canComplete, slotColor } = await agenda();
      const limit = 2 + 48 * 60; // la marcó en el minuto 2
      expect(slotColor(started, at(limit))).toBe("naranja");
      expect(slotColor(started, at(limit, 1))).toBe("rojo");
      expect(canComplete(started, at(limit, 1))).toBe(false);
      expect(slotColor(completed, at(limit, 1))).toBe("verde");
    },
  );
});

describe("Psicóloga 1. Entrar con Google", () => {
  it.todo("CP-M-02: entrar con Google");
  it.todo("CP-M-03: primer ingreso");
  it.todo("CP-M-04: cada rol ve solo lo suyo");
});

describe("Psicóloga 2. Completar sus datos (onboarding)", () => {
  it.todo("CP-M-05: completar sus datos");
  it.todo("CP-M-06: falta un dato");
  it.todo("CP-M-07: foto que no sirve");
});

describe("Psicóloga 3. Crear y editar módulos", () => {
  it.todo("CP-M-08: crear un módulo");
  it.todo("CP-M-09: módulo con datos no válidos");
  it.todo("CP-M-10: crear una versión nueva del módulo");
  it.todo("CP-M-11: los alumnos inscritos conservan su versión");
});

describe("Psicóloga 4. Perfil y cobros", () => {
  it.todo("CP-M-12: información básica");
  it.todo("CP-M-13: ver su saldo");
});

describe("Psicóloga 5. Inicio: sesiones de la semana", () => {
  it.todo("CP-M-16: sesiones de la semana");
  it.todo("CP-M-17: día sin sesiones");
  it.todo("CP-M-18: horas en su zona");
});

describe("Psicóloga 6. Calendario y disponibilidad", () => {
  it.todo("CP-M-01: quitar un horario disponible");
  it.todo("CP-M-19: abrir el calendario");
  it.todo("CP-M-21: casillas que no se tocan");
});

describe("Psicóloga 7. Estados de la sesión", () => {
  it.todo("CP-H-01: doble confirmación");
  it.todo("CP-M-37: registrar que el alumno faltó");
});

describe("Psicóloga 8. Detalle de la sesión y perfil del alumno", () => {
  it.todo("CP-M-31: detalle de la sesión");
  it.todo("CP-M-32: ir al perfil del alumno");
  it.todo("CP-M-33: perfil del alumno");
  it.todo("CP-M-34: perfil con datos vacíos");
  it.todo("CP-M-35: solo sus alumnos");
  it.todo("CP-M-36: sin resultados de tests");
});
