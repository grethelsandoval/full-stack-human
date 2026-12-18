import { describe, expect, it } from "vitest";
import { isDAppPath, parseRoute, routeToHash, type Route } from "./routes";

describe("rutas", () => {
  it("round-trips every route through the hash", () => {
    const routes: Route[] = [
      { name: "inicio" },
      { name: "check" },
      { name: "check-preguntas" },
      { name: "check-resultado" },
      { name: "modulos" },
      { name: "modulo", id: "x" },
      { name: "agendar", id: "x" },
      { name: "pagar", id: "x" },
      { name: "recarga", id: "x" },
      { name: "sesion", id: "C1" },
      { name: "reprogramar", id: "C1" },
      { name: "confirmar", id: "C1" },
      { name: "liberada", id: "C1" },
      { name: "sesiones" },
      { name: "reclamar", id: "x" },
      { name: "credenciales" },
      { name: "credencial", id: "x" },
      { name: "perfil" },
      { name: "mi-modulo", id: "x" },
      { name: "problema", id: "C1" },
      { name: "calendario" },
      { name: "pagos" },
      { name: "avisos" },
      { name: "pruebas" },
      { name: "datos" },
      { name: "ayuda" },
      { name: "privacidad" },
      { name: "terminos" },
    ];
    for (const route of routes)
      expect(parseRoute(routeToHash(route))).toEqual(route);
    expect(parseRoute("#/desconocida")).toEqual({ name: "inicio" });
    expect(isDAppPath("/app")).toBe(true);
    expect(isDAppPath("/")).toBe(false);
  });
});

describe("direcciones", () => {
  it.each<[string, Route]>([
    ["#/mi-modulo/x", { name: "mi-modulo", id: "x" }],
    ["#/problema/C1", { name: "problema", id: "C1" }],
    ["#/calendario", { name: "calendario" }],
    ["#/pagos", { name: "pagos" }],
    ["#/avisos", { name: "avisos" }],
    ["#/pruebas", { name: "pruebas" }],
    ["#/datos", { name: "datos" }],
    ["#/ayuda", { name: "ayuda" }],
    ["#/privacidad", { name: "privacidad" }],
    ["#/terminos", { name: "terminos" }],
  ])("%s es la dirección de su ruta nueva", (hash, route) => {
    expect(routeToHash(route)).toBe(hash);
    expect(parseRoute(hash)).toEqual(route);
  });

  it.each([
    "",
    "#/",
    "#/desconocida",
    "#/desconocida/x",
    "#/mi-modulo",
    "#/problema",
  ])("«%s» lleva al inicio", (hash) =>
    expect(parseRoute(hash)).toEqual({ name: "inicio" }),
  );
});
