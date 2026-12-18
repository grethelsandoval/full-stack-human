/**
 * La app con servidor: la misma interfaz que el modo local, pero los datos
 * salen de `/api` y del sitio de pacientes. Cada prueba lleva su caso.
 */
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { VARIABLE_PRIVADA, VARIABLE_PUBLICA } from "../../../compartido/pase.ts";
import {
  crearEntorno as crearPacientes,
  type Entorno as EntornoPacientes,
} from "../../../pacientes/pruebas/entorno.ts";
import { VARIABLE_ORIGEN } from "../../../pacientes/servidor/check.rutas.ts";
import { crearEntorno, type Entorno } from "../../../pruebas/entorno.ts";
import {
  crearInscripcion,
  crearModuloPublicado,
  crearPersona,
  crearProfesional,
  crearSesion,
} from "../../../pruebas/semillas.ts";
import type { Identidad } from "../../../servidor/comun/tipos.ts";
import Admin from "../../admin/Admin";
import { moduleProgress, sessionEnd, type Booking } from "../bookings";
import { saveName } from "../profile";
import { buildResult, QUESTIONS, saveCheck } from "../humanStackCheck";
import DApp from "../DApp";
import PaginaDatos from "../paginas/datos";
import PaginaSesion from "../paginas/sesion";
import Profesional from "../../profesional/Profesional";
import { ContextoDatos } from "./contexto";
import { VERSION_TERMINOS } from "./cuenta";
import { useDatosLocales } from "./local";
import { registrarDatosLocales } from "./puente-local";
import { useDatosServidor } from "./servidor";

const ANA = "GANA0000000000000000000000000000000000000000000000000000";
const AHORA = new Date("2026-12-17T12:00:00Z");
const PACIENTES = "https://pacientes.ejemplo.com";
const SECRETO_LOCAL = "Nombre Secreto Local";

const clavesPase = vi.hoisted(() => {
  // The in-memory server copies process.env as it loads, before imports.
  // A sync key has to exist here; jose's generator is async.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { createRequire } = require("node:module") as typeof import("node:module");
  const { generateKeyPairSync } = createRequire(import.meta.url)(
    "node:crypto",
  ) as typeof import("node:crypto");
  const { privateKey, publicKey } = generateKeyPairSync("ec", {
    namedCurve: "P-256",
  });
  const privada = privateKey
    .export({ type: "pkcs8", format: "pem" })
    .toString();
  const publica = publicKey.export({ type: "spki", format: "pem" }).toString();
  process.env.FSH_PASE_CLAVE_PRIVADA = privada;
  process.env.FSH_PASE_CLAVE_PUBLICA = publica;
  process.env.FSH_APP_ORIGEN = "http://localhost:3000";
  return { privada, publica };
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
    entrar: vi.fn<(volverA?: string) => Promise<void>>(async () => undefined),
    fijar(cuenta: { id: string; correo: string; nombre: string } | null) {
      actual = cuenta;
      avisar();
    },
    cuenta: async () => actual,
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
  };
});

vi.mock("../../cliente/sesion.ts", () => ({
  configurada: () => Boolean(import.meta.env.VITE_SUPABASE_URL),
  clientePollar: () => null,
  entrar: (volverA?: string) => auth.entrar(volverA),
  salir: () => auth.salir(),
  token: () => auth.token(),
  cuenta: () => auth.cuenta(),
  observar: (
    cb: (cuenta: { id: string; correo: string; nombre: string } | null) => void,
  ) => auth.observar(cb),
}));

vi.mock("../useWallet", () => ({
  useWallet: () => ({
    address: ANA,
    email: "ana@ejemplo.com",
    profileName: "Ana Rojas",
    isAuthenticated: true,
    verified: true,
    balances: { exists: true, xlm: "0", usdc: "0", hasUsdcTrustline: true },
    loading: false,
    task: "idle",
    error: null,
    notice: null,
    lastTx: null,
    login: vi.fn(),
    logout: vi.fn(),
    refresh: vi.fn(async () => ({})),
    fundXlm: vi.fn(),
    enableUsdc: vi.fn(),
    claimUsdc: vi.fn(),
    signXdr: vi.fn(async (xdr: string) => xdr),
    signAndSubmit: vi.fn(async () => "hash"),
  }),
}));

vi.mock("../escrow", async (original) => ({
  ...(await original<typeof import("../escrow")>()),
  useEscrow: () => ({}),
}));

registrarDatosLocales(useDatosLocales);

beforeEach(() => {
  auth.fijar(null);
  auth.entrar.mockClear();
  auth.salir.mockClear();
  localStorage.clear();
  window.history.replaceState(null, "", "/app");
  vi.stubEnv("VITE_SUPABASE_URL", "https://supabase.ejemplo.com");
  vi.stubEnv("VITE_SUPABASE_ANON_KEY", "clave-publica-de-ejemplo");
  vi.stubEnv("VITE_URL_PACIENTES", PACIENTES);
  vi.stubEnv(VARIABLE_PRIVADA, clavesPase.privada);
  vi.stubEnv(VARIABLE_PUBLICA, clavesPase.publica);
  vi.stubEnv(VARIABLE_ORIGEN, window.location.origin);
  process.env[VARIABLE_PRIVADA] = clavesPase.privada;
  process.env[VARIABLE_PUBLICA] = clavesPase.publica;
  process.env[VARIABLE_ORIGEN] = window.location.origin;
});

function identidadDe(persona: { id: string; correo: string | null }): Identidad {
  return { id: persona.id, correo: persona.correo ?? "", rol: "builder" };
}

function instalar(app: Entorno, pacientes?: EntornoPacientes) {
  const quienes = new Map<string, Identidad>();
  const llamadas: { url: string; metodo: string; cuerpo: string }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const cruda = input instanceof Request ? input.url : String(input);
      const solicitud = new Request(new URL(cruda, window.location.origin), 
        input instanceof Request && init === undefined ? input : init,
      );
      llamadas.push({
        url: solicitud.url,
        metodo: solicitud.method,
        cuerpo: await solicitud.clone().text(),
      });
      const url = new URL(solicitud.url, window.location.origin);
      if (url.origin === PACIENTES) {
        const headers = new Headers(solicitud.headers);
        headers.set("origin", window.location.origin);
        return pacientes!.atender(new Request(solicitud, { headers }));
      }
      const token =
        solicitud.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ??
        "";
      return app.como(quienes.get(token) ?? null).atender(solicitud);
    }),
  );
  return {
    llamadas,
    entrar(quien: Identidad, nombre = "Nombre Google") {
      quienes.set(`t-${quien.id}`, quien);
      auth.fijar({ id: quien.id, correo: quien.correo, nombre });
    },
  };
}

function Vista({ children }: { children?: ReactNode }) {
  const datos = useDatosServidor();
  if (datos.cargando) return <p role="status">Cargando…</p>;
  return (
    <ContextoDatos value={datos}>
      <p data-testid="nombre">{datos.perfil.nombre}</p>
      <p data-testid="profesion">{datos.perfil.sobreTi.profesion}</p>
      <p data-testid="edad">{datos.perfil.sobreTi.edad ?? ""}</p>
      <p data-testid="certificados">
        {datos.certificados.emitidos.map((c) => c.id).join(" ")}
      </p>
      <div key={datos.check.cuenta}>{children}</div>
    </ContextoDatos>
  );
}

describe("cuenta, perfil, check, catálogo y avisos con servidor", () => {
  it("CP-J-07: un certificado ya reclamado se ve igual en otro dispositivo, sin reclamarlo otra vez", async () => {
    const app = await crearEntorno({ ahora: AHORA });
    const red = instalar(app);
    const profesional = await crearProfesional(app.contexto.db);
    const version = await crearModuloPublicado(app.contexto.db, profesional.id, {
      sesiones: 3,
      minutos: 30,
      nombre: "Módulo de tres",
    });
    const persona = await crearPersona(app.contexto.db, {
      nombre: "Builder Ejemplo",
      terminos_version: VERSION_TERMINOS,
    });
    const inscripcion = await crearInscripcion(
      app.contexto.db,
      persona.id,
      version.id,
    );
    for (const numero of [1, 2, 3]) {
      await crearSesion(app.contexto.db, inscripcion, profesional.id, {
        numero,
        estado: "confirmada",
        inicia_en: new Date(Date.UTC(2026, 10, numero, 14)),
      });
    }
    const quien = identidadDe(persona);
    const emitido = await app.como(quien).pedir("POST", "/api/certificados", {
      moduloId: version.modulo_id,
    });
    expect(emitido.estado).toBe(200);

    red.entrar(quien);
    render(<Vista />);
    expect(await screen.findByTestId("certificados")).toHaveTextContent(
      emitido.cuerpo.id as string,
    );
    expect(
      red.llamadas.filter(
        (llamada) =>
          llamada.metodo === "POST" && llamada.url.includes("/api/certificados"),
      ),
    ).toHaveLength(0);
    const [{ cuantos }] = await app.contexto.db.consultar<{ cuantos: number }>(
      "select count(*)::int as cuantos from certificados",
    );
    expect(cuantos).toBe(1);

    const moduloId = version.modulo_id as string;
    expect(moduleProgress([], moduloId).total).toBe(3);
    expect(
      sessionEnd({
        moduleId: moduloId,
        sessionAt: "2026-12-21T14:00:00.000Z",
      } as Booking).toISOString(),
    ).toBe("2026-12-21T14:30:00.000Z");
  });

  it("CP-A-06: otra cuenta en el mismo navegador no ve la sesión de la primera", async () => {
    const app = await crearEntorno({ ahora: AHORA });
    const red = instalar(app);
    const profesional = await crearProfesional(app.contexto.db);
    const version = await crearModuloPublicado(app.contexto.db, profesional.id);
    const ana = await crearPersona(app.contexto.db, {
      nombre: "Ana Ejemplo",
      correo: "ana@ejemplo.com",
      terminos_version: VERSION_TERMINOS,
    });
    const bruno = await crearPersona(app.contexto.db, {
      nombre: "Bruno Ejemplo",
      correo: "bruno@ejemplo.com",
      terminos_version: VERSION_TERMINOS,
    });
    const inscripcion = await crearInscripcion(app.contexto.db, ana.id, version.id);
    const sesion = await crearSesion(app.contexto.db, inscripcion, profesional.id);
    saveName("local", SECRETO_LOCAL);

    red.entrar(identidadDe(ana));
    const { rerender } = render(
      <Vista>
        <PaginaSesion
          route={{ name: "sesion", id: sesion.id }}
          navigate={() => undefined}
          now={AHORA}
        />
      </Vista>,
    );
    expect(await screen.findByText(/Profesional 1/)).toBeInTheDocument();
    expect(screen.getByTestId("nombre")).toHaveTextContent("Ana Ejemplo");
    expect(document.body).not.toHaveTextContent(SECRETO_LOCAL);
    expect(red.llamadas.every((llamada) => !llamada.cuerpo.includes(SECRETO_LOCAL))).toBe(
      true,
    );

    red.entrar(identidadDe(bruno));
    rerender(
      <Vista>
        <PaginaSesion
          route={{ name: "sesion", id: sesion.id }}
          navigate={() => undefined}
          now={AHORA}
        />
      </Vista>,
    );
    expect(
      await screen.findByText("Sesión no encontrada en este navegador."),
    ).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent("Ana Ejemplo");
    expect(document.body).not.toHaveTextContent("Profesional 1");
    expect(screen.getByTestId("nombre")).toHaveTextContent("Bruno Ejemplo");
  });

  it.each([
    ["administracion", "/admin", "Ir a administración"],
    ["profesional", "/profesional", "Ir a tu panel"],
  ] as const)(
    "CP-A-07: una cuenta de %s ve su panel y puede usar otra cuenta",
    async (rol, panel, enlace) => {
      vi.stubEnv("VITE_SERVIDOR", "si");
      const app = await crearEntorno({ ahora: AHORA });
      const red = instalar(app);
      const persona = await crearPersona(app.contexto.db, {
        correo: "equipo@ejemplo.com",
      });
      const base = { id: persona.id, correo: "equipo@ejemplo.com" };
      red.entrar(
        rol === "profesional"
          ? {
              ...base,
              rol,
              profesionalId: (await crearProfesional(app.contexto.db)).id,
            }
          : { ...base, rol },
      );
      render(<DApp escrowConfigured={false} />);

      expect(
        await screen.findByRole("heading", {
          name: "Esta cuenta no es de builder",
        }),
      ).toBeInTheDocument();
      expect(screen.getByText("equipo@ejemplo.com")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: enlace })).toHaveAttribute(
        "href",
        panel,
      );
      expect(
        red.llamadas.map((llamada) => new URL(llamada.url).pathname),
      ).toEqual(["/api/yo"]);

      await userEvent.click(
        screen.getByRole("button", { name: "Usar otra cuenta" }),
      );
      expect(auth.salir).toHaveBeenCalledOnce();
      expect(
        await screen.findByRole("button", { name: "Continuar con Google" }),
      ).toBeInTheDocument();
    },
  );

  it("CP-B-07: las respuestas y el resultado del check quedan en el sitio de pacientes, no en la base de la app", async () => {
    const app = await crearEntorno({ ahora: AHORA });
    const pacientes = await crearPacientes({ ahora: AHORA });
    const red = instalar(app, pacientes);
    const persona = await crearPersona(app.contexto.db, {
      nombre: "Builder Ejemplo",
      terminos_version: VERSION_TERMINOS,
    });
    const respuestas = [1, 2, 3, 4, 5, 1, 2, 3, 4, 5];
    const resultado = buildResult(
      persona.id,
      QUESTIONS.map((pregunta, i) => ({
        question_id: pregunta.id,
        dimension: pregunta.dimension,
        response_value: respuestas[i],
        timestamp: AHORA.toISOString(),
      })),
    );

    function Check() {
      const datos = useDatosServidor();
      if (datos.cargando) return <p role="status">Cargando…</p>;
      return (
        <button type="button" onClick={() => void datos.check.guardar(resultado)}>
          {datos.check.resultado
            ? `Listo ${datos.check.resultado.scores.runtime}`
            : "Terminar"}
        </button>
      );
    }

    red.entrar(identidadDe(persona));
    render(<Check />);
    await userEvent.click(await screen.findByRole("button", { name: "Terminar" }));
    expect(await screen.findByRole("button", { name: /Listo/ })).toHaveTextContent(
      "Listo 3",
    );

    const [guardado] = await pacientes.contexto.db.consultar<{
      respuestas: number[];
      resultado: { runtime: number };
    }>("select respuestas, resultado from checks");
    expect(guardado.respuestas).toEqual(respuestas);
    expect(guardado.resultado.runtime).toBe(3);

    const tablas = await app.contexto.db.consultar<{ tabla: string }>(
      `select table_name as tabla from information_schema.tables
       where table_schema = 'public' and table_name = 'checks'`,
    );
    expect(tablas).toEqual([]);
    const columnas = await app.contexto.db.consultar<{
      tabla: string;
      columna: string;
    }>(
      `select table_name as tabla, column_name as columna
       from information_schema.columns
       where table_schema = 'public'
         and data_type in ('text', 'jsonb', 'json')`,
    );
    for (const { tabla, columna } of columnas) {
      const filas = await app.contexto.db.consultar<Record<string, unknown>>(
        `select "${columna}" as valor from "${tabla}"`,
      );
      for (const fila of filas) {
        expect(JSON.stringify(fila.valor)).not.toContain("1,2,3,4,5");
      }
    }
  });

  it("CP-K-05: la profesión y la edad se guardan, se ven en otro navegador y no se mezclan", async () => {
    const app = await crearEntorno({ ahora: AHORA });
    const red = instalar(app);
    const ana = await crearPersona(app.contexto.db, {
      nombre: "Ana Ejemplo",
      correo: "ana@ejemplo.com",
      profesion: null,
      edad: null,
      terminos_version: VERSION_TERMINOS,
    });
    const bruno = await crearPersona(app.contexto.db, {
      nombre: "Bruno Ejemplo",
      correo: "bruno@ejemplo.com",
      profesion: "Docente",
      edad: 41,
      terminos_version: VERSION_TERMINOS,
    });

    function Perfil() {
      const datos = useDatosServidor();
      if (datos.cargando || !datos.cuenta.autenticada) {
        return <p role="status">Cargando…</p>;
      }
      return (
        <ContextoDatos value={datos}>
          <div key={datos.check.cuenta}>
            <PaginaDatos
              route={{ name: "datos" }}
              navigate={() => undefined}
              now={AHORA}
            />
          </div>
        </ContextoDatos>
      );
    }

    red.entrar(identidadDe(ana));
    const { unmount } = render(<Perfil />);
    const profesion = await screen.findByRole("textbox", { name: "Profesión" });
    await userEvent.type(profesion, "Arquitecta");
    await userEvent.type(screen.getByRole("textbox", { name: "Edad" }), "40");
    await userEvent.click(
      screen.getByRole("button", { name: "Guardar profesión y edad" }),
    );
    expect(await screen.findByText("Guardado.")).toBeInTheDocument();
    const [fila] = await app.contexto.db.consultar<{
      profesion: string;
      edad: number;
    }>("select profesion, edad from personas where id = $1", [ana.id]);
    expect(fila).toEqual({ profesion: "Arquitecta", edad: 40 });
    unmount();

    render(<Vista />);
    expect(await screen.findByTestId("profesion")).toHaveTextContent("Arquitecta");
    expect(screen.getByTestId("edad")).toHaveTextContent("40");

    red.entrar(identidadDe(bruno));
    await waitFor(() =>
      expect(screen.getByTestId("profesion")).toHaveTextContent("Docente"),
    );
    expect(screen.getByTestId("edad")).toHaveTextContent("41");
    expect(screen.getByTestId("nombre")).toHaveTextContent("Bruno Ejemplo");
    expect(screen.queryByText("Arquitecta")).not.toBeInTheDocument();
  });

  it("si Supabase repite la misma cuenta, no se borra ni se vuelve a pedir lo cargado", async () => {
    const app = await crearEntorno({ ahora: AHORA });
    const red = instalar(app);
    const persona = await crearPersona(app.contexto.db, {
      nombre: "Builder Ejemplo",
      terminos_version: VERSION_TERMINOS,
    });
    const quien = identidadDe(persona);
    red.entrar(quien);
    render(<Vista />);
    expect(await screen.findByTestId("nombre")).toHaveTextContent(
      "Builder Ejemplo",
    );
    const pedidasYo = () =>
      red.llamadas.filter((llamada) => llamada.url.endsWith("/api/yo")).length;
    const antes = pedidasYo();

    red.entrar(quien);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.getByTestId("nombre")).toHaveTextContent("Builder Ejemplo");
    await new Promise((listo) => setTimeout(listo, 50));
    expect(pedidasYo()).toBe(antes);
  });

  it("sin la variable, la app funciona como antes y no pide nada a /api", async () => {
    vi.stubEnv("VITE_SERVIDOR", "");
    vi.stubEnv("VITE_SUPABASE_URL", "");
    const fetch = vi.fn<
      (input?: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(async () => new Response("no", { status: 500 }));
    vi.stubGlobal("fetch", fetch);
    saveName(ANA, "Ana Rojas");
    saveCheck(
      buildResult(
        ANA,
        QUESTIONS.map((pregunta) => ({
          question_id: pregunta.id,
          dimension: pregunta.dimension,
          response_value: 3,
          timestamp: AHORA.toISOString(),
        })),
      ),
    );
    window.location.hash = "#/";
    render(<DApp escrowConfigured={false} />);
    expect(
      await screen.findByRole("heading", { name: "Hola, Ana" }),
    ).toBeInTheDocument();
    const nav = screen.getByRole("navigation", { name: "Menú de la app" });
    const main = screen.getByRole("main");
    expect(
      nav.compareDocumentPosition(main) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    await waitFor(() => expect(fetch).not.toHaveBeenCalled());
    expect(
      fetch.mock.calls.some((llamada) => String(llamada[0]).includes("/api")),
    ).toBe(false);
  });

  it("con la variable, los paneles entran con la misma sesión", async () => {
    vi.stubEnv("VITE_SERVIDOR", "si");
    const app = await crearEntorno({ ahora: AHORA });
    instalar(app);
    const persona = await crearPersona(app.contexto.db, {
      correo: "builder@ejemplo.com",
      terminos_version: VERSION_TERMINOS,
    });
    window.history.replaceState(null, "", "/profesional");
    const { unmount } = render(<Profesional />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Continuar con Google" }),
    );
    expect(auth.entrar).toHaveBeenCalledOnce();
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();

    auth.entrar.mockClear();
    const red = instalar(app);
    red.entrar(identidadDe(persona));
    expect(
      await screen.findByRole("heading", {
        name: "Esta cuenta no está registrada como profesional",
      }),
    ).toBeInTheDocument();
    unmount();

    window.history.replaceState(null, "", "/admin");
    render(<Admin />);
    expect(
      await screen.findByRole("heading", { name: "Esta cuenta no tiene acceso" }),
    ).toBeInTheDocument();
  });
});
