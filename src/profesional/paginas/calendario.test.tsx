/**
 * Calendario de la profesional. Cada prueba lleva el ID de su caso.
 * Corre contra el servidor en memoria.
 */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { crearEntorno, type Entorno } from "../../../pruebas/entorno.ts";
import {
  crearInscripcion,
  crearModuloPublicado,
  crearPersona,
  crearProfesional,
  crearSesion,
} from "../../../pruebas/semillas.ts";
import type { Db } from "../../../servidor/comun/db.ts";
import type { Identidad } from "../../../servidor/comun/tipos.ts";
import type {
  Persona,
  Profesional as DatosProfesional,
  VersionModulo,
} from "../../../servidor/comun/tablas.ts";
import { crearPedir } from "../../panel/usarDatos";
import { dibujarPagina } from "../../panel/prueba";
import Profesional from "../Profesional";
import Calendario from "./calendario";

// Jueves 17 de diciembre de 2026, 8:00 en La Paz (UTC−4).
const AHORA = "2026-12-17T12:00:00.000Z";
const VIERNES_10 = "2026-12-18T14:00:00.000Z";
const VIERNES_11 = "2026-12-18T15:00:00.000Z";
const VIERNES_15 = "2026-12-18T19:00:00.000Z";
const MIERCOLES_10 = "2026-12-16T14:00:00.000Z";
const LUNES_10 = "2026-12-21T14:00:00.000Z";
const LUNES_11 = "2026-12-21T15:00:00.000Z";

const PRECIO = 15_000;
const PAGO_PROFESIONAL = 10_000;

let entorno: Entorno;
let db: Db;
let profesional: DatosProfesional;
let version: VersionModulo;
let persona: Persona;
let prof: Entorno;
let builder: Entorno;

const identidadProfesional = (quien: DatosProfesional): Identidad => ({
  id: quien.persona_id ?? "",
  correo: quien.correo,
  rol: "profesional",
  profesionalId: quien.id,
});

beforeEach(async () => {
  const base = await crearEntorno({ ahora: AHORA });
  db = base.contexto.db;
  profesional = await crearProfesional(db, { nombre: "Profesional 1" });
  version = await crearModuloPublicado(db, profesional.id);
  persona = await crearPersona(db);
  prof = base.como(identidadProfesional(profesional));
  builder = base.como({
    id: persona.id,
    correo: persona.correo ?? "builder@ejemplo.com",
    rol: "builder",
  });
  entorno = prof;
  await db.consultar(
    `insert into precios (moneda, monto, activa, actualizado_en) values
       ('BOB', $1, true, $2), ('ARS', $1, true, $2)`,
    [PRECIO, AHORA],
  );
  await db.consultar(
    `insert into ajustes (pago_profesional_bs, actualizado_en) values ($1, $2)`,
    [PAGO_PROFESIONAL, AHORA],
  );
});

afterEach(async () => {
  window.history.replaceState(null, "", "/");
  await entorno.cerrar();
});

const casilla = (nombre: RegExp) => screen.findByRole("button", { name: nombre });

async function horarios(quien: Entorno = builder) {
  const respuesta = await quien.pedir(
    "GET",
    `/api/modulos/${version.modulo_id}/horarios`,
  );
  expect(respuesta.estado).toBe(200);
  return respuesta.cuerpo.horarios as string[];
}

async function abrir(iniciaEn: string) {
  const respuesta = await prof.pedir("PUT", "/api/profesional/casillas", {
    iniciaEn,
    abierta: true,
  });
  expect(respuesta.estado).toBe(200);
}

async function reservarYpagar(
  iniciaEn: string,
  moduloId = version.modulo_id,
  quien: Entorno = builder,
) {
  const reserva = await quien.pedir("POST", "/api/reservas", {
    moduloId,
    iniciaEn,
  });
  expect(reserva.estado).toBe(201);
  const sesionId = reserva.cuerpo.sesion.id as string;
  const pago = await quien.pedir("POST", "/api/pagos", {
    clave: `intento-${sesionId.replaceAll("-", "").slice(0, 20)}`,
    moneda: "BOB",
    alcance: "sesion",
    sesionId,
  });
  expect(pago.estado).toBe(200);
  return sesionId;
}

async function verCalendario() {
  const vista = await dibujarPagina(Calendario, { entorno: prof });
  await screen.findByRole("grid");
  return vista;
}

function renderProfesional() {
  return render(
    <Profesional
      configurado
      cuenta={{
        sesion: { correo: profesional.correo, rol: "profesional" },
        pedir: crearPedir(prof.atender, "https://app.ejemplo.com"),
        ingresar: () => {},
        salir: () => {},
      }}
    />,
  );
}

describe("Psicóloga 6. Calendario y disponibilidad", () => {
  it("CP-M-19: abrir el calendario muestra la semana en una cuadrícula de días y horas", async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, "", "/profesional");
    renderProfesional();

    expect(
      await screen.findByText("Esta sección estará disponible pronto."),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "Calendario" }));

    const grilla = await screen.findByRole("grid", {
      name: "Semana del lunes 14 de diciembre",
    });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Calendario",
    );
    for (const dia of ["Lunes 14", "Martes 15", "Miércoles 16", "Viernes 18"]) {
      expect(
        within(grilla).getByRole("columnheader", { name: dia }),
      ).toBeInTheDocument();
    }
    expect(
      within(grilla).getByRole("columnheader", { name: "Jueves 17 · hoy" }),
    ).toBeInTheDocument();
    expect(
      within(grilla).queryByRole("columnheader", { name: /sábado|domingo/i }),
    ).toBeNull();
    expect(within(grilla).getByRole("rowheader", { name: "08:00" })).toBeInTheDocument();
    expect(within(grilla).getByRole("rowheader", { name: "20:00" })).toBeInTheDocument();
    expect(within(grilla).queryByRole("rowheader", { name: "07:00" })).toBeNull();
    expect(within(grilla).queryByRole("rowheader", { name: "21:00" })).toBeNull();
    expect(within(grilla).getAllByRole("rowheader")).toHaveLength(13);
    expect(
      screen.getByText(
        "Todavía no abriste horarios para esta semana. Toca las casillas en las que puedes atender.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Semana anterior" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Semana siguiente" }));
    expect(
      await screen.findByRole("grid", {
        name: "Semana del lunes 21 de diciembre",
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Semana anterior" })).toBeEnabled();
  });

  it("CP-M-20: marcar una casilla vacía la deja celeste y el alumno puede elegirla", async () => {
    const user = userEvent.setup();
    await verCalendario();

    await user.click(
      await casilla(/viernes 18 de diciembre, 10:00: cerrada/i),
    );
    const marcada = await casilla(/viernes 18 de diciembre, 10:00: disponible/i);
    expect(marcada).toHaveClass("prof-cal-casilla--celeste");
    expect(await screen.findByRole("status")).toHaveTextContent("Guardado");
    await waitFor(async () => {
      expect(await horarios()).toContain(VIERNES_10);
    });

    const conTeclado = await casilla(/viernes 18 de diciembre, 11:00: cerrada/i);
    conTeclado.focus();
    await user.keyboard("{Enter}");
    expect(
      await casilla(/viernes 18 de diciembre, 11:00: disponible/i),
    ).toHaveClass("prof-cal-casilla--celeste");
    await waitFor(async () => {
      expect(await horarios()).toEqual(
        expect.arrayContaining([VIERNES_10, VIERNES_11]),
      );
    });
  });

  it("CP-M-01: desmarcar una casilla celeste la deja vacía y el alumno ya no la ve", async () => {
    const user = userEvent.setup();
    await abrir(VIERNES_10);
    expect(await horarios()).toContain(VIERNES_10);
    await verCalendario();

    await user.click(
      await casilla(/viernes 18 de diciembre, 10:00: disponible/i),
    );
    const vacia = await casilla(/viernes 18 de diciembre, 10:00: cerrada/i);
    expect(vacia).toHaveClass("prof-cal-casilla--vacia");
    await waitFor(async () => {
      expect(await horarios()).not.toContain(VIERNES_10);
    });
    expect(
      (await builder.pedir("POST", "/api/reservas", {
        moduloId: version.modulo_id,
        iniciaEn: VIERNES_10,
      })).estado,
    ).toBe(409);
  });

  it("CP-M-21: no se puede cambiar una casilla reservada ni una hora pasada", async () => {
    await abrir(VIERNES_15);
    const inscripcion = await crearInscripcion(db, persona.id, version.id);
    await crearSesion(db, inscripcion, profesional.id, {
      inicia_en: new Date(VIERNES_15),
      estado: "reservada",
    });
    await verCalendario();
    const grilla = screen.getByRole("grid");

    const reservada = await casilla(
      /viernes 18 de diciembre, 15:00: programada/i,
    );
    const pasada = await casilla(/miércoles 16 de diciembre, 10:00: ya pasó/i);
    expect(reservada).toHaveAttribute("aria-disabled", "true");
    expect(reservada).toHaveClass("prof-cal-casilla--amarillo");
    expect(pasada).toHaveAttribute("aria-disabled", "true");
    expect(pasada).toHaveClass("prof-cal-casilla--vacia");

    fireEvent.click(reservada);
    fireEvent.click(pasada);
    expect(
      within(grilla).getByRole("button", {
        name: /viernes 18 de diciembre, 15:00: programada/i,
      }),
    ).toBeInTheDocument();
    expect(
      within(grilla).getByRole("button", {
        name: /miércoles 16 de diciembre, 10:00: ya pasó/i,
      }),
    ).toBeInTheDocument();

    const cerrarReservada = await prof.pedir("PUT", "/api/profesional/casillas", {
      iniciaEn: VIERNES_15,
      abierta: false,
    });
    const abrirPasada = await prof.pedir("PUT", "/api/profesional/casillas", {
      iniciaEn: MIERCOLES_10,
      abierta: true,
    });
    expect(cerrarReservada.estado).toBeGreaterThanOrEqual(400);
    expect(abrirPasada.estado).toBeGreaterThanOrEqual(400);
    const reservadas = await db.consultar<{ n: number }>(
      "select count(*)::int as n from casillas where profesional_id = $1 and inicia_en = $2",
      [profesional.id, VIERNES_15],
    );
    const pasadas = await db.consultar<{ n: number }>(
      "select count(*)::int as n from casillas where profesional_id = $1 and inicia_en = $2",
      [profesional.id, MIERCOLES_10],
    );
    expect(reservadas[0].n).toBe(1);
    expect(pasadas[0].n).toBe(0);
  });

  it("CP-M-22: cuando el alumno la elige y la paga, pasa a amarillo y nadie más puede elegirla", async () => {
    await abrir(VIERNES_10);
    const primera = await verCalendario();
    expect(
      await casilla(/viernes 18 de diciembre, 10:00: disponible/i),
    ).toHaveClass("prof-cal-casilla--celeste");
    primera.unmount();

    await reservarYpagar(VIERNES_10);
    await verCalendario();
    const amarilla = await casilla(
      /viernes 18 de diciembre, 10:00: programada/i,
    );
    expect(amarilla).toHaveClass("prof-cal-casilla--amarillo");
    expect(amarilla).toHaveAttribute("aria-disabled", "true");

    const otra = await crearPersona(db);
    const otro = entorno.como({
      id: otra.id,
      correo: otra.correo ?? "builder2@ejemplo.com",
      rol: "builder",
    });
    expect(await horarios(otro)).not.toContain(VIERNES_10);
    expect(
      (
        await otro.pedir("POST", "/api/reservas", {
          moduloId: version.modulo_id,
          iniciaEn: VIERNES_10,
        })
      ).estado,
    ).toBe(409);
  });

  it("CP-M-23: si el alumno reprograma, la casilla vuelve a celeste y la nueva queda amarilla", async () => {
    await abrir(VIERNES_10);
    await abrir(VIERNES_11);
    const sesionId = await reservarYpagar(VIERNES_10);
    const antes = await verCalendario();
    expect(
      await casilla(/viernes 18 de diciembre, 10:00: programada/i),
    ).toBeInTheDocument();
    antes.unmount();

    const cambio = await builder.pedir(
      "POST",
      `/api/sesiones/${sesionId}/reprogramar`,
      { iniciaEn: VIERNES_11 },
    );
    expect(cambio.estado).toBe(200);
    await verCalendario();

    expect(
      await casilla(/viernes 18 de diciembre, 10:00: disponible/i),
    ).toHaveClass("prof-cal-casilla--celeste");
    expect(
      await casilla(/viernes 18 de diciembre, 11:00: programada/i),
    ).toHaveClass("prof-cal-casilla--amarillo");
  });

  it("una sesión larga ocupa todas sus casillas con el mismo color", async () => {
    const larga = await crearModuloPublicado(db, profesional.id, {
      minutos: 90,
      nombre: "Módulo largo",
    });
    await abrir(LUNES_10);
    await abrir(LUNES_11);
    await reservarYpagar(LUNES_10, larga.modulo_id);
    window.history.replaceState(null, "", "/profesional");
    await verCalendario();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Semana siguiente" }));

    expect(
      await casilla(/lunes 21 de diciembre, 10:00: programada/i),
    ).toHaveClass("prof-cal-casilla--amarillo");
    expect(
      await casilla(/lunes 21 de diciembre, 11:00: programada/i),
    ).toHaveClass("prof-cal-casilla--amarillo");
  });

  it("si guardar falla, la casilla vuelve a como estaba y avisa", async () => {
    const user = userEvent.setup();
    await abrir(VIERNES_10);
    await verCalendario();
    expect(
      await casilla(/viernes 18 de diciembre, 10:00: disponible/i),
    ).toBeInTheDocument();

    await reservarYpagar(VIERNES_10);
    await user.click(
      screen.getByRole("button", {
        name: /viernes 18 de diciembre, 10:00: disponible/i,
      }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Esa casilla tiene una sesión. No se puede cambiar.",
    );
    expect(
      screen.getByRole("button", {
        name: /viernes 18 de diciembre, 10:00: disponible/i,
      }),
    ).toBeInTheDocument();
    const quedan = await db.consultar<{ n: number }>(
      "select count(*)::int as n from casillas where profesional_id = $1 and inicia_en = $2",
      [profesional.id, VIERNES_10],
    );
    expect(quedan[0].n).toBe(1);
  });
});
