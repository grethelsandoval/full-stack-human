/**
 * Al entrar, una profesional activa queda lista para recibir USDC
 * sin ver ningún paso. Pollar está simulado: no hay red ni ventana.
 */
import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { crearEntorno, type Entorno } from "../../pruebas/entorno.ts";
import { crearProfesional } from "../../pruebas/semillas.ts";
import type { Identidad } from "../../servidor/comun/tipos.ts";
import type { Profesional as DatosProfesional } from "../../servidor/comun/tablas.ts";
import { crearPedir } from "../panel/usarDatos";
import Profesional from "./Profesional";

const EMISOR = "GUSDC000000000000000000000000000000000000000000000000000";
const OTRO_EMISOR = "GOTRO000000000000000000000000000000000000000000000000000";
const CLAVE_POLLAR = "pub_testnet_ejemplo";

interface Activo {
  code: string;
  issuer?: string;
  trustlineEstablished?: boolean;
}

const pollar = vi.hoisted(() => {
  let activos: Activo[] = [];
  const setTrustline = vi.fn(async () => ({ status: "success" }) as {
    status: string;
    details?: string;
  });
  const refreshAssets = vi.fn(async () => undefined);
  const cliente = {
    setTrustline,
    refreshAssets,
    getEnabledAssetsState: () => ({
      step: "loaded" as const,
      data: { assets: activos },
    }),
  };
  return {
    cliente,
    setTrustline,
    refreshAssets,
    poner(lista: Activo[]) {
      activos = lista;
    },
    reiniciar() {
      activos = [];
      setTrustline.mockReset();
      setTrustline.mockResolvedValue({ status: "success" });
      refreshAssets.mockClear();
    },
  };
});

vi.mock("@pollar/core", () => ({
  PollarClient: class {
    constructor() {
      return pollar.cliente;
    }
  },
}));

vi.mock("@pollar/react", () => ({
  PollarProvider: ({ children }: { children: ReactNode }) => children,
}));

let entorno: Entorno;

beforeEach(async () => {
  pollar.reiniciar();
  sessionStorage.clear();
  vi.stubEnv("VITE_POLLAR_PUBLISHABLE_KEY", CLAVE_POLLAR);
  vi.stubEnv("VITE_USDC_EMISOR", EMISOR);
  entorno = await crearEntorno();
  window.history.replaceState(null, "", "/profesional");
});

afterEach(async () => {
  window.history.replaceState(null, "", "/");
  await entorno.cerrar();
});

function identidadDe(quien: DatosProfesional): Identidad {
  return {
    id: quien.persona_id ?? "",
    correo: quien.correo,
    rol: "profesional",
    profesionalId: quien.id,
  };
}

function entrar(quien: DatosProfesional) {
  const vista = entorno.como(identidadDe(quien));
  return render(
    <Profesional
      configurado
      cuenta={{
        sesion: { correo: quien.correo, rol: "profesional" },
        pedir: crearPedir(vista.atender, "https://app.ejemplo.com"),
        ingresar: () => {},
        salir: () => {},
      }}
    />,
  );
}

const activo = (issuer: string, trustlineEstablished: boolean): Activo => ({
  code: "USDC",
  issuer,
  trustlineEstablished,
});

describe("profesional lista para cobrar en USDC", () => {
  it("una profesional activa sin línea la crea una vez", async () => {
    pollar.poner([activo(OTRO_EMISOR, true), activo(EMISOR, false)]);
    const quien = await crearProfesional(entorno.contexto.db);
    const primera = entrar(quien);

    await waitFor(() => expect(pollar.setTrustline).toHaveBeenCalledTimes(1));
    expect(pollar.setTrustline).toHaveBeenCalledWith({
      code: "USDC",
      issuer: EMISOR,
    });
    expect(await screen.findByRole("heading", { name: "Tu semana" })).toBeInTheDocument();
    expect(screen.queryByText(/USDC/)).not.toBeInTheDocument();
    await new Promise((listo) => setTimeout(listo, 0));

    primera.unmount();
    entrar(quien);
    expect(await screen.findByRole("heading", { name: "Tu semana" })).toBeInTheDocument();
    await new Promise((listo) => setTimeout(listo, 50));
    expect(pollar.setTrustline).toHaveBeenCalledTimes(1);
    expect(pollar.refreshAssets).toHaveBeenCalledTimes(1);
  });

  it("una profesional activa que ya tiene la línea no hace nada", async () => {
    pollar.poner([activo(EMISOR, true)]);
    const quien = await crearProfesional(entorno.contexto.db);
    entrar(quien);

    expect(await screen.findByRole("heading", { name: "Tu semana" })).toBeInTheDocument();
    await waitFor(() => expect(pollar.refreshAssets).toHaveBeenCalledTimes(1));
    await new Promise((listo) => setTimeout(listo, 0));
    expect(pollar.setTrustline).not.toHaveBeenCalled();
    expect(screen.queryByText(/USDC/)).not.toBeInTheDocument();
  });

  it.each(["invitada", "baja"] as const)(
    "una profesional %s no hace nada",
    async (estado) => {
      pollar.poner([activo(EMISOR, false)]);
      const quien = await crearProfesional(entorno.contexto.db, { estado });
      entrar(quien);

      expect(
        await screen.findByRole("heading", { name: "Tu semana" }),
      ).toBeInTheDocument();
      await new Promise((listo) => setTimeout(listo, 50));
      expect(pollar.setTrustline).not.toHaveBeenCalled();
      expect(pollar.refreshAssets).not.toHaveBeenCalled();
    },
  );

  it("si crear la línea falla, no muestra nada y lo reintenta al volver a entrar", async () => {
    pollar.poner([activo(EMISOR, false)]);
    pollar.setTrustline.mockResolvedValue({
      status: "error",
      details: "No se pudo activar",
    });
    const quien = await crearProfesional(entorno.contexto.db);
    const primera = entrar(quien);

    await waitFor(() => expect(pollar.setTrustline).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole("heading", { name: "Tu semana" })).toBeInTheDocument();
    expect(screen.queryByText(/No se pudo activar/)).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByText(/USDC/)).not.toBeInTheDocument();
    await new Promise((listo) => setTimeout(listo, 0));

    primera.unmount();
    entrar(quien);
    await waitFor(() => expect(pollar.setTrustline).toHaveBeenCalledTimes(2));
    expect(screen.queryByText(/No se pudo activar/)).not.toBeInTheDocument();
  });
});
