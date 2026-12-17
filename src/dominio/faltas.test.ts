import { describe, expect, it } from "vitest";
import {
  alFaltar,
  alVencerReposicion,
  puedeReprogramar,
  type Sesion,
} from "./faltas";

const INICIA = new Date("2026-10-06T23:00:00.000Z");
const FALTA = new Date("2026-10-06T23:20:00.000Z");
/** Horas y segundos desde una fecha. */
const desde = (fecha: Date, horas: number, segundos = 0) =>
  new Date(fecha.getTime() + (horas * 3600 + segundos) * 1000);

const consultar = (ahora: Date, datos: Partial<Sesion> = {}) =>
  puedeReprogramar({ iniciaEn: INICIA, faltas: 0, ...datos, ahora });

const LIBRE = { puede: true, cuentaComoFalta: false };
const CON_FALTA = { puede: true, cuentaComoFalta: true };
const no = (motivo: string) => ({
  puede: false,
  cuentaComoFalta: false,
  motivo,
});

describe("Reprogramar antes de la hora", () => {
  it.each([0, 1])(
    "CP-F-02: con 24 h exactas o más es libre y no cuenta, con %i faltas",
    (faltas) => {
      expect(consultar(desde(INICIA, -72), { faltas })).toEqual(LIBRE);
      expect(consultar(desde(INICIA, -24, -1), { faltas })).toEqual(LIBRE);
      expect(consultar(desde(INICIA, -24), { faltas })).toEqual(LIBRE);
    },
  );

  it("CP-F-03: con menos de 24 h y antes de la hora, cuenta como primera falta", () => {
    expect(consultar(desde(INICIA, -24, 1))).toEqual(CON_FALTA);
    expect(consultar(desde(INICIA, 0, -1))).toEqual(CON_FALTA);
  });

  it("CP-F-03: desde la hora de la sesión ya no se puede", () => {
    expect(consultar(INICIA)).toEqual(no("ya_empezo"));
    expect(consultar(desde(INICIA, 0, 1))).toEqual(no("ya_empezo"));
  });

  it("CP-F-08: si ya usó su oportunidad, con menos de 24 h no puede", () => {
    const usada = { faltas: 1 };
    expect(consultar(desde(INICIA, -24, 1), usada)).toEqual(
      no("oportunidad_usada"),
    );
    expect(consultar(desde(INICIA, 0, -1), usada)).toEqual(
      no("oportunidad_usada"),
    );
  });

  it("CP-F-08: respeta otro límite de oportunidades", () => {
    const ahora = desde(INICIA, -1);
    expect(consultar(ahora, { faltas: 1, limite: 2 })).toEqual(CON_FALTA);
    expect(consultar(ahora, { faltas: 0, limite: 0 })).toEqual(
      no("oportunidad_usada"),
    );
  });
});

describe("La profesional no la inició", () => {
  it.each([0, 1, 2])(
    "CP-H-13: se reprograma siempre, sin falta ni fecha límite, con %i faltas",
    (faltas) => {
      for (const horas of [0.1, 48, 24 * 365])
        expect(
          consultar(desde(INICIA, horas), { faltas, noIniciada: true }),
        ).toEqual({ ...LIBRE, sinFechaLimite: true });
    },
  );
});

describe("El builder faltó", () => {
  it("CP-H-14: la primera vez repone hasta 48 h exactas después de la marca", () => {
    const primera = { faltas: 1, faltaEn: FALTA };
    expect(consultar(FALTA, primera)).toEqual(LIBRE);
    expect(consultar(desde(FALTA, 48, -1), primera)).toEqual(LIBRE);
    expect(consultar(desde(FALTA, 48), primera)).toEqual(LIBRE);
    expect(consultar(desde(FALTA, 48, 1), primera)).toEqual(
      no("reposicion_vencida"),
    );
  });

  it("CP-H-15: la segunda vez no puede reponer, aunque esté dentro de 48 h", () => {
    expect(consultar(desde(FALTA, 1), { faltas: 2, faltaEn: FALTA })).toEqual(
      no("oportunidad_usada"),
    );
  });

  it.each(["sesion", "completo"] as const)(
    "CP-H-14: la primera falta da 48 h para reponer (%s)",
    (modalidad) => {
      expect(alFaltar({ modalidad, faltas: 1, faltaEn: FALTA })).toEqual({
        resultado: "reponer",
        hasta: new Date("2026-10-08T23:20:00.000Z"),
      });
    },
  );

  it("CP-H-15: pago por sesión: a la segunda falta pierde la sesión", () => {
    expect(
      alFaltar({ modalidad: "sesion", faltas: 2, faltaEn: FALTA }),
    ).toEqual({ resultado: "pierde_sesion" });
  });

  it("CP-H-16: módulo completo: a la segunda falta abandona el módulo", () => {
    expect(
      alFaltar({ modalidad: "completo", faltas: 2, faltaEn: FALTA }),
    ).toEqual({ resultado: "abandona_modulo" });
  });

  it("CP-H-15: pago por sesión sin reponer: pierde la sesión y la siguiente se paga", () => {
    expect(alVencerReposicion("sesion")).toEqual({
      resultado: "pierde_sesion",
      sumaFalta: false,
      pagaDeNuevo: true,
    });
  });

  it("CP-H-17: módulo completo sin reponer: pierde solo esa sesión, sin otra falta", () => {
    expect(alVencerReposicion("completo")).toEqual({
      resultado: "pierde_sesion",
      sumaFalta: false,
      pagaDeNuevo: false,
    });
  });
});
