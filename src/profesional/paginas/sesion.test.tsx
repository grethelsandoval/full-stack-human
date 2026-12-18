/**
 * Detalle de la sesión de la profesional: iniciarla, la falta y el pago.
 * Corre contra el servidor en memoria.
 */
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fechaLarga } from "../../dominio/avisos";
import { enZona } from "../../dominio/horarios";
import { crearEntorno, type Entorno } from "../../../pruebas/entorno.ts";
import {
  crearInscripcion,
  crearModuloPublicado,
  crearPago,
  crearPersona,
  crearProfesional,
  crearSesion,
} from "../../../pruebas/semillas.ts";
import type { Db } from "../../../servidor/comun/db.ts";
import type { Identidad } from "../../../servidor/comun/tipos.ts";
import type {
  Inscripcion,
  Persona,
  Profesional as DatosProfesional,
  Sesion as FilaSesion,
} from "../../../servidor/comun/tablas.ts";
import { dibujarPagina } from "../../panel/prueba";
import Sesion from "./sesion";

const MINUTO = 60_000;
const INICIA = "2026-12-17T16:00:00.000Z";
const SALA = "https://meet.ejemplo.com/sala-1";

let entorno: Entorno;
let db: Db;
let profesional: DatosProfesional;
let inscripcion: Inscripcion;
let persona: Persona;
let prof: Entorno;
let builder: Entorno;
let ahora: number;

beforeEach(async () => {
  ahora = Date.parse(INICIA);
  entorno = await crearEntorno({ ahora: INICIA });
  db = entorno.contexto.db;
  profesional = await crearProfesional(db, {
    nombre: "Profesional 1",
    zona: "America/La_Paz",
    sala_meet: SALA,
  });
  const version = await crearModuloPublicado(db, profesional.id, {
    nombre: "Regulación de metas",
    sesiones: 5,
  });
  persona = await crearPersona(db, { nombre: "Builder Ejemplo" });
  inscripcion = await crearInscripcion(db, persona.id, version.id);
  prof = entorno.como(identidadDe(profesional));
  builder = entorno.como({
    id: persona.id,
    correo: persona.correo ?? "builder@ejemplo.com",
    rol: "builder",
  });
});

afterEach(async () => {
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

function irA(iso: string) {
  const destino = Date.parse(iso);
  entorno.avanzar(destino - ahora);
  ahora = destino;
}

async function programar(
  iniciaEn: string,
  cambios: Partial<FilaSesion> = {},
) {
  const sesion = await crearSesion(db, inscripcion, profesional.id, {
    inicia_en: new Date(iniciaEn),
    estado: "reservada",
    minutos: 50,
    ...cambios,
  });
  await crearPago(db, sesion);
  return sesion;
}

async function abrir(id: string) {
  const vista = await dibujarPagina(Sesion, { entorno: prof, parametro: id });
  await screen.findByText("Regulación de metas");
  return vista;
}

describe("Psicóloga 7. Estados de la sesión", () => {
  it("CP-M-24: entre 5 min antes y 5 min después pasa a naranja y el alumno ve que empezó", async () => {
    const user = userEvent.setup();
    const sesion = await programar(INICIA);
    await abrir(sesion.id);

    expect(screen.getByText("Programada").closest(".ui-estado")).toHaveClass(
      "ui-estado--programada",
    );
    expect(screen.getByRole("link", { name: "Entrar a la sala" })).toHaveAttribute(
      "href",
      SALA,
    );

    await user.click(screen.getByRole("button", { name: "Marcar como iniciada" }));

    const chip = await screen.findByText("Iniciada");
    expect(chip.closest(".ui-estado")).toHaveClass("ui-estado--iniciada");
    expect(
      screen.queryByRole("button", { name: "Marcar como iniciada" }),
    ).not.toBeInTheDocument();

    const lista = await builder.pedir("GET", "/api/mis-sesiones");
    expect(lista.estado).toBe(200);
    expect(lista.cuerpo.sesiones).toContainEqual(
      expect.objectContaining({
        id: sesion.id,
        estado: "iniciada",
        puedeConfirmar: true,
      }),
    );
  });

  it("CP-M-25: más de 5 min antes o más de 5 min después no deja iniciarla", async () => {
    const sesion = await programar(INICIA);
    irA(new Date(Date.parse(INICIA) - 5 * MINUTO - 1000).toISOString());
    await abrir(sesion.id);

    expect(
      screen.queryByRole("button", { name: "Marcar como iniciada" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Entrar a la sala" })).toBeInTheDocument();
    expect(
      (await prof.pedir("POST", `/api/sesiones/${sesion.id}/iniciar`)).estado,
    ).toBe(422);

    irA(INICIA);
    await waitFor(
      () => {
        expect(
          screen.getByRole("button", { name: "Marcar como iniciada" }),
        ).toBeEnabled();
      },
      { timeout: 4_000 },
    );

    irA(new Date(Date.parse(INICIA) + 5 * MINUTO + 1000).toISOString());
    await waitFor(
      () => {
        expect(
          screen.queryByRole("button", { name: "Marcar como iniciada" }),
        ).not.toBeInTheDocument();
      },
      { timeout: 4_000 },
    );
    expect(screen.getByText("No realizada")).toBeInTheDocument();
    expect(
      (await prof.pedir("POST", `/api/sesiones/${sesion.id}/iniciar`)).estado,
    ).toBe(422);
  });

  it("CP-M-27: si nadie la marcó, a los 5 min pasa a rojo sola", async () => {
    const sesion = await programar(INICIA);
    irA(new Date(Date.parse(INICIA) + 4 * MINUTO).toISOString());
    await abrir(sesion.id);
    expect(screen.getByText("Programada")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Marcar como iniciada" }),
    ).toBeEnabled();

    irA(new Date(Date.parse(INICIA) + 5 * MINUTO + 1000).toISOString());
    await waitFor(
      () => {
        expect(screen.getByText("No realizada").closest(".ui-estado")).toHaveClass(
          "ui-estado--no-realizada",
        );
      },
      { timeout: 4_000 },
    );
    expect(
      screen.queryByRole("button", { name: "Marcar como iniciada" }),
    ).not.toBeInTheDocument();

    const lista = await builder.pedir("GET", "/api/mis-sesiones");
    expect(lista.cuerpo.sesiones[0]).toMatchObject({
      id: sesion.id,
      estado: "no_iniciada",
      puedeConfirmar: false,
    });
  });

  it("CP-M-28: si marca que el alumno no se presentó, pasa a rojo y él no puede completarla", async () => {
    const user = userEvent.setup();
    const sesion = await programar(INICIA);
    expect((await prof.pedir("POST", `/api/sesiones/${sesion.id}/iniciar`)).estado).toBe(
      200,
    );
    irA(new Date(Date.parse(INICIA) + 15 * MINUTO).toISOString());
    await abrir(sesion.id);

    expect(screen.getByText("Iniciada").closest(".ui-estado")).toHaveClass(
      "ui-estado--iniciada",
    );
    await user.click(
      screen.getByRole("button", { name: "El alumno no se presentó" }),
    );
    const dialogo = screen.getByRole("dialog");
    expect(dialogo).toHaveTextContent(/no se puede cambiar después/i);
    await user.click(
      screen.getByRole("button", { name: "Registrar la falta" }),
    );

    expect(
      (await screen.findByText("No realizada")).closest(".ui-estado"),
    ).toHaveClass("ui-estado--no-realizada");
    expect(
      (await builder.pedir("POST", `/api/sesiones/${sesion.id}/confirmar`)).estado,
    ).toBe(409);
    const lista = await builder.pedir("GET", "/api/mis-sesiones");
    expect(lista.cuerpo.sesiones[0]).toMatchObject({
      id: sesion.id,
      puedeConfirmar: false,
    });
    expect(lista.cuerpo.sesiones[0].estado).not.toBe("confirmada");
  });

  it("CP-M-37: al confirmar la falta queda la hora y el alumno puede reprogramar", async () => {
    const user = userEvent.setup();
    const sesion = await programar(INICIA);
    expect((await prof.pedir("POST", `/api/sesiones/${sesion.id}/iniciar`)).estado).toBe(
      200,
    );
    const falta = new Date(Date.parse(INICIA) + 15 * MINUTO);
    irA(falta.toISOString());
    const hora = enZona(falta, "America/La_Paz").hora;
    expect(hora).toBe("12:15");
    await abrir(sesion.id);

    await user.click(
      screen.getByRole("button", { name: "El alumno no se presentó" }),
    );
    expect(screen.getByText("Iniciada")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toHaveTextContent(
      /no se puede cambiar después/i,
    );
    await user.click(screen.getByRole("button", { name: "Registrar la falta" }));

    expect(
      await screen.findByText(new RegExp(`quedó registrado a las ${hora}`, "i")),
    ).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    const lista = await builder.pedir("GET", "/api/mis-sesiones");
    expect(lista.cuerpo.sesiones[0]).toMatchObject({
      id: sesion.id,
      estado: "falta",
      reprogramar: { puede: true },
    });
  });

  it("CP-H-01: al iniciarla y confirmar el builder, el pago se libera; a los 5:01 ya no se puede iniciar", async () => {
    const user = userEvent.setup();
    const sesion = await programar(INICIA, { numero: 1 });
    const otra = await programar(
      new Date(Date.parse(INICIA) + 2 * 60 * MINUTO).toISOString(),
      { numero: 2 },
    );
    const primera = await abrir(sesion.id);
    await user.click(screen.getByRole("button", { name: "Marcar como iniciada" }));
    await screen.findByText("Iniciada");

    expect(
      (await builder.pedir("POST", `/api/sesiones/${sesion.id}/confirmar`)).estado,
    ).toBe(200);
    await waitFor(
      () => {
        expect(screen.getByText(/en tu saldo/i)).toBeInTheDocument();
      },
      { timeout: 4_000 },
    );
    const detalle = await prof.pedir(
      "GET",
      `/api/profesional/sesiones/${sesion.id}`,
    );
    expect(detalle.estado).toBe(200);
    expect(detalle.cuerpo.pago.texto).toBe("En tu saldo");
    expect(detalle.cuerpo.liberacion).toBe("liberada");

    primera.unmount();
    irA(
      new Date(otra.inicia_en.getTime() + 5 * MINUTO + 1000).toISOString(),
    );
    const vista = await abrir(otra.id);
    expect(
      screen.queryByRole("button", { name: "Marcar como iniciada" }),
    ).not.toBeInTheDocument();
    expect(
      (await prof.pedir("POST", `/api/sesiones/${otra.id}/iniciar`)).estado,
    ).toBe(422);
    vista.unmount();
  });
});

describe("Psicóloga 8. Detalle de la sesión", () => {
  it("CP-M-31: ve alumno, módulo, número, fecha, hora y estado", async () => {
    await db.consultar("update personas set zona = $2 where id = $1", [
      persona.id,
      "America/Mexico_City",
    ]);
    const cuando = "2026-12-18T19:00:00.000Z";
    const sesion = await programar(cuando, { numero: 3 });
    await abrir(sesion.id);

    expect(screen.getByText("Builder Ejemplo")).toBeInTheDocument();
    expect(screen.getByText("Regulación de metas")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Sesión 3 de 5" })).toBeInTheDocument();
    expect(
      screen.getByText(fechaLarga(new Date(cuando), "America/La_Paz")),
    ).toBeInTheDocument();
    expect(screen.getByText("Tu hora 15:00")).toBeInTheDocument();
    expect(screen.getByText("Hora del alumno 13:00")).toBeInTheDocument();
    expect(screen.getByText("Programada")).toBeInTheDocument();
    expect(screen.getByText(/pago protegido/i)).toBeInTheDocument();
    expect(screen.getByText(/100 Bs/)).toBeInTheDocument();
    expect(screen.getByText(/la sala se abre 10 minutos antes/i)).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Entrar a la sala" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ver su perfil" })).toBeInTheDocument();
  });
});
