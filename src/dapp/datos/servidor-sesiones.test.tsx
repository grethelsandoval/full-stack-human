/**
 * Agenda, pagos, sesiones y reportes contra el servidor en memoria.
 * Las pantallas son las de siempre: solo cambia de dónde salen los datos.
 */
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { crearEntorno, type Entorno } from "../../../pruebas/entorno.ts";
import {
  crearInscripcion,
  crearModuloPublicado,
  crearPago,
  crearPersona,
  crearProfesional,
  crearSesion,
} from "../../../pruebas/semillas.ts";
import type { Identidad } from "../../../servidor/comun/tipos.ts";
import type { Persona } from "../../../servidor/comun/tablas.ts";
import { ContextoDatos } from "./contexto";
import { VERSION_TERMINOS } from "./cuenta";
import { useDatosServidor } from "./servidor";
import { reiniciarHoraServidor, useHoraServidor } from "./servidor-sesiones";
import PaginaAgendar from "../paginas/agendar";
import PaginaCalendario from "../paginas/calendario";
import PaginaPagar from "../paginas/pagar";
import PaginaProblema from "../paginas/problema";
import PaginaSesion from "../paginas/sesion";

const AHORA = new Date("2026-12-17T12:00:00.000Z");
const LUNES_10 = "2026-12-21T14:00:00.000Z";
const LUNES_11 = "2026-12-21T15:00:00.000Z";
const LUNES_12 = "2026-12-21T16:00:00.000Z";
const LUNES_13 = "2026-12-21T17:00:00.000Z";
const MARTES_10 = "2026-12-22T14:00:00.000Z";
const PRECIO_BOB = 15_000;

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
  configurada: () => Boolean(import.meta.env.VITE_SUPABASE_URL),
  clientePollar: () => null,
  entrar: () => auth.entrar(),
  salir: () => auth.salir(),
  token: () => auth.token(),
  cuenta: () => auth.cuenta(),
  observar: (
    cb: (cuenta: { id: string; correo: string; nombre: string } | null) => void,
  ) => auth.observar(cb),
}));

beforeEach(() => {
  auth.fijar(null);
  auth.salir.mockClear();
  localStorage.clear();
  window.history.replaceState(null, "", "/app");
  vi.stubEnv("VITE_SUPABASE_URL", "https://supabase.ejemplo.com");
  vi.stubEnv("VITE_SUPABASE_ANON_KEY", "clave-publica-de-ejemplo");
  vi.useRealTimers();
  reiniciarHoraServidor();
});

function identidadDe(persona: Persona, rol: Identidad["rol"] = "builder"): Identidad {
  return { id: persona.id, correo: persona.correo ?? "", rol };
}

function instalar(app: Entorno) {
  const quienes = new Map<string, Identidad>();
  const control: {
    antesDeReserva: (() => Promise<void>) | null;
    cortarSiguientePago: boolean;
  } = { antesDeReserva: null, cortarSiguientePago: false };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const cruda = input instanceof Request ? input.url : String(input);
      const solicitud = new Request(
        new URL(cruda, window.location.origin),
        input instanceof Request && init === undefined ? input : init,
      );
      const esReserva =
        solicitud.method === "POST" &&
        new URL(solicitud.url).pathname === "/api/reservas";
      const esPago =
        solicitud.method === "POST" &&
        new URL(solicitud.url).pathname === "/api/pagos";
      if (esReserva && control.antesDeReserva) await control.antesDeReserva();
      const token =
        solicitud.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ??
        "";
      const respuesta = await app
        .como(quienes.get(token) ?? null)
        .atender(solicitud);
      if (esPago && control.cortarSiguientePago) {
        control.cortarSiguientePago = false;
        throw new TypeError("Failed to fetch");
      }
      return respuesta;
    }),
  );
  return {
    control,
    entrar(quien: Identidad, nombre = "Builder Ejemplo") {
      quienes.set(`t-${quien.id}`, quien);
      auth.fijar({ id: quien.id, correo: quien.correo, nombre });
    },
  };
}

/** Una sola fuente de datos. Sin hora del servidor, manda el reloj del navegador. */
function Pantalla({ children }: { children: (now: Date) => ReactNode }) {
  const datos = useDatosServidor();
  const servidor = useHoraServidor();
  if (datos.cargando) return <p role="status">Cargando…</p>;
  if (datos.error) return <p role="alert">{datos.error}</p>;
  const now = servidor === null ? new Date() : new Date(servidor);
  return <ContextoDatos value={datos}>{children(now)}</ContextoDatos>;
}

async function baseDe(ahora = AHORA) {
  const app = await crearEntorno({ ahora });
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
  return { app, db, profesional, version, persona };
}

async function abrirCasillas(db: Entorno["contexto"]["db"], profesionalId: string, horas: string[]) {
  for (const hora of horas) {
    await db.consultar(
      "insert into casillas (profesional_id, inicia_en) values ($1, $2)",
      [profesionalId, hora],
    );
  }
}

async function precios(db: Entorno["contexto"]["db"]) {
  await db.consultar(
    `insert into precios (moneda, monto, activa, actualizado_en) values
       ('BOB', $1, true, $2)`,
    [PRECIO_BOB, AHORA],
  );
  await db.consultar(
    `insert into ajustes (pago_profesional_bs, actualizado_en) values ($1, $2)`,
    [10_000, AHORA],
  );
}

async function elegirHorario(nombreBoton: string) {
  const user = userEvent.setup();
  const dia = await screen.findByRole("gridcell", { name: /21 de diciembre de 2026/i });
  await user.click(dia);
  await user.click(screen.getByRole("button", { name: nombreBoton }));
  return user;
}

describe("agenda, pagos, sesiones y reportes con servidor", () => {
  it("CP-F-01: dos builders reservan a la vez el mismo horario y solo uno lo consigue", async () => {
    const { app, db, profesional, version, persona } = await baseDe();
    const red = instalar(app);
    await abrirCasillas(db, profesional.id, [
      LUNES_10,
      LUNES_11,
      LUNES_12,
      LUNES_13,
    ]);
    const otra = await crearPersona(db, {
      nombre: "Otra Ejemplo",
      correo: "otra@ejemplo.com",
      terminos_version: VERSION_TERMINOS,
    });
    const otro = app.como(identidadDe(otra));
    red.entrar(identidadDe(persona));

    let seguir: () => void = () => undefined;
    const espera = new Promise<void>((resolver) => {
      seguir = resolver;
    });
    let llego: () => void = () => undefined;
    const entro = new Promise<void>((resolver) => {
      llego = resolver;
    });
    let avisado = false;
    red.control.antesDeReserva = async () => {
      if (avisado) return;
      avisado = true;
      llego();
      await espera;
    };

    render(
      <Pantalla>
        {(now) => (
        <PaginaAgendar
          route={{ name: "agendar", id: version.modulo_id }}
          navigate={() => undefined}
          now={now}
        />
        )}
      </Pantalla>,
    );
    const user = await elegirHorario("16:00");
    const click = user.click(
      screen.getByRole("button", { name: "Continuar al pago" }),
    );
    await entro;
    const api = otro.pedir("POST", "/api/reservas", {
      moduloId: version.modulo_id,
      iniciaEn: LUNES_12,
    });
    seguir();
    const [respuesta] = await Promise.all([api, click]);

    const [{ n }] = await db.consultar<{ n: number }>(
      "select count(*)::int as n from sesiones where inicia_en = $1",
      [LUNES_12],
    );
    expect(n).toBe(1);
    if (respuesta.estado === 409) {
      expect(respuesta.cuerpo.error.codigo).toBe("horario_ocupado");
      expect(respuesta.cuerpo.error.cercanos).toHaveLength(3);
    } else {
      expect(respuesta.estado).toBe(201);
      expect(
        await screen.findByText(/Otra persona acaba de reservar/),
      ).toBeInTheDocument();
      expect(screen.getByText(/horarios cercanos/)).toBeInTheDocument();
    }
  });

  it("CP-F-07: en otro dispositivo se ve el horario reprogramado", async () => {
    const { app, db, profesional, version, persona } = await baseDe();
    const red = instalar(app);
    await abrirCasillas(db, profesional.id, [LUNES_10, MARTES_10]);
    const inscripcion = await crearInscripcion(db, persona.id, version.id);
    const sesion = await crearSesion(db, inscripcion, profesional.id, {
      inicia_en: new Date(LUNES_10),
      estado: "reservada",
    });
    await crearPago(db, sesion);
    red.entrar(identidadDe(persona));

    const { unmount } = render(
      <Pantalla>
        {(now) => (
        <PaginaAgendar
          route={{ name: "reprogramar", id: sesion.id }}
          navigate={() => undefined}
          now={now}
        />
        )}
      </Pantalla>,
    );
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole("gridcell", { name: /22 de diciembre de 2026/i }),
    );
    await user.click(screen.getByRole("button", { name: "14:00" }));
    await user.click(
      screen.getByRole("button", { name: "Confirmar nuevo horario" }),
    );
    await waitFor(async () => {
      const [fila] = await db.consultar<{ inicia_en: Date }>(
        "select inicia_en from sesiones where id = $1",
        [sesion.id],
      );
      expect(new Date(fila.inicia_en).toISOString()).toBe(MARTES_10);
    });
    unmount();
    localStorage.clear();

    render(
      <Pantalla>
        {(now) => (
        <PaginaSesion
          route={{ name: "sesion", id: sesion.id }}
          navigate={() => undefined}
          now={now}
        />
        )}
      </Pantalla>,
    );
    expect(await screen.findByText(/22 dic 2026/i)).toBeInTheDocument();
    expect(screen.queryByText(/21 dic 2026/i)).not.toBeInTheDocument();
  });

  it("CP-G-01: pulsar Pagar dos veces o recargar cobra una sola vez", async () => {
    const { app, db, profesional, version, persona } = await baseDe();
    const red = instalar(app);
    await abrirCasillas(db, profesional.id, [LUNES_10, LUNES_11, LUNES_12]);
    await precios(db);
    red.entrar(identidadDe(persona));

    let soltar = () => {
      /* el primer cobro sigue retenido hasta soltar() */
    };
    const pausa = new Promise<void>((resolver) => {
      soltar = () => resolver();
    });
    red.control.antesDeReserva = null;
    const original = red.control;
    let pagosEnVuelo = 0;
    const fetchActual = vi.mocked(fetch);
    const previo = fetchActual.getMockImplementation();
    fetchActual.mockImplementation(async (input, init) => {
      const cruda = input instanceof Request ? input.url : String(input);
      const metodo =
        input instanceof Request ? input.method : (init?.method ?? "GET");
      if (metodo === "POST" && new URL(cruda, window.location.origin).pathname === "/api/pagos") {
        pagosEnVuelo += 1;
        if (pagosEnVuelo === 1) await pausa;
      }
      return previo!(input, init);
    });

    const { unmount } = render(
      <Pantalla>
        {(now) => (
        <PaginaPagar
          route={{ name: "pagar", id: version.modulo_id }}
          navigate={() => undefined}
          now={now}
        />
        )}
      </Pantalla>,
    );
    const user = await elegirHorario("14:00");
    await user.click(screen.getByRole("button", { name: "Continuar al pago" }));
    await user.click(await screen.findByRole("button", { name: "Continuar" }));
    await user.click(screen.getByRole("button", { name: "Elegir cómo pagar" }));
    const pagar = screen.getByRole("button", { name: /^Pagar/ });
    const doble = user.dblClick(pagar);
    await waitFor(() => expect(pagar).toBeDisabled());
    soltar();
    await doble;
    expect(await screen.findByText("Tu pago quedó retenido")).toBeInTheDocument();
    const cobros = app.contexto.pasarela.operaciones.filter((o) => o.tipo === "cobrar");
    expect(cobros).toHaveLength(1);
    const [{ reservas }] = await db.consultar<{ reservas: number }>(
      "select count(*)::int as reservas from sesiones",
    );
    expect(reservas).toBe(1);
    unmount();
    localStorage.clear();
    void original;

    render(
      <Pantalla>
        {(now) => (
        <PaginaPagar
          route={{ name: "pagar", id: version.modulo_id }}
          navigate={() => undefined}
          now={now}
        />
        )}
      </Pantalla>,
    );
    expect(await screen.findByRole("button", { name: "Ver mi sesión 1" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Pagar/ })).not.toBeInTheDocument();
    expect(
      app.contexto.pasarela.operaciones.filter((o) => o.tipo === "cobrar"),
    ).toHaveLength(1);
  });

  it("CP-G-04: un pago cortado después de reservar se retoma sin otra reserva", async () => {
    const { app, db, profesional, version, persona } = await baseDe();
    const red = instalar(app);
    await abrirCasillas(db, profesional.id, [LUNES_10]);
    await precios(db);
    app.contexto.pasarela.programar("corte_antes");
    red.entrar(identidadDe(persona));

    render(
      <Pantalla>
        {(now) => (
        <PaginaPagar
          route={{ name: "pagar", id: version.modulo_id }}
          navigate={() => undefined}
          now={now}
        />
        )}
      </Pantalla>,
    );
    const user = await elegirHorario("14:00");
    await user.click(screen.getByRole("button", { name: "Continuar al pago" }));
    await user.click(await screen.findByRole("button", { name: "Continuar" }));
    await user.click(screen.getByRole("button", { name: "Elegir cómo pagar" }));
    await user.click(screen.getByRole("button", { name: /^Pagar/ }));
    expect(
      await screen.findByRole("heading", { name: "Tu pago quedó a la mitad" }),
    ).toBeInTheDocument();
    const [antes] = await db.consultar<{ id: string; n: number }>(
      "select id, count(*) over()::int as n from sesiones",
    );
    expect(antes.n).toBe(1);
    expect(
      app.contexto.pasarela.operaciones.filter((o) => o.tipo === "cobrar"),
    ).toHaveLength(0);

    await user.click(screen.getByRole("button", { name: "Continuar mi pago" }));
    expect(await screen.findByText("Tu pago quedó retenido")).toBeInTheDocument();
    const filas = await db.consultar<{ id: string; estado: string }>(
      "select id, estado from sesiones",
    );
    expect(filas).toEqual([{ id: antes.id, estado: "reservada" }]);
    const cobros = app.contexto.pasarela.operaciones.filter((o) => o.tipo === "cobrar");
    expect(cobros).toHaveLength(1);
    const pagos = await db.consultar<{ estado: string }>(
      "select estado from pagos",
    );
    expect(pagos).toEqual([{ estado: "protegido" }]);
  });

  it("si se corta la respuesta de un pago que sí se hizo, al volver aparece pagado y no cobra otra vez", async () => {
    const { app, db, profesional, version, persona } = await baseDe();
    const red = instalar(app);
    await abrirCasillas(db, profesional.id, [LUNES_10]);
    await precios(db);
    red.entrar(identidadDe(persona));
    red.control.cortarSiguientePago = true;

    render(
      <Pantalla>
        {(now) => (
        <PaginaPagar
          route={{ name: "pagar", id: version.modulo_id }}
          navigate={() => undefined}
          now={now}
        />
        )}
      </Pantalla>,
    );
    const user = await elegirHorario("14:00");
    await user.click(screen.getByRole("button", { name: "Continuar al pago" }));
    await user.click(await screen.findByRole("button", { name: "Continuar" }));
    await user.click(screen.getByRole("button", { name: "Elegir cómo pagar" }));
    await user.click(screen.getByRole("button", { name: /^Pagar/ }));
    document.dispatchEvent(new Event("visibilitychange"));

    expect(await screen.findByText("Tu pago quedó retenido")).toBeInTheDocument();
    expect(
      app.contexto.pasarela.operaciones.filter((o) => o.tipo === "cobrar"),
    ).toHaveLength(1);
    const [fila] = await db.consultar<{ estado: string }>(
      "select estado from sesiones",
    );
    expect(fila.estado).toBe("reservada");
    expect(screen.queryByRole("button", { name: /^Pagar/ })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Continuar mi pago" }),
    ).not.toBeInTheDocument();
  });

  it("CP-H-11: en un navegador sin datos se recuperan las sesiones con su estado", async () => {
    const { app, db, profesional, version, persona } = await baseDe();
    const red = instalar(app);
    const inscripcion = await crearInscripcion(db, persona.id, version.id);
    const pagada = await crearSesion(db, inscripcion, profesional.id, {
      numero: 1,
      inicia_en: new Date(LUNES_10),
      estado: "reservada",
    });
    await crearPago(db, pagada);
    const confirmada = await crearSesion(db, inscripcion, profesional.id, {
      numero: 2,
      inicia_en: new Date(MARTES_10),
      estado: "confirmada",
    });
    await crearPago(db, confirmada);
    localStorage.clear();
    red.entrar(identidadDe(persona));

    const { unmount } = render(
      <Pantalla>
        {(now) => (
        <PaginaSesion
          route={{ name: "sesion", id: pagada.id }}
          navigate={() => undefined}
          now={now}
        />
        )}
      </Pantalla>,
    );
    expect(await screen.findByText("Sesión programada")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Pagar/ })).not.toBeInTheDocument();
    unmount();

    render(
      <Pantalla>
        {(now) => (
        <PaginaSesion
          route={{ name: "sesion", id: confirmada.id }}
          navigate={() => undefined}
          now={now}
        />
        )}
      </Pantalla>,
    );
    expect(await screen.findByText("Sesión confirmada")).toBeInTheDocument();
  });

  it("CP-I-01: al reportar un problema el pago queda congelado y el equipo lo ve", async () => {
    const { app, db, profesional, version, persona } = await baseDe();
    const red = instalar(app);
    const inscripcion = await crearInscripcion(db, persona.id, version.id);
    const sesion = await crearSesion(db, inscripcion, profesional.id, {
      inicia_en: new Date(LUNES_10),
      estado: "reservada",
    });
    await crearPago(db, sesion);
    const admin = await crearPersona(db, {
      nombre: "Admin Ejemplo",
      correo: "admin@ejemplo.com",
      terminos_version: VERSION_TERMINOS,
    });
    red.entrar(identidadDe(persona));

    render(
      <Pantalla>
        {(now) => (
        <PaginaProblema
          route={{ name: "problema", id: sesion.id }}
          navigate={() => undefined}
          now={now}
        />
        )}
      </Pantalla>,
    );
    const user = userEvent.setup();
    await user.click(await screen.findByRole("radio", { name: "Falla técnica" }));
    await user.click(screen.getByRole("button", { name: "Enviar reporte" }));
    expect(await screen.findByRole("heading", { name: "Recibimos tu reporte." })).toBeInTheDocument();
    expect(screen.getByText(/congelado hasta que el equipo revise tu caso/)).toBeInTheDocument();

    const [pago] = await db.consultar<{ estado: string }>(
      "select estado from pagos",
    );
    expect(pago.estado).toBe("congelado");
    const panel = await app
      .como({ ...identidadDe(admin), rol: "administracion" })
      .pedir("GET", "/api/admin/casos");
    expect(panel.estado).toBe(200);
    expect(panel.cuerpo.casos).toEqual([
      expect.objectContaining({
        sesionId: sesion.id,
        motivo: "falla_tecnica",
        estado: "abierto",
        pagoEstado: "congelado",
      }),
    ]);
  });

  it("los botones según la hora usan la del servidor, no la del navegador", async () => {
    vi.setSystemTime(new Date(LUNES_10));
    const { app, db, profesional, version, persona } = await baseDe();
    const red = instalar(app);
    const inscripcion = await crearInscripcion(db, persona.id, version.id);
    const sesion = await crearSesion(db, inscripcion, profesional.id, {
      inicia_en: new Date(LUNES_10),
      estado: "reservada",
    });
    await crearPago(db, sesion);
    red.entrar(identidadDe(persona));

    render(
      <Pantalla>
        {(now) => (
        <PaginaSesion
          route={{ name: "sesion", id: sesion.id }}
          navigate={() => undefined}
          now={now}
        />
        )}
      </Pantalla>,
    );
    expect(await screen.findByText("Sesión programada")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Reprogramar" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Esperando a tu profesional")).not.toBeInTheDocument();
  });

  it("un 409 de pagos en pausa muestra esa pantalla y no cobra", async () => {
    const { app, db, profesional, version, persona } = await baseDe();
    const red = instalar(app);
    await abrirCasillas(db, profesional.id, [LUNES_10]);
    await precios(db);
    red.entrar(identidadDe(persona));

    render(
      <Pantalla>
        {(now) => (
        <PaginaPagar
          route={{ name: "pagar", id: version.modulo_id }}
          navigate={() => undefined}
          now={now}
        />
        )}
      </Pantalla>,
    );
    const user = await elegirHorario("14:00");
    await user.click(screen.getByRole("button", { name: "Continuar al pago" }));
    await user.click(await screen.findByRole("button", { name: "Continuar" }));
    await user.click(screen.getByRole("button", { name: "Elegir cómo pagar" }));
    await db.consultar("update precios set activa = false");
    await user.click(screen.getByRole("button", { name: /^Pagar/ }));
    expect(
      await screen.findByRole("heading", { name: "Los pagos están en pausa" }),
    ).toBeInTheDocument();
    const [{ n }] = await db.consultar<{ n: number }>(
      "select count(*)::int as n from pagos where estado <> 'creado'",
    );
    expect(n).toBe(0);
    expect(
      app.contexto.pasarela.operaciones.filter((o) => o.tipo === "cobrar"),
    ).toHaveLength(0);
  });

  it("al volver a la pestaña se ve el horario que cambió en el servidor", async () => {
    const { app, db, profesional, version, persona } = await baseDe();
    const red = instalar(app);
    const inscripcion = await crearInscripcion(db, persona.id, version.id);
    const sesion = await crearSesion(db, inscripcion, profesional.id, {
      inicia_en: new Date(LUNES_10),
      estado: "reservada",
    });
    await crearPago(db, sesion);
    red.entrar(identidadDe(persona));

    render(
      <Pantalla>
        {(now) => (
        <PaginaCalendario route={{ name: "calendario" }} navigate={() => undefined} now={now} />
        )}
      </Pantalla>,
    );
    expect(await screen.findByText(/21 dic 2026/i)).toBeInTheDocument();
    await db.consultar("update sesiones set inicia_en = $2 where id = $1", [
      sesion.id,
      MARTES_10,
    ]);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(await screen.findByText(/22 dic 2026/i)).toBeInTheDocument();
    expect(screen.queryByText(/21 dic 2026/i)).not.toBeInTheDocument();
  });
});

describe("el paquete con servidor no trae la billetera ni el escrow", () => {
  it("puede importar @pollar y sigue sin useWallet, escrow ni Trustless Work", () => {
    const vistos = new Set<string>();
    const prohibidos: string[] = [];
    const pollar: string[] = [];
    const dyn = /import\s*\(\s*["'][^"']+["']\s*\)/g;

    function seguir(archivo: string) {
      const absoluto = resolve(archivo);
      if (vistos.has(absoluto) || !absoluto.includes(`${join("src")}`)) return;
      vistos.add(absoluto);
      let texto = readFileSync(absoluto, "utf8");
      texto = texto.replace(/\/\*[\s\S]*?\*\//g, "");
      texto = texto.replace(dyn, "");
      const re =
        /(?:import|export)\s+(type\s+)?[\s\S]*?\sfrom\s+["']([^"']+)["']/g;
      for (const hallazgo of texto.matchAll(re)) {
        if (hallazgo[1]) continue;
        const spec = hallazgo[2];
        // D6: con servidor se entra con Pollar. La demo (billetera y escrow)
        // sigue fuera de este paquete.
        if (spec.startsWith("@pollar/")) {
          pollar.push(`${absoluto} → ${spec}`);
          continue;
        }
        if (
          spec.startsWith("@trustless-work/") ||
          spec.endsWith("/useWallet") ||
          spec.endsWith("/escrow")
        ) {
          prohibidos.push(`${absoluto} → ${spec}`);
          continue;
        }
        if (!spec.startsWith(".")) continue;
        const base = resolve(dirname(absoluto), spec);
        const candidato = ["", ".ts", ".tsx"].map((ext) => `${base}${ext}`).find((ruta) => {
          try {
            readFileSync(ruta);
            return true;
          } catch {
            return false;
          }
        });
        if (candidato) seguir(candidato);
      }
    }

    seguir(resolve("src/main.tsx"));
    seguir(resolve("src/dapp/DAppRoot.tsx"));
    seguir(resolve("src/dapp/LazyDApp.tsx"));
    seguir(resolve("src/dapp/DApp.tsx"));
    expect(prohibidos).toEqual([]);
    expect(pollar.length).toBeGreaterThan(0);
  });
});
