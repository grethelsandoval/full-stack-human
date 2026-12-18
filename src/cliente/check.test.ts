import { exportPKCS8, exportSPKI, generateKeyPair } from "jose";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { VARIABLE_PRIVADA, VARIABLE_PUBLICA } from "../../compartido/pase.ts";
import { crearEntorno as crearEntornoPacientes } from "../../pacientes/pruebas/entorno.ts";
import { VARIABLE_ORIGEN } from "../../pacientes/servidor/check.rutas.ts";
import { crearEntorno as crearEntornoApp } from "../../pruebas/entorno.ts";
import { crearPersona } from "../../pruebas/semillas.ts";
import { crearClienteCheck, type OpcionesClienteCheck } from "./check.ts";

const PACIENTES = "https://pacientes.ejemplo.com";
const RESPUESTAS = [5, 1, 4, 2, 3, 3, 2, 4, 1, 5];
const GUARDADO = {
  version: "hsc-v1",
  respuestas: RESPUESTAS,
  resultado: { runtime: 6, api: 6, merge: 6, firewall: 6, fork: 6 },
  completado_en: "2026-12-17T12:00:00.000Z",
};

const json = (cuerpo: unknown, status = 200) =>
  new Response(JSON.stringify(cuerpo), {
    status,
    headers: { "content-type": "application/json" },
  });

/** Un `fetch` que nunca responde, salvo que lo cancelen. */
const sinRespuesta: typeof fetch = (_url, opciones) =>
  new Promise((_listo, falla) => {
    opciones?.signal?.addEventListener("abort", () =>
      falla(new DOMException("Cancelado", "AbortError")),
    );
  });

function preparar(
  responder: typeof fetch,
  cambios: Partial<OpcionesClienteCheck> = {},
) {
  const fetch = vi.fn<typeof globalThis.fetch>(responder);
  const pedirPase = vi.fn(async () => ({ pase: "pase-de-ejemplo" }));
  const cliente = crearClienteCheck({
    urlPacientes: PACIENTES,
    cuenta: "cuenta-1",
    pedirPase,
    fetch,
    ...cambios,
  });
  return { cliente, fetch, pedirPase };
}

afterEach(() => {
  vi.useRealTimers();
  window.localStorage.clear();
});

describe("cliente del check", () => {
  it("envía las respuestas al sitio de pacientes con el pase de la app", async () => {
    const { cliente, fetch, pedirPase } = preparar(async () => json(GUARDADO));
    expect(await cliente.enviar(RESPUESTAS)).toEqual({
      estado: "guardado",
      check: GUARDADO,
    });
    expect(pedirPase).toHaveBeenCalledOnce();
    const [url, opciones] = fetch.mock.calls[0];
    expect(url).toBe(`${PACIENTES}/api/check`);
    expect(opciones).toMatchObject({
      method: "PUT",
      headers: {
        authorization: "Bearer pase-de-ejemplo",
        "content-type": "application/json",
      },
      body: JSON.stringify({ version: "hsc-v1", respuestas: RESPUESTAS }),
    });
    expect(cliente.pendiente()).toBeNull();
  });

  it("CP-Q-15 · El sitio de pacientes no responde", async () => {
    vi.useFakeTimers();
    const { cliente, pedirPase } = preparar(sinRespuesta);

    const envio = cliente.enviar(RESPUESTAS);
    await vi.advanceTimersByTimeAsync(4_999);
    let terminado = false;
    void envio.then(() => (terminado = true));
    await vi.advanceTimersByTimeAsync(0);
    expect(terminado).toBe(false);
    await vi.advanceTimersByTimeAsync(1);

    // La app sigue: no queda esperando ni falla, solo avisa.
    expect(await envio).toEqual({
      estado: "no_disponible",
      mensaje: "El check no está disponible por ahora.",
    });
    expect(pedirPase).toHaveBeenCalledOnce();
    // El borrador queda para enviarlo después.
    expect(cliente.pendiente()).toEqual({
      version: "hsc-v1",
      respuestas: RESPUESTAS,
    });

    const leido = cliente.leer();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(await leido).toEqual({
      estado: "no_disponible",
      mensaje: "El check no está disponible por ahora.",
    });
  });

  it("si el sitio vuelve, envía el borrador pendiente", async () => {
    const { cliente: caido } = preparar(async () => {
      throw new TypeError("Failed to fetch");
    });
    expect((await caido.enviar(RESPUESTAS)).estado).toBe("no_disponible");

    const { cliente, fetch } = preparar(async () => json(GUARDADO));
    expect(await cliente.enviarPendiente()).toEqual({
      estado: "guardado",
      check: GUARDADO,
    });
    expect(fetch).toHaveBeenCalledOnce();
    expect(cliente.pendiente()).toBeNull();
    expect(await cliente.enviarPendiente()).toBeNull();
  });

  it("el borrador es de una sola cuenta", async () => {
    const { cliente } = preparar(async () => json({}, 503));
    await cliente.enviar(RESPUESTAS);
    const { cliente: otra } = preparar(async () => json(GUARDADO), {
      cuenta: "cuenta-2",
    });
    expect(otra.pendiente()).toBeNull();
  });

  it("si la app no da el pase, el check no está disponible y se guarda el borrador", async () => {
    const { cliente, fetch } = preparar(async () => json(GUARDADO), {
      pedirPase: async () => {
        throw new Error("sin conexión");
      },
    });
    expect((await cliente.enviar(RESPUESTAS)).estado).toBe("no_disponible");
    expect(fetch).not.toHaveBeenCalled();
    expect(cliente.pendiente()?.respuestas).toEqual(RESPUESTAS);
  });

  it("con el pase vencido pide otro una vez y vuelve a enviar", async () => {
    let vez = 0;
    const { cliente, fetch, pedirPase } = preparar(async () =>
      ++vez === 1
        ? json({ error: { codigo: "pase_vencido", mensaje: "Venció." } }, 401)
        : json(GUARDADO),
    );
    expect((await cliente.enviar(RESPUESTAS)).estado).toBe("guardado");
    expect(pedirPase).toHaveBeenCalledTimes(2);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("si el sitio rechaza las respuestas, lo dice y no guarda el borrador", async () => {
    const { cliente } = preparar(async () =>
      json(
        { error: { codigo: "no_valido", mensaje: "Revisa tus respuestas." } },
        422,
      ),
    );
    expect(await cliente.enviar(RESPUESTAS)).toEqual({
      estado: "rechazado",
      mensaje: "Revisa tus respuestas.",
    });
    expect(cliente.pendiente()).toBeNull();
  });

  it("lee el check guardado; las respuestas nunca van en la dirección", async () => {
    const { cliente, fetch } = preparar(async () => json({ check: GUARDADO }));
    expect(await cliente.leer()).toEqual({ estado: "ok", check: GUARDADO });
    await cliente.enviar(RESPUESTAS);
    for (const [url] of fetch.mock.calls) {
      expect(String(url)).toBe(`${PACIENTES}/api/check`);
    }
  });
});

describe("con los dos servidores", () => {
  beforeAll(async () => {
    const par = await generateKeyPair("ES256", { extractable: true });
    vi.stubEnv(VARIABLE_PRIVADA, await exportPKCS8(par.privateKey));
    vi.stubEnv(VARIABLE_PUBLICA, await exportSPKI(par.publicKey));
    vi.stubEnv(VARIABLE_ORIGEN, window.location.origin);
  });
  afterAll(() => {
    vi.unstubAllEnvs();
  });

  it("guarda y lee el check pasando por la app solo para el pase", async () => {
    const app = await crearEntornoApp();
    const persona = await crearPersona(app.contexto.db);
    const comoBuilder = app.como({
      id: persona.id,
      correo: persona.correo!,
      rol: "builder",
    });
    const pacientes = await crearEntornoPacientes();
    const alSitio = vi.fn((url: RequestInfo | URL, opciones?: RequestInit) => {
      const solicitud = new Request(url, opciones);
      // El navegador agrega el origen de la app.
      const cabeceras = new Headers(solicitud.headers);
      cabeceras.set("origin", window.location.origin);
      return pacientes.atender(new Request(solicitud, { headers: cabeceras }));
    });

    const cliente = crearClienteCheck({
      urlPacientes: PACIENTES,
      cuenta: persona.id,
      pedirPase: async () =>
        (await comoBuilder.pedir("POST", "/api/pase-check")).cuerpo,
      fetch: alSitio,
    });
    expect((await cliente.enviar(RESPUESTAS)).estado).toBe("guardado");
    expect(await cliente.leer()).toEqual({ estado: "ok", check: GUARDADO });
  });
});
