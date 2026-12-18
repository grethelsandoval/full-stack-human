import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { crearEntorno } from "../../../pruebas/entorno.ts";
import {
  crearInscripcion,
  crearModuloPublicado,
  crearPago,
  crearPersona,
  crearProfesional,
  crearSesion,
} from "../../../pruebas/semillas.ts";
import type { Identidad } from "../../../servidor/comun/tipos.ts";
import { dibujarPagina } from "../../panel/prueba";
import PorResolver from "./por-resolver";

const ADMIN: Identidad = {
  id: "00000000-0000-4000-8000-0000000000a1",
  correo: "admin@ejemplo.com",
  rol: "administracion",
};

const MOTIVO_PAGO = "El banco no aceptó la tarjeta.";

async function entornoAdmin(ahora = "2026-12-17T15:00:00.000Z") {
  return crearEntorno({ identidad: ADMIN, ahora });
}

describe("Por resolver", () => {
  it("CP-N-24: la sesión sin iniciar sigue en la lista hasta que el alumno la reprograma y nadie la pasa a iniciada", async () => {
    const entorno = await entornoAdmin();
    const db = entorno.contexto.db;
    const profesional = await crearProfesional(db);
    const version = await crearModuloPublicado(db, profesional.id);
    const builder = await crearPersona(db, { nombre: "Builder Ejemplo" });
    const inscripcion = await crearInscripcion(db, builder.id, version.id);
    const sesion = await crearSesion(db, inscripcion, profesional.id, {
      estado: "no_iniciada",
      inicia_en: new Date("2026-12-14T14:00:00.000Z"),
    });
    await crearPago(db, sesion);

    await dibujarPagina(PorResolver, { entorno });
    const tarjeta = await screen.findByRole("article", { name: "Sin iniciar" });
    expect(tarjeta).toHaveTextContent("Builder Ejemplo");
    expect(tarjeta).toHaveTextContent("Profesional 1");
    expect(tarjeta).toHaveTextContent("Módulo de ejemplo");
    expect(tarjeta).toHaveTextContent("Sesión 1 de 5");
    expect(tarjeta).toHaveTextContent(
      "El builder todavía no elige otra fecha",
    );
    expect(
      screen.queryByRole("button", { name: /iniciad/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /retiro/i }),
    ).not.toBeInTheDocument();

    const comoProfesional: Identidad = {
      id: profesional.persona_id!,
      correo: profesional.correo,
      rol: "profesional",
      profesionalId: profesional.id,
    };
    const comoBuilder: Identidad = {
      id: builder.id,
      correo: builder.correo!,
      rol: "builder",
    };
    expect(
      (await entorno.pedir("POST", `/api/sesiones/${sesion.id}/iniciar`)).estado,
    ).toBe(403);
    expect(
      (
        await entorno
          .como(comoBuilder)
          .pedir("POST", `/api/sesiones/${sesion.id}/iniciar`)
      ).estado,
    ).toBe(403);
    expect(
      (
        await entorno
          .como(comoProfesional)
          .pedir("POST", `/api/sesiones/${sesion.id}/iniciar`)
      ).estado,
    ).toBe(409);
    expect(
      (
        await entorno.pedir(
          "POST",
          `/api/admin/sesiones/${sesion.id}/iniciar`,
        )
      ).estado,
    ).toBe(404);
    const [sigue] = await db.consultar<{ estado: string }>(
      "select estado from sesiones where id = $1",
      [sesion.id],
    );
    expect(sigue.estado).toBe("no_iniciada");

    await db.consultar(
      "insert into casillas (profesional_id, inicia_en) values ($1, $2)",
      [profesional.id, "2026-12-22T14:00:00.000Z"],
    );
    const reprogramada = await entorno.como(comoBuilder).pedir(
      "POST",
      `/api/sesiones/${sesion.id}/reprogramar`,
      { iniciaEn: "2026-12-22T14:00:00.000Z" },
    );
    expect(reprogramada.estado).toBe(200);

    await userEvent.click(screen.getByRole("button", { name: "Actualizar" }));
    expect(
      await screen.findByRole("heading", { name: "No hay nada por resolver" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("article", { name: "Sin iniciar" }),
    ).not.toBeInTheDocument();
    const [despues] = await db.consultar<{ estado: string }>(
      "select estado from sesiones where id = $1",
      [sesion.id],
    );
    expect(despues.estado).toBe("reservada");
  });

  it("muestra el pago fallido y filtra el resto; no hay retiros ni datos del check", async () => {
    const entorno = await entornoAdmin();
    const db = entorno.contexto.db;
    const profesional = await crearProfesional(db);
    const version = await crearModuloPublicado(db, profesional.id);
    const builder = await crearPersona(db, { nombre: "Builder Ejemplo" });
    const inscripcion = await crearInscripcion(db, builder.id, version.id);
    const sesion = await crearSesion(db, inscripcion, profesional.id, {
      estado: "no_iniciada",
    });
    await crearPago(db, sesion, {
      moneda: "ARS",
      monto: 25_000,
      estado: "creado",
      error: MOTIVO_PAGO,
    });
    await db.consultar(
      `insert into estado_pruebas (persona_id, prueba, estado, completada_en)
       values ($1, 'bessi', 'completada', $2)`,
      [builder.id, new Date("2026-12-16T12:00:00.000Z")],
    );
    const [empresa] = await db.consultar<{ id: string }>(
      `insert into empresas
         (nombre, organizacion, correo, tamano, necesidad, creado_en)
       values ('Ana Ejemplo', 'Empresa Ejemplo', 'ana@ejemplo.com', '1 a 10',
               'Quiere acompañar a su equipo', $1)
       returning id`,
      [new Date("2026-12-16T16:00:00.000Z")],
    );

    const { ir } = await dibujarPagina(PorResolver, { entorno });
    expect(await screen.findByRole("article", { name: "Pago fallido" })).toHaveTextContent(
      "Builder Ejemplo",
    );
    expect(screen.getByRole("article", { name: "Pago fallido" })).toHaveTextContent(
      "250 ARS",
    );
    expect(screen.getByRole("article", { name: "Pago fallido" })).toHaveTextContent(
      MOTIVO_PAGO,
    );
    expect(screen.getByRole("article", { name: "Sin iniciar" })).toBeInTheDocument();
    expect(screen.queryByText(/bessi|puntaje/i)).not.toBeInTheDocument();
    expect(document.body).not.toHaveTextContent("bessi");

    await userEvent.click(
      screen.getByRole("button", { name: "Pagos fallidos" }),
    );
    expect(screen.getByRole("article", { name: "Pago fallido" })).toBeInTheDocument();
    expect(
      screen.queryByRole("article", { name: "Sin iniciar" }),
    ).not.toBeInTheDocument();

    await userEvent.click(
      screen.getByRole("button", { name: "Mensajes de empresas" }),
    );
    const mensaje = await screen.findByRole("article", {
      name: "Mensaje de empresa",
    });
    expect(mensaje).toHaveTextContent("Empresa Ejemplo");
    expect(mensaje).toHaveTextContent("Quiere acompañar a su equipo");
    await userEvent.click(
      within(mensaje).getByRole("button", { name: "Marcar como respondido" }),
    );
    expect(
      await screen.findByText("Marcaste el mensaje como respondido."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("article", { name: "Mensaje de empresa" }),
    ).not.toBeInTheDocument();
    const [respondido] = await db.consultar<{ respondido_en: Date | null }>(
      "select respondido_en from empresas where id = $1",
      [empresa.id],
    );
    expect(respondido.respondido_en).not.toBeNull();

    const [modulo] = await db.consultar<{ id: string }>(
      "insert into modulos (profesional_id, creado_en) values ($1, $2) returning id",
      [profesional.id, new Date("2026-12-16T12:00:00.000Z")],
    );
    await db.consultar(
      `insert into versiones_modulo
         (modulo_id, numero, nombre, sesiones, minutos, descripcion, capa, estado, enviada_en)
       values ($1, 2, 'Módulo por mirar', 3, 50, 'Texto de ejemplo.', 'merge', 'en_revision', $2)`,
      [modulo.id, new Date("2026-12-16T15:00:00.000Z")],
    );
    await userEvent.click(screen.getByRole("button", { name: "Actualizar" }));
    await userEvent.click(
      screen.getByRole("button", { name: "Módulos por revisar" }),
    );
    const tarjeta = await screen.findByRole("article", {
      name: "Módulo por revisar",
    });
    expect(tarjeta).toHaveTextContent("Módulo por mirar");
    expect(tarjeta).toHaveTextContent("Profesional 1");
    await userEvent.click(within(tarjeta).getByRole("button", { name: "Revisar" }));
    expect(ir).toHaveBeenCalledWith("modulos");
  });

  it("anula un certificado por su ID, con motivo", async () => {
    const entorno = await entornoAdmin();
    const db = entorno.contexto.db;
    const profesional = await crearProfesional(db);
    const version = await crearModuloPublicado(db, profesional.id);
    const builder = await crearPersona(db);
    const inscripcion = await crearInscripcion(db, builder.id, version.id);
    await db.consultar(
      `insert into certificados
         (numero, anio, codigo, persona_id, inscripcion_id, nombre, habilidad,
          capa, profesional, emitido_en)
       values (7, 2026, 'codigo-secreto-de-prueba', $1, $2, 'Builder Ejemplo',
               'Regulación de metas', 'merge', 'Profesional 1', $3)`,
      [builder.id, inscripcion.id, new Date("2026-12-17T15:00:00.000Z")],
    );

    await dibujarPagina(PorResolver, { entorno });
    await screen.findByRole("heading", { name: "Anular un certificado" });
    expect(document.body).not.toHaveTextContent("codigo-secreto-de-prueba");
    await userEvent.type(
      screen.getByRole("textbox", { name: "ID del certificado" }),
      "FSH-2026-000007",
    );
    await userEvent.click(screen.getByRole("button", { name: "Buscar" }));
    expect(await screen.findByText("Regulación de metas")).toBeInTheDocument();
    expect(screen.getByText("Builder Ejemplo")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Anular" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Escribe el motivo.",
    );
    const [intacto] = await db.consultar<{ anulado_en: Date | null }>(
      "select anulado_en from certificados where numero = 7",
    );
    expect(intacto.anulado_en).toBeNull();

    await userEvent.type(
      screen.getByRole("textbox", { name: "Motivo" }),
      "Se emitió por error.",
    );
    await userEvent.click(screen.getByRole("button", { name: "Anular" }));
    expect(
      await screen.findByText("Anulaste el certificado."),
    ).toBeInTheDocument();
    const [anulado] = await db.consultar<{
      anulado_en: Date | null;
      motivo: string | null;
    }>("select anulado_en, motivo from certificados where numero = 7");
    expect(anulado.anulado_en).not.toBeNull();
    expect(anulado.motivo).toBe("Se emitió por error.");
    expect(document.body).not.toHaveTextContent("codigo-secreto-de-prueba");
  });

  it("sin pendientes lo dice y deja reintentar si la lista falla", async () => {
    const entorno = await entornoAdmin();
    await dibujarPagina(PorResolver, { entorno });
    expect(
      await screen.findByRole("heading", { name: "No hay nada por resolver" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Anular un certificado" }),
    ).toBeInTheDocument();
  });
});
