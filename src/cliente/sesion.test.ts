/**
 * CP-A-01 con Pollar simulado: la app pide Google y lee la sesión del SDK.
 * No abre una ventana real ni llama a la red.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

interface Perfil {
  mail: string;
  first_name: string;
  last_name: string;
}

interface EstadoAuth {
  step: "idle" | "authenticated" | "error";
  session?: {
    userId: string | null;
    user: { id?: string };
    token: { accessToken: string };
  };
  message?: string;
  errorCode?: string;
}

const CLAVE = "pub_testnet_ejemplo";

const sdk = vi.hoisted(() => {
  let estado: EstadoAuth = { step: "idle" };
  let perfil: Perfil | null = null;
  const oyen = new Set<(estado: EstadoAuth) => void>();
  const avisar = () => {
    for (const fn of oyen) fn(estado);
  };
  const cliente = {
    login: vi.fn(() => undefined),
    logout: vi.fn(async () => {
      estado = { step: "idle" };
      perfil = null;
      avisar();
    }),
    getAuthState: () => estado,
    getUserProfile: () => perfil,
    onAuthStateChange(cb: (estado: EstadoAuth) => void) {
      oyen.add(cb);
      cb(estado);
      return () => {
        oyen.delete(cb);
      };
    },
  };
  return {
    cliente,
    creados: [] as { apiKey: string; stellarNetwork?: string }[],
    autenticar(cuenta: {
      id: string;
      mail: string;
      first_name: string;
      last_name: string;
      token: string;
    }) {
      perfil = {
        mail: cuenta.mail,
        first_name: cuenta.first_name,
        last_name: cuenta.last_name,
      };
      estado = {
        step: "authenticated",
        session: {
          userId: cuenta.id,
          user: { id: cuenta.id },
          token: { accessToken: cuenta.token },
        },
      };
      avisar();
    },
    fallar(errorCode: string, message: string) {
      estado = { step: "error", errorCode, message };
      perfil = null;
      avisar();
    },
    reiniciar() {
      estado = { step: "idle" };
      perfil = null;
      oyen.clear();
      cliente.login.mockClear();
      cliente.logout.mockClear();
      this.creados.length = 0;
    },
  };
});

vi.mock("@pollar/core", () => ({
  PollarClient: class {
    constructor(config: { apiKey: string; stellarNetwork?: string }) {
      sdk.creados.push(config);
      return sdk.cliente;
    }
  },
}));

import {
  configurada,
  cuenta,
  entrar,
  observar,
  salir,
  token,
} from "./sesion.ts";

beforeEach(() => {
  sdk.reiniciar();
  vi.stubEnv("VITE_POLLAR_PUBLISHABLE_KEY", CLAVE);
});

describe("CP-A-01 · ingreso con Pollar", () => {
  it("entrar pide Google", async () => {
    sdk.cliente.login.mockImplementation(() => {
      sdk.autenticar({
        id: "pollar-1",
        mail: "ana@ejemplo.com",
        first_name: "Ana",
        last_name: "Rojas",
        token: "token-de-pollar",
      });
    });

    await entrar();

    expect(sdk.cliente.login).toHaveBeenCalledWith({ provider: "google" });
    expect(sdk.creados).toEqual([
      { apiKey: CLAVE, stellarNetwork: "testnet" },
    ]);
  });

  it("token devuelve el del SDK, o null sin sesión", async () => {
    expect(await token()).toBeNull();
    sdk.autenticar({
      id: "pollar-1",
      mail: "ana@ejemplo.com",
      first_name: "Ana",
      last_name: "Rojas",
      token: "token-de-pollar",
    });
    expect(await token()).toBe("token-de-pollar");
    await salir();
    expect(await token()).toBeNull();
  });

  it("cuenta da id, correo en minúsculas y nombre", async () => {
    expect(await cuenta()).toBeNull();
    sdk.autenticar({
      id: "pollar-1",
      mail: "Ana@Ejemplo.COM",
      first_name: "Ana",
      last_name: "Rojas",
      token: "token-de-pollar",
    });
    expect(await cuenta()).toEqual({
      id: "pollar-1",
      correo: "ana@ejemplo.com",
      nombre: "Ana Rojas",
    });
  });

  it("observar avisa al entrar y al salir", () => {
    const avisos: Awaited<ReturnType<typeof cuenta>>[] = [];
    const quitar = observar((actual) => {
      avisos.push(actual);
    });
    expect(avisos).toEqual([null]);

    sdk.autenticar({
      id: "pollar-1",
      mail: "Ana@Ejemplo.COM",
      first_name: "Ana",
      last_name: "Rojas",
      token: "token-de-pollar",
    });
    expect(avisos.at(-1)).toEqual({
      id: "pollar-1",
      correo: "ana@ejemplo.com",
      nombre: "Ana Rojas",
    });

    return salir().then(() => {
      expect(avisos.at(-1)).toBeNull();
      quitar();
    });
  });

  it("salir no falla sin sesión", async () => {
    vi.stubEnv("VITE_POLLAR_PUBLISHABLE_KEY", "");
    await expect(salir()).resolves.toBeUndefined();

    vi.stubEnv("VITE_POLLAR_PUBLISHABLE_KEY", CLAVE);
    await expect(salir()).resolves.toBeUndefined();
  });

  it("configurada depende de la clave pública de Pollar", () => {
    expect(configurada()).toBe(true);
    vi.stubEnv("VITE_POLLAR_PUBLISHABLE_KEY", "");
    expect(configurada()).toBe(false);
  });

  it("no importa @supabase/supabase-js", () => {
    const texto = readFileSync(resolve("src/cliente/sesion.ts"), "utf8");
    expect(texto).not.toContain("@supabase/supabase-js");
  });
});
