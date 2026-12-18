/**
 * Sitio privado de pacientes. Las pruebas de cada caso están junto a su
 * pantalla o a su caso de uso, en `pacientes/` y en `servidor/`.
 *
 * CP-Q-12: `pacientes/servidor/comun/esquema.test.ts`.
 * CP-Q-13: `compartido/contrato.test.ts`.
 */
import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("sitio de pacientes", () => {
  it("las pruebas de acceso y del contrato siguen en su sitio", () => {
    expect(existsSync("pacientes/servidor/acceso.test.ts")).toBe(true);
    expect(existsSync("compartido/contrato.test.ts")).toBe(true);
    expect(existsSync("pacientes/servidor/comun/esquema.test.ts")).toBe(true);
  });
});
