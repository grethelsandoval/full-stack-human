import { describe, expect, it } from "vitest";
import {
  avance,
  datosPublicos,
  enlace,
  esIdValido,
  type EstadoSesion,
  faltan,
  formatoId,
  puedeEmitir,
  type SesionDelModulo,
  textoFaltan,
} from "./certificados";

/** Sesiones 1, 2, 3… con estos estados. */
const sesiones = (...estados: EstadoSesion[]): SesionDelModulo[] =>
  estados.map((estado, i) => ({ numero: i + 1, estado }));
const confirmadas = (cuantas: number) =>
  sesiones(...Array<EstadoSesion>(cuantas).fill("confirmada"));

describe("Cuándo se emite", () => {
  it("CP-J-04: con 4 de 5 sesiones no se emite y dice cuántas faltan", () => {
    expect(puedeEmitir(confirmadas(4), 5)).toBe(false);
    expect(faltan(confirmadas(4), 5)).toBe(1);
    expect(puedeEmitir(confirmadas(5), 5)).toBe(true);
    expect(faltan(confirmadas(5), 5)).toBe(0);
  });

  it("CP-J-08: una sesión 4 confirmada no cuenta en un módulo de 3", () => {
    const sinLaTercera: SesionDelModulo[] = [
      ...sesiones("confirmada", "confirmada", "retenida"),
      { numero: 4, estado: "confirmada" },
    ];
    expect(avance(sinLaTercera, 3)).toBe(2);
    expect(faltan(sinLaTercera, 3)).toBe(1);
    expect(puedeEmitir(sinLaTercera, 3)).toBe(false);

    expect(avance([{ numero: 4, estado: "confirmada" }], 3)).toBe(0);
    expect(puedeEmitir([{ numero: 4, estado: "confirmada" }], 3)).toBe(false);
    // Las tres primeras sí completan el módulo; la cuarta no suma otra.
    expect(avance(confirmadas(4), 3)).toBe(3);
    expect(puedeEmitir(confirmadas(4), 3)).toBe(true);
  });

  it.each([3, 5, 8])(
    "CP-J-08: un módulo de %i sesiones se completa en la última, ni antes ni después",
    (total) => {
      for (let hechas = 0; hechas < total; hechas++) {
        expect(puedeEmitir(confirmadas(hechas), total)).toBe(false);
        expect(faltan(confirmadas(hechas), total)).toBe(total - hechas);
      }
      expect(puedeEmitir(confirmadas(total), total)).toBe(true);
    },
  );

  it.each([3, 5, 8])(
    "CP-J-09: en un módulo de %i, una sesión sin respuesta en 48 h también cuenta",
    (total) => {
      const todas: SesionDelModulo[] = [
        ...confirmadas(total - 1),
        { numero: total, estado: "sin_respuesta" },
      ];
      expect(avance(todas, total)).toBe(total);
      expect(puedeEmitir(todas, total)).toBe(true);
    },
  );

  it.each<EstadoSesion>([
    "retenida",
    "reservada",
    "iniciada",
    "no_iniciada",
    "falta",
    "perdida",
    "cancelada",
  ])("CP-J-09: una sesión «%s» no cuenta", (estado) => {
    const todas = sesiones("confirmada", "confirmada", estado);
    expect(avance(todas, 3)).toBe(2);
    expect(puedeEmitir(todas, 3)).toBe(false);
  });

  it("CP-J-09: una sesión perdida cuenta cuando se repite y se completa, una sola vez", () => {
    const repetida: SesionDelModulo[] = [
      ...sesiones("confirmada", "perdida"),
      { numero: 2, estado: "confirmada" },
    ];
    expect(avance(repetida, 3)).toBe(2);
    expect(avance([...repetida, { numero: 2, estado: "confirmada" }], 3)).toBe(
      2,
    );
  });

  it("CP-J-04: un módulo sin sesiones definidas no da certificado", () => {
    expect(puedeEmitir([], 0)).toBe(false);
  });

  it("CP-J-04: el aviso distingue una sesión de varias", () => {
    expect(textoFaltan(3)).toBe("Te faltan 3 sesiones para tu certificado");
    expect(textoFaltan(1)).toBe("Te falta 1 sesión para tu certificado");
  });
});

describe("ID y enlace", () => {
  it("escribe el ID con el año y seis cifras", () => {
    expect(formatoId(2026, 123)).toBe("FSH-2026-000123");
    expect(formatoId(2027, 999_999)).toBe("FSH-2027-999999");
    expect(formatoId(2027, 1_000_000)).toBe("FSH-2027-1000000");
  });

  it("todo ID que escribe es válido", () => {
    for (const numero of [1, 123, 999_999, 1_000_000])
      expect(esIdValido(formatoId(2026, numero))).toBe(true);
  });

  it.each([
    "",
    "FSH-2026-123",
    "FSH-2026-000000",
    "FSH-2026-0000123",
    "FSH-26-000123",
    "fsh-2026-000123",
    "FSH-2026-00012a",
    " FSH-2026-000123",
    "FSH-2026-000123\n",
    "FSH-CRED-RC-123456",
  ])("«%s» no es un ID válido", (texto) => {
    expect(esIdValido(texto)).toBe(false);
  });

  it.each([
    [2026, 0],
    [2026, -1],
    [2026, 1.5],
    [26, 1],
  ])("no escribe un ID con año %d y número %d", (anio, numero) => {
    expect(() => formatoId(anio, numero)).toThrow(RangeError);
  });

  it("el enlace lleva a la verificación, con su código", () => {
    expect(enlace("FSH-2026-000123", "a1b2")).toBe(
      "/verificar/FSH-2026-000123?c=a1b2",
    );
    expect(enlace("FSH-2026-000123", "a+b/c=&x")).toBe(
      "/verificar/FSH-2026-000123?c=a%2Bb%2Fc%3D%26x",
    );
  });
});

describe("Datos públicos", () => {
  it("solo muestra lo del certificado, aunque el objeto traiga más", () => {
    const guardado = {
      id: "FSH-2026-000123",
      nombre: "Builder Ejemplo",
      habilidad: "Regulación de metas",
      capa: "Runtime (Autogestión)",
      emitidoEn: new Date("2026-11-03T12:00:00.000Z"),
      codigo: "a1b2",
      correo: "builder@ejemplo.com",
      personaId: "p-1",
      pagos: [{ monto: 10_000, moneda: "BOB" }],
      pruebas: [{ prueba: "bessi", estado: "completado" }],
    };
    expect(datosPublicos(guardado)).toEqual({
      id: "FSH-2026-000123",
      nombre: "Builder Ejemplo",
      habilidad: "Regulación de metas",
      capa: "Runtime (Autogestión)",
      fecha: new Date("2026-11-03T12:00:00.000Z"),
      emisor: "Full Stack Human",
    });
  });
});
