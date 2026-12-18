import { describe, expect, it, vi } from "vitest";
import { crearHttp, ErrorHttp } from "./http.ts";

const json = (cuerpo: unknown, status = 200) =>
  new Response(JSON.stringify(cuerpo), {
    status,
    headers: { "content-type": "application/json" },
  });

function preparar(respuesta: () => Promise<Response>) {
  const fetch = vi.fn<typeof globalThis.fetch>(respuesta);
  const alCerrarSesion = vi.fn();
  const http = crearHttp({
    fetch,
    token: async () => "token-de-ejemplo",
    alCerrarSesion,
  });
  return { http, fetch, alCerrarSesion };
}

describe("peticiones a /api", () => {
  it("envían el token y el cuerpo, y devuelven el JSON", async () => {
    const { http, fetch } = preparar(async () => json({ rol: "builder" }));
    expect(await http.pedir("POST", "/api/yo/primer-acceso", { a: 1 })).toEqual(
      { rol: "builder" },
    );
    const [ruta, opciones] = fetch.mock.calls[0];
    expect(ruta).toBe("/api/yo/primer-acceso");
    expect(opciones).toMatchObject({
      method: "POST",
      body: '{"a":1}',
      headers: {
        authorization: "Bearer token-de-ejemplo",
        "content-type": "application/json",
      },
    });
  });

  it("sin sesión no envían token", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(
      async () => new Response(null, { status: 204 }),
    );
    const http = crearHttp({
      fetch,
      token: async () => null,
      alCerrarSesion: () => {},
    });
    expect(await http.pedir("GET", "/api/yo")).toBeUndefined();
    expect(fetch.mock.calls[0][1]?.headers).toEqual({});
  });

  it("un 401 cierra la sesión", async () => {
    const { http, alCerrarSesion } = preparar(async () =>
      json(
        {
          error: {
            codigo: "sin_sesion",
            mensaje: "Inicia sesión para continuar.",
          },
        },
        401,
      ),
    );
    const error = await http
      .pedir<never>("GET", "/api/yo")
      .catch((e: unknown) => e as ErrorHttp);
    expect(error).toBeInstanceOf(ErrorHttp);
    expect(error).toMatchObject({
      codigo: "sin_sesion",
      estado: 401,
      message: "Inicia sesión para continuar.",
      reintentable: false,
    });
    expect(alCerrarSesion).toHaveBeenCalledOnce();
  });

  it("un corte de red da un error que permite reintentar", async () => {
    const { http, alCerrarSesion } = preparar(async () => {
      throw new TypeError("Failed to fetch");
    });
    const error = await http
      .pedir<never>("GET", "/api/yo")
      .catch((e: unknown) => e as ErrorHttp);
    expect(error).toMatchObject({
      codigo: "sin_conexion",
      estado: 0,
      reintentable: true,
    });
    expect(error.message).toMatch(/conexión/);
    expect(alCerrarSesion).not.toHaveBeenCalled();
  });

  it("un error del servidor trae su mensaje en español y no cierra la sesión", async () => {
    const { http, alCerrarSesion } = preparar(async () =>
      json(
        {
          error: {
            codigo: "sin_permiso",
            mensaje: "Tu cuenta no tiene acceso a esta sección.",
          },
        },
        403,
      ),
    );
    await expect(http.pedir("GET", "/api/x")).rejects.toMatchObject({
      codigo: "sin_permiso",
      estado: 403,
      reintentable: false,
    });
    expect(alCerrarSesion).not.toHaveBeenCalled();
  });

  it("un 500 sin cuerpo legible da un mensaje genérico y se puede reintentar", async () => {
    const { http } = preparar(
      async () => new Response("<html>", { status: 502 }),
    );
    await expect(http.pedir("GET", "/api/x")).rejects.toMatchObject({
      codigo: "interno",
      estado: 502,
      reintentable: true,
      message: "Algo salió mal de nuestro lado. Inténtalo otra vez.",
    });
  });
});
