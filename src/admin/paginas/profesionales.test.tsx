import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { crearEntorno, type Entorno } from "../../../pruebas/entorno.ts";
import {
  crearInscripcion,
  crearModuloPublicado,
  crearPago,
  crearPersona,
  crearProfesional,
  crearSesion,
} from "../../../pruebas/semillas.ts";
import { rolDe } from "../../../servidor/comun/identidad.ts";
import type { Db } from "../../../servidor/comun/db.ts";
import type { Identidad } from "../../../servidor/comun/tipos.ts";
import { dibujarPagina } from "../../panel/prueba";
import Profesionales from "./profesionales";

const ADMIN: Identidad = {
  id: "00000000-0000-4000-8000-0000000000a1",
  correo: "admin@ejemplo.com",
  rol: "administracion",
};

/** PNG de 1×1 para completar el perfil. */
const PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

const DATOS = {
  nombre: "Profesional 1",
  biografia: "Acompaño a builders en sesiones individuales.",
  idiomas: ["Español"],
  foto: { nombre: "foto.jpg", contenido: PNG },
};

/** Lunes 21 de diciembre de 2026, 10:00 en La Paz. */
const LUNES_10 = "2026-12-21T14:00:00.000Z";

let entorno: Entorno;
let db: Db;

beforeEach(async () => {
  entorno = await crearEntorno({ identidad: ADMIN });
  db = entorno.contexto.db;
});

async function abrirAlta() {
  await userEvent.click(
    await screen.findByRole("button", { name: "Agregar profesional" }),
  );
  return screen.findByRole("dialog", { name: "Agregar profesional" });
}

describe("Profesionales", () => {
  it("CP-N-04: dar de alta a una psicóloga", async () => {
    await dibujarPagina(Profesionales, { entorno });
    const dialogo = await abrirAlta();
    await userEvent.type(
      within(dialogo).getByLabelText("Correo de Google"),
      "Nueva@Ejemplo.com",
    );
    await userEvent.click(
      within(dialogo).getByRole("button", { name: "Agregar" }),
    );

    expect(
      await screen.findByText("Agregaste nueva@ejemplo.com."),
    ).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Ya puede entrar con Google. Pasa a «Activa» cuando completa sus datos.",
    );
    const invitada = await screen.findByRole("article", {
      name: "Sin completar",
    });
    expect(invitada).toHaveTextContent("Invitada");
    expect(invitada).toHaveTextContent("nueva@ejemplo.com");

    const cuenta = { id: crypto.randomUUID(), correo: "nueva@ejemplo.com" };
    const identidad = await rolDe(db, cuenta);
    expect(identidad.rol).toBe("profesional");
    const panel = await entorno
      .como(identidad)
      .pedir("GET", "/api/profesional/perfil");
    expect(panel.estado).toBe(200);
    expect(panel.cuerpo.estado).toBe("invitada");

    const completa = await entorno
      .como(identidad)
      .pedir("PUT", "/api/profesional/perfil", DATOS);
    expect(completa.estado).toBe(200);
    expect(completa.cuerpo.estado).toBe("activa");

    await userEvent.click(screen.getByRole("button", { name: "Actualizar" }));
    const activa = await screen.findByRole("article", {
      name: "Profesional 1",
    });
    expect(activa).toHaveTextContent("Activa");
    expect(activa).toHaveTextContent("nueva@ejemplo.com");
  });

  it("CP-N-05: correo no válido o repetido", async () => {
    await crearProfesional(db, {
      correo: "profesional1@ejemplo.com",
      nombre: "Profesional 1",
    });
    await db.consultar(
      "insert into administradores (correo, agregado_en) values ($1, $2)",
      ["admin.otra@ejemplo.com", new Date("2026-12-17T12:00:00Z")],
    );
    const contar = async () =>
      (
        await db.consultar<{ n: number }>(
          "select count(*)::int as n from profesionales",
        )
      )[0].n;
    const antes = await contar();

    await dibujarPagina(Profesionales, { entorno });
    const dialogo = await abrirAlta();
    const correo = within(dialogo).getByLabelText("Correo de Google");
    const agregar = () =>
      userEvent.click(within(dialogo).getByRole("button", { name: "Agregar" }));

    await userEvent.type(correo, "nueva@ejemplo");
    await agregar();
    expect(within(dialogo).getByRole("alert")).toHaveTextContent(
      "Revisa el correo: le falta una parte, como «.com».",
    );

    await userEvent.clear(correo);
    await userEvent.type(correo, "PROFESIONAL1@ejemplo.com");
    await agregar();
    expect(within(dialogo).getByRole("alert")).toHaveTextContent(
      "Este correo ya está registrado como profesional.",
    );

    await userEvent.clear(correo);
    await userEvent.type(correo, "Admin.Otra@ejemplo.com");
    await agregar();
    expect(within(dialogo).getByRole("alert")).toHaveTextContent(
      "Este correo ya es de administración.",
    );

    expect(await contar()).toBe(antes);
    expect(screen.queryByText("Agregaste")).not.toBeInTheDocument();
  });

  it("CP-N-06: dar de baja a una psicóloga", async () => {
    const profesional = await crearProfesional(db, {
      correo: "profesional1@ejemplo.com",
      nombre: "Profesional 1",
    });
    const version = await crearModuloPublicado(db, profesional.id);
    const builder = await crearPersona(db);
    const inscripcion = await crearInscripcion(db, builder.id, version.id);
    const hecha = await crearSesion(db, inscripcion, profesional.id, {
      estado: "confirmada",
      inicia_en: new Date("2026-12-10T14:00:00Z"),
    });
    await db.consultar(
      "insert into casillas (profesional_id, inicia_en) values ($1, $2)",
      [profesional.id, new Date(LUNES_10)],
    );

    await dibujarPagina(Profesionales, { entorno });
    const tarjeta = await screen.findByRole("article", {
      name: "Profesional 1",
    });
    expect(tarjeta).toHaveTextContent("Activa");

    await userEvent.click(
      within(tarjeta).getByRole("button", {
        name: "Dar de baja a Profesional 1",
      }),
    );
    const confirmar = screen.getByRole("dialog", {
      name: "¿Dar de baja a Profesional 1?",
    });
    expect(confirmar).toHaveTextContent("Su historial se conserva.");
    await userEvent.click(
      within(confirmar).getByRole("button", { name: "Cancelar" }),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(tarjeta).toHaveTextContent("Activa");

    await userEvent.click(
      within(tarjeta).getByRole("button", {
        name: "Dar de baja a Profesional 1",
      }),
    );
    await userEvent.click(
      within(
        screen.getByRole("dialog", { name: "¿Dar de baja a Profesional 1?" }),
      ).getByRole("button", { name: "Dar de baja" }),
    );

    expect(
      await screen.findByText("Diste de baja a Profesional 1."),
    ).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Ya no puede entrar ni recibir reservas. Su historial se conserva.",
    );
    expect(
      screen.getByRole("article", { name: "Profesional 1" }),
    ).toHaveTextContent("Baja");

    expect(
      await rolDe(db, {
        id: profesional.persona_id!,
        correo: profesional.correo,
      }),
    ).toMatchObject({ rol: "builder" });
    const reserva = await entorno
      .como({
        id: builder.id,
        correo: builder.correo ?? "builder@ejemplo.com",
        rol: "builder",
      })
      .pedir("POST", "/api/reservas", {
        moduloId: version.modulo_id,
        iniciaEn: LUNES_10,
      });
    expect(reserva.estado).toBe(409);
    expect(reserva.cuerpo.error.codigo).toBe("profesional_baja");
    const [sesion] = await db.consultar<{ estado: string }>(
      "select estado from sesiones where id = $1",
      [hecha.id],
    );
    expect(sesion.estado).toBe("confirmada");
  });

  it("CP-N-07: baja con sesiones pendientes", async () => {
    const profesional = await crearProfesional(db, { nombre: "Profesional 1" });
    const version = await crearModuloPublicado(db, profesional.id);
    const builder = await crearPersona(db, { nombre: "Builder Ejemplo" });
    const inscripcion = await crearInscripcion(db, builder.id, version.id);
    const sesion = await crearSesion(db, inscripcion, profesional.id, {
      numero: 1,
      inicia_en: new Date(LUNES_10),
    });
    await crearPago(db, sesion);

    await dibujarPagina(Profesionales, { entorno });
    await userEvent.click(
      await screen.findByRole("button", {
        name: "Dar de baja a Profesional 1",
      }),
    );
    await userEvent.click(
      within(
        screen.getByRole("dialog", { name: "¿Dar de baja a Profesional 1?" }),
      ).getByRole("button", { name: "Dar de baja" }),
    );

    const pendientes = await screen.findByRole("dialog", {
      name: "Todavía tiene sesiones pagadas",
    });
    expect(pendientes).toHaveTextContent("Builder Ejemplo");
    expect(pendientes).toHaveTextContent("Sesión 1 de 5");
    expect(pendientes).toHaveTextContent("10:00");
    expect(pendientes).toHaveTextContent(
      "El equipo les propone otra profesional. Después puedes darla de baja.",
    );
    await userEvent.click(
      within(pendientes).getByRole("button", { name: "Entendido" }),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(
      screen.getByRole("article", { name: "Profesional 1" }),
    ).toHaveTextContent("Activa");

    const [fila] = await db.consultar<{ estado: string }>(
      "select estado from profesionales where id = $1",
      [profesional.id],
    );
    expect(fila.estado).toBe("activa");
    expect(version.modulo_id).toBeTruthy();
  });

  it("volver a agregar a quien está de baja la deja como invitada", async () => {
    await crearProfesional(db, {
      correo: "profesional1@ejemplo.com",
      nombre: "Profesional 1",
    });
    await dibujarPagina(Profesionales, { entorno });
    await userEvent.click(
      await screen.findByRole("button", {
        name: "Dar de baja a Profesional 1",
      }),
    );
    await userEvent.click(
      within(
        screen.getByRole("dialog", { name: "¿Dar de baja a Profesional 1?" }),
      ).getByRole("button", { name: "Dar de baja" }),
    );
    expect(
      await screen.findByRole("article", { name: "Profesional 1" }),
    ).toHaveTextContent("Baja");

    const dialogo = await abrirAlta();
    await userEvent.type(
      within(dialogo).getByLabelText("Correo de Google"),
      "PROFESIONAL1@ejemplo.com",
    );
    await userEvent.click(
      within(dialogo).getByRole("button", { name: "Agregar" }),
    );

    const tarjeta = await screen.findByRole("article", {
      name: "Profesional 1",
    });
    expect(tarjeta).toHaveTextContent("Invitada");
    expect(screen.getAllByRole("article")).toHaveLength(1);
  });
});
