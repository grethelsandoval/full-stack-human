import { describe, expect, it } from "vitest";
import {
  cambiarEstado,
  formatear,
  liberacion,
  pagoProfesional,
  partes,
  puedeCobrar,
  sumar,
  total,
  type EstadoPago,
  type Monto,
  type Pago,
} from "./pagos.ts";

const bs = (centavos: number): Monto => ({ centavos, moneda: "BOB" });
const ars = (centavos: number): Monto => ({ centavos, moneda: "ARS" });
const completo = (cambios: Partial<Pago> = {}): Pago => ({
  estado: "protegido",
  total: bs(50_000),
  sesiones: [1, 2, 3, 4, 5],
  ...cambios,
});

describe("cuánto se paga", () => {
  it("CP-G-08: se paga solo esa sesión o el módulo completo, sin descuento", () => {
    const precio = bs(10_000);
    expect(total({ precio, sesiones: 5, alcance: "sesion" })).toEqual(
      bs(10_000),
    );
    expect(total({ precio, sesiones: 5, alcance: "completo" })).toEqual(
      bs(50_000),
    );
  });

  it("CP-G-09: cada moneda cobra su propio precio, sin conversión ni dólares", () => {
    const pagar = (precio: Monto) =>
      formatear(total({ precio, sesiones: 5, alcance: "completo" }));
    expect(pagar(bs(10_000))).toBe("500 Bs");
    expect(pagar(ars(1_500_000))).toBe("75.000 ARS");
    const dolares = { centavos: 1_000, moneda: "USD" } as unknown as Monto;
    expect(() => pagar(dolares)).toThrow(/Moneda/);
  });

  it("CP-G-10: lo ya pagado conserva su precio y no se cobra la diferencia", () => {
    const pagado = completo({
      total: total({ precio: bs(10_000), sesiones: 5, alcance: "completo" }),
    });
    const nuevo = total({
      precio: bs(20_000),
      sesiones: 5,
      alcance: "completo",
    });
    expect(nuevo).toEqual(bs(100_000));
    expect(
      liberacion({
        evento: { tipo: "confirmada", sesion: 1 },
        pago: pagado,
        yaLiberadas: [],
      }).partes,
    ).toEqual([{ sesion: 1, monto: bs(10_000) }]);
    expect(puedeCobrar(pagado.estado)).toBe(false);
  });

  it.each([0, -1, 10.5, Number.NaN, Number.MAX_SAFE_INTEGER])(
    "rechaza un precio de %s centavos por el módulo",
    (centavos) => {
      expect(() =>
        total({ precio: bs(centavos), sesiones: 5, alcance: "completo" }),
      ).toThrow(RangeError);
    },
  );

  it.each([0, -1, 2.5])("rechaza un módulo de %s sesiones", (sesiones) => {
    const precio = bs(10_000);
    expect(() => total({ precio, sesiones, alcance: "sesion" })).toThrow(
      RangeError,
    );
    expect(() => partes(precio, sesiones)).toThrow(RangeError);
  });
});

describe("partes", () => {
  it("CP-G-11: 1000 centavos en 3 partes suman 1000, con la diferencia en la última", () => {
    expect(partes(bs(1000), 3)).toEqual([bs(333), bs(333), bs(334)]);
  });

  it("nunca pierde ni agrega un centavo", () => {
    for (const centavos of [1, 2, 99, 100, 1001, 49_999]) {
      for (const sesiones of [1, 2, 3, 5, 7]) {
        const [primera, ...resto] = partes(ars(centavos), sesiones);
        expect(sumar(primera, ...resto)).toEqual(ars(centavos));
      }
    }
  });

  it("no se pueden sumar montos de monedas distintas", () => {
    expect(() => sumar(bs(100), ars(100))).toThrow(/distintas/);
    expect(sumar(bs(100), bs(50), bs(1))).toEqual(bs(151));
  });
});

describe("cuánto se libera", () => {
  it.each(["confirmada", "sin_respuesta_48h", "sesion_perdida"] as const)(
    "CP-G-11: «%s» libera solo esa sesión y el resto sigue retenido",
    (tipo) => {
      expect(
        liberacion({
          evento: { tipo, sesion: 2 },
          pago: completo(),
          yaLiberadas: [],
        }),
      ).toEqual({
        partes: [{ sesion: 2, monto: bs(10_000) }],
        estado: "parcial",
      });
    },
  );

  it("CP-G-11: liberar dos veces la misma sesión no cambia nada", () => {
    expect(
      liberacion({
        evento: { tipo: "confirmada", sesion: 2 },
        pago: completo({ estado: "parcial" }),
        yaLiberadas: [2],
      }),
    ).toEqual({ partes: [], estado: "parcial" });
  });

  it("CP-G-11: las cinco sesiones, en cualquier orden, liberan justo el total", () => {
    let pago = completo({ total: bs(1003) });
    const yaLiberadas: number[] = [];
    const liberado: Monto[] = [];
    for (const sesion of [5, 1, 3, 2, 4]) {
      const r = liberacion({
        evento: { tipo: "confirmada", sesion },
        pago,
        yaLiberadas,
      });
      pago = { ...pago, estado: cambiarEstado(pago.estado, r.estado) };
      yaLiberadas.push(...r.partes.map((p) => p.sesion));
      liberado.push(...r.partes.map((p) => p.monto));
    }
    expect(sumar(bs(0), ...liberado)).toEqual(bs(1003));
    expect(pago.estado).toBe("liberado");
  });

  it("una sesión pagada sola libera todo su pago", () => {
    expect(
      liberacion({
        evento: { tipo: "confirmada", sesion: 3 },
        pago: completo({ total: ars(1_500_000), sesiones: [3] }),
        yaLiberadas: [],
      }),
    ).toEqual({
      partes: [{ sesion: 3, monto: ars(1_500_000) }],
      estado: "liberado",
    });
  });

  it("abandono con 2 de 5 sesiones liberadas: libera las 3 restantes", () => {
    const r = liberacion({
      evento: { tipo: "abandono" },
      pago: completo({ estado: "parcial", total: bs(1003) }),
      yaLiberadas: [1, 2],
    });
    expect(r).toEqual({
      partes: [
        { sesion: 3, monto: bs(200) },
        { sesion: 4, monto: bs(200) },
        { sesion: 5, monto: bs(203) },
      ],
      estado: "liberado",
    });
    expect(
      liberacion({
        evento: { tipo: "abandono" },
        pago: completo({ estado: r.estado }),
        yaLiberadas: [1, 2, 3, 4, 5],
      }).partes,
    ).toEqual([]);
  });

  it.each(["congelado", "creado", "devuelto", "liberado"] as const)(
    "un pago «%s» no libera nada",
    (estado) => {
      for (const evento of [
        { tipo: "confirmada", sesion: 1 },
        { tipo: "sin_respuesta_48h", sesion: 1 },
        { tipo: "abandono" },
      ] as const) {
        expect(
          liberacion({ evento, pago: completo({ estado }), yaLiberadas: [] }),
        ).toEqual({ partes: [], estado });
      }
    },
  );

  it("falla si el pago no cubre la sesión o la repite", () => {
    const evento = { tipo: "confirmada", sesion: 4 } as const;
    expect(() =>
      liberacion({
        evento,
        pago: completo({ sesiones: [3] }),
        yaLiberadas: [],
      }),
    ).toThrow(/no cubre/);
    expect(() =>
      liberacion({
        evento,
        pago: completo({ sesiones: [4, 4] }),
        yaLiberadas: [],
      }),
    ).toThrow(/repite/);
  });
});

describe("lo que recibe la profesional", () => {
  it("es su monto fijo en bolivianos por cada sesión liberada", () => {
    expect(
      pagoProfesional({ montoPorSesionBs: 7_000, sesionesLiberadas: 3 }),
    ).toEqual(bs(21_000));
    expect(
      pagoProfesional({ montoPorSesionBs: 7_000, sesionesLiberadas: 0 }),
    ).toEqual(bs(0));
  });

  it.each([
    [-1, 1],
    [7_000.5, 1],
    [7_000, -1],
    [7_000, 1.5],
  ])("rechaza %s centavos por %s sesiones", (montoPorSesionBs, sesiones) => {
    expect(() =>
      pagoProfesional({ montoPorSesionBs, sesionesLiberadas: sesiones }),
    ).toThrow(RangeError);
  });
});

describe("estados del pago", () => {
  const estados: EstadoPago[] = [
    "creado",
    "protegido",
    "parcial",
    "congelado",
    "liberado",
    "devuelto",
  ];

  it("CP-G-01: solo se cobra un pago recién creado", () => {
    expect(estados.filter(puedeCobrar)).toEqual(["creado"]);
  });

  it("permite solo los cambios previstos", () => {
    const permitidos = estados.flatMap((desde) =>
      estados
        .filter((hacia) => {
          try {
            return cambiarEstado(desde, hacia) === hacia;
          } catch {
            return false;
          }
        })
        .map((hacia) => `${desde} → ${hacia}`),
    );
    expect(permitidos).toEqual([
      "creado → protegido",
      "protegido → parcial",
      "protegido → congelado",
      "protegido → liberado",
      "protegido → devuelto",
      "parcial → parcial",
      "parcial → congelado",
      "parcial → liberado",
      "congelado → protegido",
      "congelado → parcial",
      "congelado → liberado",
      "congelado → devuelto",
    ]);
  });
});

describe("formatear", () => {
  it.each([
    [bs(10_000), "100 Bs"],
    [ars(1_500_000), "15.000 ARS"],
    [ars(123_456_789), "1.234.567,89 ARS"],
    [bs(9_950), "99,50 Bs"],
    [bs(5), "0,05 Bs"],
    [bs(0), "0 Bs"],
    [bs(100_000), "1.000 Bs"],
  ])("muestra %o como «%s»", (monto, texto) => {
    expect(formatear(monto)).toBe(texto);
  });
});
