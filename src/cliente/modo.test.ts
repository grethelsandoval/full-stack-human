import { afterEach, describe, expect, it, vi } from "vitest";
import { hayServidor } from "./modo.ts";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("hayServidor", () => {
  it("es verdadero solo con VITE_SERVIDOR=si", () => {
    vi.stubEnv("VITE_SERVIDOR", "si");
    expect(hayServidor()).toBe(true);
  });

  it("es falso con no, vacío o ausente", () => {
    vi.unstubAllEnvs();
    expect(hayServidor()).toBe(false);

    vi.stubEnv("VITE_SERVIDOR", "");
    expect(hayServidor()).toBe(false);

    vi.stubEnv("VITE_SERVIDOR", "no");
    expect(hayServidor()).toBe(false);
  });
});
