import { describe, expect, it } from "vitest";
import { formatear, type Monto } from "./pagos.ts";

describe("formatear USDC", () => {
  it("muestra 300 centavos como «3,00 USDC»", () => {
    expect(formatear({ centavos: 300, moneda: "USDC" })).toBe("3,00 USDC");
  });

  it("una moneda desconocida sigue lanzando", () => {
    const dolares = { centavos: 300, moneda: "USD" } as unknown as Monto;
    expect(() => formatear(dolares)).toThrow(/Moneda/);
  });

  it("BOB y ARS no cambian", () => {
    expect(formatear({ centavos: 10_000, moneda: "BOB" })).toBe("100 Bs");
    expect(formatear({ centavos: 1_500_000, moneda: "ARS" })).toBe(
      "15.000 ARS",
    );
    expect(formatear({ centavos: 9_950, moneda: "BOB" })).toBe("99,50 Bs");
    expect(formatear({ centavos: 5, moneda: "ARS" })).toBe("0,05 ARS");
    expect(formatear({ centavos: 0, moneda: "BOB" })).toBe("0 Bs");
  });
});
