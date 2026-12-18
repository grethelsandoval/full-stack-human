/**
 * Pagar una sesión en USDC desde la pantalla: Pollar y la API van simulados.
 * «Protegido» es la confirmación de hoy («Tu pago quedó retenido»).
 */
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { crearEntorno, type Entorno } from "../../../pruebas/entorno.ts";
import {
  crearModuloPublicado,
  crearPersona,
  crearProfesional,
} from "../../../pruebas/semillas.ts";
import type { Identidad } from "../../../servidor/comun/tipos.ts";
import type { Persona } from "../../../servidor/comun/tablas.ts";
import type { Monto } from "../../dominio/pagos";
import { findModule } from "../catalog";
import { ContextoDatos, type Datos } from "../datos/contexto";
import type { Horario } from "../datos/agenda";
import { VERSION_TERMINOS } from "../datos/cuenta";
import { useDatosServidor } from "../datos/servidor";
import { reiniciarHoraServidor, useHoraServidor } from "../datos/servidor-sesiones";
import PaginaPagar from "./pagar";

const AHORA = new Date("2026-12-17T12:00:00.000Z");
const LUNES_10 = "2026-12-21T14:00:00.000Z";
const PRECIO_USDC = 300;
const EMISOR = "GUSDC000000000000000000000000000000000000000000000000000";
const BILLETERA_BUILDER = "GBILLERATEST0000000000000000000001";
const BILLETERA_PROFESIONAL = "GPROFESIONALTEST000000000000000001";
const CONFIRMANDO = "Confirmando el pago…";
const EN_PROCESO = "Tu pago sigue en proceso. Te avisaremos cuando se confirme.";
const NO_COMPLETADO = "No se completó el pago. No se cobró nada.";
const PROTEGIDO = "Tu pago quedó retenido";
// Palabras enteras: «Confirmando» y «confirmar» son el texto de siempre.
const PROHIBIDAS = /\b(billetera|blockchain|stellar|cripto|token|firma)\b/i;

const METAS = findModule("regulacion-de-metas")!;
const BOB: Monto = { centavos: 10_000, moneda: "BOB" };
const ARS: Monto = { centavos: 1_500_000, moneda: "ARS" };
const USDC: Monto = { centavos: PRECIO_USDC, moneda: "USDC" };

interface Activo {
  code: string;
  issuer?: string;
  trustlineEstablished?: boolean;
}

const pollar = vi.hoisted(() => {
  let activos: Activo[] = [];
  const setTrustline = vi.fn(async () => ({ status: "success" as const }));
  const refreshAssets = vi.fn(async () => undefined);
  const signAndSubmitTx = vi.fn(
    async (
      xdr?: string,
    ): Promise<{ status: string; hash?: string; message?: string }> => {
      void xdr;
      return { status: "success", hash: "hash-prueba" };
    },
  );
  const cliente = {
    setTrustline,
    refreshAssets,
    signAndSubmitTx,
    getEnabledAssetsState: () =>
      ({
        step: "loaded" as const,
        data: {
          assets: activos,
          publicKey: BILLETERA_BUILDER,
          network: "testnet",
          exists: true,
        },
      }) as const,
  };
  return {
    cliente,
    setTrustline,
    refreshAssets,
    signAndSubmitTx,
    poner(lista: Activo[]) {
      activos = lista;
    },
    reiniciar() {
      activos = [];
      setTrustline.mockReset();
      setTrustline.mockResolvedValue({ status: "success" });
      refreshAssets.mockReset();
      signAndSubmitTx.mockReset();
      signAndSubmitTx.mockResolvedValue({ status: "success", hash: "hash-prueba" });
    },
  };
});

const auth = vi.hoisted(() => {
  let actual: { id: string; correo: string; nombre: string } | null = null;
  const oyen = new Set<
    (cuenta: { id: string; correo: string; nombre: string } | null) => void
  >();
  const avisar = () => {
    for (const fn of oyen) fn(actual);
  };
  return {
    fijar(cuenta: { id: string; correo: string; nombre: string } | null) {
      actual = cuenta;
      avisar();
    },
    observar(
      cb: (cuenta: { id: string; correo: string; nombre: string } | null) => void,
    ) {
      oyen.add(cb);
      cb(actual);
      return () => oyen.delete(cb);
    },
    token: async () => (actual ? `t-${actual.id}` : null),
    salir: vi.fn(async () => {
      actual = null;
      avisar();
    }),
    entrar: vi.fn(async () => undefined),
    cuenta: async () => actual,
  };
});

vi.mock("../../cliente/sesion.ts", () => ({
  configurada: () => true,
  clientePollar: () => pollar.cliente,
  entrar: () => auth.entrar(),
  salir: () => auth.salir(),
  token: () => auth.token(),
  cuenta: () => auth.cuenta(),
  observar: (
    cb: (cuenta: { id: string; correo: string; nombre: string } | null) => void,
  ) => auth.observar(cb),
}));

vi.mock("@pollar/react", () => ({
  usePollar: () => pollar.cliente,
}));

beforeEach(() => {
  pollar.reiniciar();
  auth.fijar(null);
  auth.salir.mockClear();
  localStorage.clear();
  window.history.replaceState(null, "", "/app");
  vi.stubEnv("VITE_SERVIDOR", "si");
  vi.stubEnv("VITE_STELLAR_RED", "testnet");
  vi.stubEnv("VITE_USDC_EMISOR", EMISOR);
  vi.useRealTimers();
  reiniciarHoraServidor();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

function sinEsasPalabras() {
  expect(screen.getByRole("main").textContent ?? "").not.toMatch(PROHIBIDAS);
}

function identidadDe(persona: Persona): Identidad {
  return { id: persona.id, correo: persona.correo ?? "", rol: "builder" };
}

function instalar(app: Entorno, orden: string[]) {
  const quienes = new Map<string, Identidad>();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const cruda = input instanceof Request ? input.url : String(input);
      const solicitud = new Request(
        new URL(cruda, window.location.origin),
        input instanceof Request && init === undefined ? input : init,
      );
      if (
        solicitud.method === "POST" &&
        new URL(solicitud.url).pathname === "/api/pagos"
      ) {
        orden.push("pedido");
      }
      const token =
        solicitud.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
      return app.como(quienes.get(token) ?? null).atender(solicitud);
    }),
  );
  return {
    entrar(quien: Identidad, nombre = "Builder Ejemplo") {
      quienes.set(`t-${quien.id}`, quien);
      auth.fijar({ id: quien.id, correo: quien.correo, nombre });
    },
  };
}

function Pantalla({ children }: { children: (now: Date) => ReactNode }) {
  const datos = useDatosServidor();
  const servidor = useHoraServidor();
  if (datos.cargando) return <p role="status">Cargando…</p>;
  if (datos.error) return <p role="alert">{datos.error}</p>;
  const now = servidor === null ? new Date() : new Date(servidor);
  return <ContextoDatos value={datos}>{children(now)}</ContextoDatos>;
}

async function preparar(conUsdc: boolean) {
  const app = await crearEntorno({ ahora: AHORA });
  onTestFinished(() => app.cerrar());
  const db = app.contexto.db;
  const profesional = await crearProfesional(db);
  const version = await crearModuloPublicado(db, profesional.id, {
    nombre: "Módulo de ejemplo",
    minutos: 50,
  });
  const persona = await crearPersona(db, {
    nombre: "Builder Ejemplo",
    terminos_version: VERSION_TERMINOS,
  });
  await db.consultar(
    "insert into casillas (profesional_id, inicia_en) values ($1, $2)",
    [profesional.id, LUNES_10],
  );
  await db.consultar(
    `insert into precios (moneda, monto, activa, actualizado_en) values
       ('BOB', 15000, true, $1)${conUsdc ? ", ('USDC', $2, true, $1)" : ""}`,
    conUsdc ? [AHORA, PRECIO_USDC] : [AHORA],
  );
  await db.consultar(
    `insert into ajustes (pago_profesional_bs, comision_usdc_pct, actualizado_en)
     values (10000, 2.5, $1)`,
    [AHORA],
  );
  await db.consultar(
    `insert into cuentas_pollar (pollar_id, persona_id, billetera, actualizada_en)
     values ($1, $2, $3, $4)`,
    [`pollar-${persona.id}`, persona.id, BILLETERA_BUILDER, AHORA],
  );
  await db.consultar(
    `insert into cuentas_pollar (pollar_id, persona_id, billetera, actualizada_en)
     values ($1, $2, $3, $4)`,
    [
      `pollar-${profesional.persona_id}`,
      profesional.persona_id,
      BILLETERA_PROFESIONAL,
      AHORA,
    ],
  );
  return { app, version, persona };
}

function abrirPantalla(moduloId: string) {
  return render(
    <Pantalla>
      {(now) => (
        <PaginaPagar
          route={{ name: "pagar", id: moduloId }}
          navigate={() => undefined}
          now={now}
        />
      )}
    </Pantalla>,
  );
}

async function elegirHorario() {
  const user = userEvent.setup();
  const dia = await screen.findByRole("gridcell", {
    name: /21 de diciembre de 2026/i,
  });
  await user.click(dia);
  await user.click(screen.getByRole("button", { name: "14:00" }));
  return user;
}

async function hastaLaMoneda(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: "Continuar al pago" }));
  await user.click(await screen.findByRole("button", { name: "Continuar" }));
}

function abrirLocal(precios: Monto[]) {
  const horario: Horario = {
    moduleId: METAS.id,
    sessionAt: new Date("2026-10-02T23:00:00.000Z"),
    timezone: "America/La_Paz",
  };
  const datos = {
    agenda: {
      horario,
      soltar: vi.fn(async () => undefined),
      elegir: vi.fn(),
      disponibles: vi.fn(),
      reprogramar: vi.fn(),
    },
    catalogo: {
      buscar: (buscado: string) => findModule(buscado),
      precios,
      modulos: [],
      proximos: [],
      pedidos: [],
      avisame: vi.fn(),
    },
    pagos: {
      precios,
      saldo: null,
      medios: [
        {
          id: "tarjeta",
          nombre: "Tarjeta de crédito o débito",
          detalle: "Visa, Mastercard y otras",
        },
      ],
      credito: null,
      venceEn: new Date(AHORA.getTime() + 15 * 60_000).toISOString(),
      estado: { step: "idle", error: null },
      recienPagada: null,
      limpiar: vi.fn(),
      pagar: vi.fn(async () => "nada" as const),
      completar: vi.fn(),
      usarHorario: vi.fn(),
      recargar: vi.fn(),
    },
    sesiones: { reservas: [], limpiar: vi.fn() },
  } as unknown as Datos;
  const user = userEvent.setup();
  render(
    <ContextoDatos.Provider value={datos}>
      <PaginaPagar
        route={{ name: "pagar", id: METAS.id }}
        navigate={() => undefined}
        now={AHORA}
      />
    </ContextoDatos.Provider>,
  );
  return user;
}

describe("pagar en USDC", () => {
  it("CP-G-01: USDC solo aparece para la sesión y solo si el precio lo trae", async () => {
    const user = abrirLocal([BOB, USDC]);
    await user.click(screen.getByRole("button", { name: "Continuar" }));
    expect(screen.getByRole("button", { name: "USDC" })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Cargar saldo de prueba" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Módulo completo/ }));
    expect(screen.queryByRole("button", { name: "USDC" })).not.toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Moneda" })).not.toHaveTextContent(
      "USDC",
    );
    await user.click(screen.getByRole("button", { name: /Solo esta sesión/ }));
    await user.click(screen.getByRole("button", { name: "USDC" }));
    expect(screen.getByRole("main")).toHaveTextContent("3,00 USDC");
    expect(
      screen.queryByRole("button", { name: /Módulo completo/ }),
    ).not.toBeInTheDocument();
    sinEsasPalabras();

    cleanup();
    const sinUsdc = abrirLocal([BOB, ARS]);
    await sinUsdc.click(screen.getByRole("button", { name: "Continuar" }));
    expect(screen.queryByRole("button", { name: "USDC" })).not.toBeInTheDocument();
    expect(screen.getByRole("main")).not.toHaveTextContent("USDC");
  });

  it("CP-G-01: elegir USDC y pagar firma una vez y luego queda protegido", async () => {
    const orden: string[] = [];
    let soltarFirma: (valor: { status: string; hash?: string }) => void = () => {};
    pollar.setTrustline.mockImplementation(async () => {
      orden.push("linea");
      return { status: "success" };
    });
    pollar.signAndSubmitTx.mockImplementation(
      () =>
        new Promise((resolver) => {
          orden.push("firma");
          soltarFirma = resolver;
        }),
    );
    const { app, version, persona } = await preparar(true);
    app.contexto.pasarela.programar("pendiente");
    const red = instalar(app, orden);
    red.entrar(identidadDe(persona));
    abrirPantalla(version.modulo_id);
    const user = await elegirHorario();
    await hastaLaMoneda(user);
    await user.click(screen.getByRole("button", { name: "USDC" }));
    sinEsasPalabras();
    await user.click(screen.getByRole("button", { name: "Pagar 3,00 USDC" }));

    expect(await screen.findByText(CONFIRMANDO)).toBeInTheDocument();
    expect(pollar.signAndSubmitTx).toHaveBeenCalledTimes(1);
    expect(pollar.setTrustline).toHaveBeenCalledTimes(1);
    expect(pollar.setTrustline).toHaveBeenCalledWith({
      code: "USDC",
      issuer: EMISOR,
    });
    expect(orden.slice(0, 3)).toEqual(["linea", "pedido", "firma"]);
    const pedido = vi.mocked(fetch).mock.calls.find((llamada) => {
      const url = String(llamada[0] instanceof Request ? llamada[0].url : llamada[0]);
      const metodo =
        llamada[0] instanceof Request ? llamada[0].method : llamada[1]?.method;
      return metodo === "POST" && new URL(url, "http://local").pathname === "/api/pagos";
    });
    expect(JSON.parse(String(pedido?.[1]?.body))).toMatchObject({
      moneda: "USDC",
      alcance: "sesion",
    });
    const xdr = String(pollar.signAndSubmitTx.mock.calls[0][0]);
    expect(xdr.startsWith("simulada:pago-")).toBe(true);
    app.contexto.pasarela.resolver(xdr.slice("simulada:".length), "hecha");
    await act(async () => {
      soltarFirma({ status: "success", hash: "hash-prueba" });
    });
    expect(await screen.findByText(PROTEGIDO)).toBeInTheDocument();
    expect(pollar.signAndSubmitTx).toHaveBeenCalledTimes(1);
    sinEsasPalabras();
  });

  it("CP-G-01: si la línea ya está, paga sin crearla otra vez", async () => {
    let soltarFirma: (valor: { status: string; hash?: string }) => void = () => {};
    pollar.poner([
      { code: "USDC", issuer: EMISOR, trustlineEstablished: true },
    ]);
    pollar.signAndSubmitTx.mockImplementation(
      () =>
        new Promise((resolver) => {
          soltarFirma = resolver;
        }),
    );
    const { app, version, persona } = await preparar(true);
    app.contexto.pasarela.programar("pendiente");
    const red = instalar(app, []);
    red.entrar(identidadDe(persona));
    abrirPantalla(version.modulo_id);
    const user = await elegirHorario();
    await hastaLaMoneda(user);
    await user.click(screen.getByRole("button", { name: "USDC" }));
    await user.click(screen.getByRole("button", { name: "Pagar 3,00 USDC" }));
    expect(await screen.findByText(CONFIRMANDO)).toBeInTheDocument();
    expect(pollar.setTrustline).not.toHaveBeenCalled();
    expect(pollar.refreshAssets).toHaveBeenCalled();
    const xdr = String(pollar.signAndSubmitTx.mock.calls[0][0]);
    app.contexto.pasarela.resolver(xdr.slice("simulada:".length), "hecha");
    await act(async () => {
      soltarFirma({ status: "success", hash: "hash-prueba" });
    });
    expect(await screen.findByText(PROTEGIDO)).toBeInTheDocument();
    expect(pollar.signAndSubmitTx).toHaveBeenCalledTimes(1);
  });

  it("CP-G-01: si se rechaza la firma, no se cobró nada", async () => {
    pollar.signAndSubmitTx.mockResolvedValue({
      status: "error",
      message: "rechazada",
    });
    const { app, version, persona } = await preparar(true);
    app.contexto.pasarela.programar("pendiente");
    const red = instalar(app, []);
    red.entrar(identidadDe(persona));
    abrirPantalla(version.modulo_id);
    const user = await elegirHorario();
    await hastaLaMoneda(user);
    await user.click(screen.getByRole("button", { name: "USDC" }));
    await user.click(screen.getByRole("button", { name: "Pagar 3,00 USDC" }));
    expect(await screen.findByText(NO_COMPLETADO)).toBeInTheDocument();
    expect(pollar.signAndSubmitTx).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(PROTEGIDO)).not.toBeInTheDocument();
    sinEsasPalabras();
    const consultas = vi.mocked(fetch).mock.calls.filter((llamada) => {
      const url = String(llamada[0] instanceof Request ? llamada[0].url : llamada[0]);
      return /\/api\/pagos\/[^/]+$/.test(new URL(url, "http://local").pathname);
    });
    expect(consultas).toHaveLength(0);
  });

  it("CP-G-01: a los 2 minutos sin confirmar avisa que sigue en proceso", async () => {
    let soltarFirma: (valor: { status: string; hash?: string }) => void = () => {};
    pollar.signAndSubmitTx.mockImplementation(
      () =>
        new Promise((resolver) => {
          soltarFirma = resolver;
        }),
    );
    const { app, version, persona } = await preparar(true);
    app.contexto.pasarela.programar("pendiente");
    const red = instalar(app, []);
    red.entrar(identidadDe(persona));
    abrirPantalla(version.modulo_id);
    const user = await elegirHorario();
    await hastaLaMoneda(user);
    await user.click(screen.getByRole("button", { name: "USDC" }));
    await user.click(screen.getByRole("button", { name: "Pagar 3,00 USDC" }));
    expect(await screen.findByText(CONFIRMANDO)).toBeInTheDocument();

    vi.useFakeTimers({
      toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"],
    });
    try {
      await act(async () => {
        soltarFirma({ status: "success", hash: "hash-prueba" });
      });
      for (let i = 0; i < 40; i += 1) {
        if (vi.getTimerCount() > 0 || screen.queryByText(EN_PROCESO)) break;
        await act(async () => {
          await new Promise((resolver) => setImmediate(resolver));
        });
      }
      await act(async () => {
        await vi.advanceTimersByTimeAsync(120_000);
      });
      for (let i = 0; i < 40 && !screen.queryByText(EN_PROCESO); i += 1) {
        await act(async () => {
          await new Promise((resolver) => setImmediate(resolver));
        });
      }
      expect(screen.getByText(EN_PROCESO)).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
    expect(screen.queryByText(PROTEGIDO)).not.toBeInTheDocument();
    expect(pollar.signAndSubmitTx).toHaveBeenCalledTimes(1);
    sinEsasPalabras();
  });

  it("CP-G-01: sin USDC en los precios, la moneda no aparece", async () => {
    const { app, version, persona } = await preparar(false);
    const red = instalar(app, []);
    red.entrar(identidadDe(persona));
    abrirPantalla(version.modulo_id);
    const user = await elegirHorario();
    await hastaLaMoneda(user);
    expect(screen.queryByRole("button", { name: "USDC" })).not.toBeInTheDocument();
    expect(screen.getByRole("main")).not.toHaveTextContent("USDC");
  });
});
