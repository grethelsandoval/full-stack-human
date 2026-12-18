import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { crearEntorno, type Entorno } from "../../../pruebas/entorno.ts";
import {
  crearModuloPublicado,
  crearProfesional,
} from "../../../pruebas/semillas.ts";
import type { Db } from "../../../servidor/comun/db.ts";
import type { Identidad } from "../../../servidor/comun/tipos.ts";
import type { Profesional } from "../../../servidor/comun/tablas.ts";
import { dibujarPagina } from "../../panel/prueba";
import Modulos from "./modulos";

const ADMIN: Identidad = {
  id: "00000000-0000-4000-8000-0000000000a1",
  correo: "admin@ejemplo.com",
  rol: "administracion",
};

const MODULO = {
  nombre: "Regulación de metas",
  sesiones: "5",
  minutos: "45",
  capa: "Runtime",
  descripcion: "Ponerte metas claras y cumplirlas paso a paso.",
  pautas: "Sesión 1. Autodiagnóstico",
};

let entorno: Entorno;
let db: Db;
let profesional: Profesional;

beforeEach(async () => {
  const base = await crearEntorno();
  db = base.contexto.db;
  profesional = await crearProfesional(db, {
    nombre: "Profesional 1",
    foto: "profesionales/ejemplo.jpg",
    biografia: "Acompaña en sesiones individuales.",
    idiomas: ["Español", "Inglés"],
  });
  entorno = base.como({
    id: profesional.persona_id ?? "",
    correo: profesional.correo,
    rol: "profesional",
    profesionalId: profesional.id,
  });
});

const contarVersiones = async () =>
  (
    await db.consultar<{ n: number }>(
      "select count(*)::int as n from versiones_modulo",
    )
  )[0].n;

async function completar(datos: Partial<typeof MODULO> = {}) {
  const user = userEvent.setup();
  const valores = { ...MODULO, ...datos };
  await user.type(screen.getByLabelText("Nombre del módulo"), valores.nombre);
  await user.type(
    screen.getByLabelText("Número de sesiones"),
    valores.sesiones,
  );
  await user.type(screen.getByLabelText("Minutos por sesión"), valores.minutos);
  if (valores.capa)
    await user.click(screen.getByRole("radio", { name: valores.capa }));
  await user.type(
    screen.getByLabelText("Descripción corta"),
    valores.descripcion,
  );
  await user.type(screen.getByLabelText("Pautas del módulo"), valores.pautas);
  return user;
}

describe("Módulos de la profesional", () => {
  it("CP-M-08: crear un módulo lo deja en revisión y los alumnos lo ven al publicarse", async () => {
    const user = userEvent.setup();
    await dibujarPagina(Modulos, { entorno });

    expect(
      await screen.findByRole("heading", { name: "Crea tu primer módulo" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Crear un módulo" }));

    expect(
      screen.getByText("No escribas aquí notas sobre personas."),
    ).toBeInTheDocument();
    await completar();
    await user.click(
      screen.getByRole("button", { name: "Ver vista previa" }),
    );

    const previa = await screen.findByRole("region", {
      name: "Vista previa del módulo",
    });
    expect(previa).toHaveTextContent(
      "Vista previa: así lo verá un builder en el catálogo.",
    );
    expect(previa).toHaveTextContent(MODULO.nombre);
    expect(previa).toHaveTextContent(MODULO.descripcion);
    expect(previa).toHaveTextContent("Capa Runtime");
    expect(previa).toHaveTextContent("5 sesiones");
    expect(previa).toHaveTextContent("45 minutos cada una");
    expect(previa).toHaveTextContent("Individuales, por Google Meet");
    expect(previa).toHaveTextContent(MODULO.pautas);
    expect(previa).toHaveTextContent("Precio por sesión");
    expect(previa).toHaveTextContent("En evaluación");
    expect(previa).toHaveTextContent("Quién te acompaña");
    expect(previa).toHaveTextContent("Profesional 1");

    await user.click(
      within(previa).getByRole("button", { name: "Enviar a revisión" }),
    );

    const tarjeta = await screen.findByRole("article", {
      name: MODULO.nombre,
    });
    expect(tarjeta).toHaveTextContent("En revisión");
    expect(screen.getByRole("status")).toHaveTextContent("Enviaste tu módulo");

    expect(
      (await entorno.como(null).pedir("GET", "/api/catalogo")).cuerpo,
    ).toEqual([]);

    const [version] = await db.consultar<{ id: string }>(
      "select id from versiones_modulo",
    );
    expect(
      (
        await entorno
          .como(ADMIN)
          .pedir("POST", `/api/admin/modulos/versiones/${version.id}/publicar`)
      ).estado,
    ).toBe(200);
    expect(
      (await entorno.como(null).pedir("GET", "/api/catalogo")).cuerpo,
    ).toMatchObject([
      {
        nombre: MODULO.nombre,
        sesiones: 5,
        minutos: 45,
        capa: "runtime",
      },
    ]);
  });

  it("CP-M-09: con un campo vacío, sin capa o con 0 no se guarda y señala qué corregir", async () => {
    const user = userEvent.setup();
    await dibujarPagina(Modulos, { entorno });
    await user.click(
      await screen.findByRole("button", { name: "Crear un módulo" }),
    );
    await user.click(screen.getByRole("button", { name: "Enviar a revisión" }));

    expect(screen.getByText("No se guardó. Corrige los campos marcados.")).toBeInTheDocument();
    expect(screen.getByText("Escribe el nombre.")).toBeInTheDocument();
    expect(screen.getAllByText("Escribe 1 o más.")).toHaveLength(2);
    expect(screen.getByText("Elige una capa.")).toBeInTheDocument();
    expect(screen.getByText("Escribe la descripción corta.")).toBeInTheDocument();
    expect(screen.getByText("Escribe las pautas.")).toBeInTheDocument();
    expect(await contarVersiones()).toBe(0);

    await user.type(
      screen.getByLabelText("Nombre del módulo"),
      "Módulo de ejemplo",
    );
    await user.type(screen.getByLabelText("Número de sesiones"), "0");
    await user.type(screen.getByLabelText("Minutos por sesión"), "0");
    await user.type(
      screen.getByLabelText("Descripción corta"),
      "Descripción corta de ejemplo.",
    );
    await user.type(
      screen.getByLabelText("Pautas del módulo"),
      "Sesión 1. Ejemplo.",
    );
    await user.click(screen.getByRole("button", { name: "Enviar a revisión" }));
    expect(screen.getAllByText("Escribe 1 o más.")).toHaveLength(2);
    expect(screen.getByText("Elige una capa.")).toBeInTheDocument();
    expect(screen.queryByText("Escribe el nombre.")).toBeNull();
    expect(await contarVersiones()).toBe(0);

    await user.clear(screen.getByLabelText("Número de sesiones"));
    await user.type(screen.getByLabelText("Número de sesiones"), "3");
    await user.clear(screen.getByLabelText("Minutos por sesión"));
    await user.type(screen.getByLabelText("Minutos por sesión"), "60");
    await user.click(screen.getByRole("button", { name: "Enviar a revisión" }));
    expect(screen.getByText("Elige una capa.")).toBeInTheDocument();
    expect(screen.queryByText("Escribe 1 o más.")).toBeNull();
    expect(await contarVersiones()).toBe(0);

    await user.click(screen.getByRole("radio", { name: "Merge" }));
    await user.clear(screen.getByLabelText("Pautas del módulo"));
    await user.click(screen.getByRole("button", { name: "Enviar a revisión" }));
    expect(screen.getByText("Escribe las pautas.")).toBeInTheDocument();
    expect(screen.queryByText("Elige una capa.")).toBeNull();
    expect(await contarVersiones()).toBe(0);
  });

  it("guardar un borrador acepta los campos vacíos", async () => {
    const user = userEvent.setup();
    await dibujarPagina(Modulos, { entorno });
    await user.click(
      await screen.findByRole("button", { name: "Crear un módulo" }),
    );
    await user.click(screen.getByRole("button", { name: "Guardar borrador" }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Borrador guardado.",
    );
    const tarjeta = await screen.findByRole("article", {
      name: "Módulo sin nombre",
    });
    expect(tarjeta).toHaveTextContent("Borrador");
    expect(
      within(tarjeta).queryByRole("button", { name: "Crear versión nueva" }),
    ).toBeNull();
    const [fila] = await db.consultar<{
      estado: string;
      nombre: string;
      sesiones: number | null;
    }>("select estado, nombre, sesiones from versiones_modulo");
    expect(fila).toEqual({ estado: "borrador", nombre: "", sesiones: null });
  });

  it("CP-M-10: cambiar un módulo publicado crea una versión en revisión y la anterior sigue en el catálogo", async () => {
    const publicada = await crearModuloPublicado(db, profesional.id, {
      nombre: "Regulación de metas",
      sesiones: 5,
      minutos: 45,
      capa: "runtime",
      descripcion: "Ponerte metas claras y cumplirlas paso a paso.",
      pautas: "Sesión 1. Autodiagnóstico",
    });
    const user = userEvent.setup();
    await dibujarPagina(Modulos, { entorno });

    const tarjeta = await screen.findByRole("article", {
      name: "Regulación de metas",
    });
    expect(tarjeta).toHaveTextContent("Publicado");
    await user.click(
      within(tarjeta).getByRole("button", { name: "Crear versión nueva" }),
    );

    expect(
      await screen.findByRole("heading", { name: "Crea una versión nueva" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Nombre del módulo")).toHaveValue(
      "Regulación de metas",
    );
    expect(screen.getByLabelText("Número de sesiones")).toHaveValue("5");
    expect(screen.getByLabelText("Minutos por sesión")).toHaveValue("45");
    expect(screen.getByRole("radio", { name: "Runtime" })).toBeChecked();
    expect(screen.getByText(/sigue en el catálogo/)).toBeInTheDocument();

    await user.clear(screen.getByLabelText("Minutos por sesión"));
    await user.type(screen.getByLabelText("Minutos por sesión"), "60");
    await user.click(screen.getByRole("button", { name: "Enviar a revisión" }));

    const actualizada = await screen.findByRole("article", {
      name: "Regulación de metas",
    });
    expect(actualizada).toHaveTextContent("En revisión");
    expect(
      within(actualizada).queryByRole("button", {
        name: "Crear versión nueva",
      }),
    ).toBeNull();

    const [anterior] = await db.consultar<{
      estado: string;
      minutos: number;
      sesiones: number;
    }>(
      "select estado, minutos, sesiones from versiones_modulo where id = $1",
      [publicada.id],
    );
    expect(anterior).toEqual({
      estado: "publicada",
      minutos: 45,
      sesiones: 5,
    });
    expect(
      (await entorno.como(null).pedir("GET", "/api/catalogo")).cuerpo,
    ).toMatchObject([{ versionId: publicada.id, minutos: 45, sesiones: 5 }]);

    const [nueva] = await db.consultar<{ id: string }>(
      "select id from versiones_modulo where estado = 'en_revision'",
    );
    await entorno
      .como(ADMIN)
      .pedir("POST", `/api/admin/modulos/versiones/${nueva.id}/publicar`);
    expect(
      (await entorno.como(null).pedir("GET", "/api/catalogo")).cuerpo,
    ).toMatchObject([{ minutos: 60, sesiones: 5, numero: 2 }]);
    expect(
      (
        await db.consultar<{ estado: string; minutos: number }>(
          "select estado, minutos from versiones_modulo where id = $1",
          [publicada.id],
        )
      )[0],
    ).toEqual({ estado: "publicada", minutos: 45 });
  });

  it("un módulo devuelto muestra el comentario y se corrige", async () => {
    const [modulo] = await db.consultar<{ id: string }>(
      "insert into modulos (profesional_id, creado_en) values ($1, $2) returning id",
      [profesional.id, new Date("2026-12-16T12:00:00Z")],
    );
    await db.consultar(
      `insert into versiones_modulo
         (modulo_id, numero, nombre, sesiones, minutos, descripcion, pautas,
          capa, estado, comentario)
       values ($1, 1, 'Módulo de ejemplo', 3, 60,
               'Descripción corta de ejemplo.', 'Sesión 1. Ejemplo.',
               'merge', 'devuelta', $2)`,
      [modulo.id, "Falta la actividad de la sesión 2."],
    );
    const user = userEvent.setup();
    await dibujarPagina(Modulos, { entorno });

    const tarjeta = await screen.findByRole("article", {
      name: "Módulo de ejemplo",
    });
    expect(tarjeta).toHaveTextContent("Devuelto");
    expect(tarjeta).toHaveTextContent("Falta la actividad de la sesión 2.");
    expect(
      within(tarjeta).queryByRole("button", { name: "Crear versión nueva" }),
    ).toBeNull();
    await user.click(
      within(tarjeta).getByRole("button", { name: "Corregir mi módulo" }),
    );

    await user.type(
      screen.getByLabelText("Pautas del módulo"),
      "\nSesión 2. La actividad.",
    );
    await user.click(screen.getByRole("button", { name: "Enviar a revisión" }));

    const corregida = await screen.findByRole("article", {
      name: "Módulo de ejemplo",
    });
    expect(corregida).toHaveTextContent("En revisión");
    expect(
      (await entorno.como(null).pedir("GET", "/api/catalogo")).cuerpo,
    ).toEqual([]);
  });
});
