import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { crearEntorno, type Entorno } from "../../../pruebas/entorno.ts";
import { crearProfesional } from "../../../pruebas/semillas.ts";
import type { Db } from "../../../servidor/comun/db.ts";
import type { Identidad } from "../../../servidor/comun/tipos.ts";
import { dibujarPagina } from "../../panel/prueba";
import Modulos from "./modulos";

const ADMIN: Identidad = {
  id: "00000000-0000-4000-8000-0000000000a1",
  correo: "admin@ejemplo.com",
  rol: "administracion",
};

let entorno: Entorno;
let db: Db;
let profesionalId: string;

/** Un módulo nuevo que la profesional envió a revisión. */
async function enviarModulo(nombre = "Módulo de ejemplo") {
  const [modulo] = await db.consultar<{ id: string }>(
    "insert into modulos (profesional_id, creado_en) values ($1, $2) returning id",
    [profesionalId, new Date("2026-12-16T12:00:00Z")],
  );
  const [version] = await db.consultar<{ id: string; modulo_id: string }>(
    `insert into versiones_modulo
       (modulo_id, numero, nombre, sesiones, minutos, descripcion, pautas,
        capa, estado, enviada_en)
     values ($1, 1, $2, 3, 60, 'Descripción corta de ejemplo para el catálogo.',
             $3, 'merge', 'en_revision', $4)
     returning id, modulo_id`,
    [
      modulo.id,
      nombre,
      "Sesión 1. Reconocer la meta.\nSesión 2. Revisar el avance.",
      new Date("2026-12-16T15:00:00Z"),
    ],
  );
  return version;
}

const estadoDe = async (id: string) =>
  (
    await db.consultar<{ estado: string; comentario: string | null }>(
      "select estado, comentario from versiones_modulo where id = $1",
      [id],
    )
  )[0];

beforeEach(async () => {
  entorno = await crearEntorno({ identidad: ADMIN });
  db = entorno.contexto.db;
  profesionalId = (await crearProfesional(db, { nombre: "Profesional 1" })).id;
});

describe("Módulos por revisar", () => {
  it("CP-N-13: muestra todo el contenido, la capa no se cambia y al publicar llega al catálogo", async () => {
    const version = await enviarModulo();
    await dibujarPagina(Modulos, { entorno });

    const tarjeta = await screen.findByRole("article", {
      name: "Módulo de ejemplo",
    });
    expect(tarjeta).toHaveTextContent("En revisión");
    expect(tarjeta).toHaveTextContent("De Profesional 1");
    expect(tarjeta).toHaveTextContent(
      "Descripción corta de ejemplo para el catálogo.",
    );
    expect(tarjeta).toHaveTextContent("Capa Merge");
    expect(tarjeta).toHaveTextContent("3 sesiones");
    expect(tarjeta).toHaveTextContent("60 minutos cada una");
    expect(tarjeta).toHaveTextContent("Sesión 1. Reconocer la meta.");
    expect(tarjeta).toHaveTextContent("Sesión 2. Revisar el avance.");
    expect(tarjeta).toHaveTextContent(
      "La capa la eligió la profesional. Aquí no se cambia.",
    );
    // Nada en la tarjeta permite editar el módulo.
    expect(within(tarjeta).queryByRole("combobox")).toBeNull();
    expect(within(tarjeta).queryByRole("radio")).toBeNull();
    expect(within(tarjeta).queryByRole("textbox")).toBeNull();

    await userEvent.click(
      within(tarjeta).getByRole("button", { name: "Publicar" }),
    );
    expect(
      await screen.findByText("Publicaste «Módulo de ejemplo»."),
    ).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Ya está en el catálogo, en la capa Merge.",
    );
    expect(
      await screen.findByRole("heading", {
        name: "No quedan módulos por revisar",
      }),
    ).toBeInTheDocument();

    expect((await estadoDe(version.id)).estado).toBe("publicada");
    const catalogo = await entorno.como(null).pedir("GET", "/api/catalogo");
    expect(catalogo.cuerpo).toMatchObject([
      { id: version.modulo_id, capa: "merge", nombre: "Módulo de ejemplo" },
    ]);
  });

  it("CP-N-14: devolver pide un comentario, no publica y la profesional puede enviarlo otra vez", async () => {
    const version = await enviarModulo();
    await dibujarPagina(Modulos, { entorno });
    const tarjeta = await screen.findByRole("article", {
      name: "Módulo de ejemplo",
    });
    await userEvent.click(
      within(tarjeta).getByRole("button", { name: "Devolver con comentarios" }),
    );
    const dialogo = screen.getByRole("dialog", { name: "¿Qué debe corregir?" });
    await userEvent.click(
      within(dialogo).getByRole("button", { name: "Devolver" }),
    );
    expect(within(dialogo).getByRole("alert")).toHaveTextContent(
      "Escribe qué debe corregir.",
    );
    expect((await estadoDe(version.id)).estado).toBe("en_revision");

    await userEvent.type(
      within(dialogo).getByLabelText("Tu comentario para la profesional"),
      "Falta la pauta de la sesión 3.",
    );
    await userEvent.click(
      within(dialogo).getByRole("button", { name: "Devolver" }),
    );
    expect(
      await screen.findByText("Devolviste el módulo con tu comentario."),
    ).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      "No se publicó. Profesional 1 puede corregirlo y enviarlo otra vez.",
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(await estadoDe(version.id)).toEqual({
      estado: "devuelta",
      comentario: "Falta la pauta de la sesión 3.",
    });
    expect(
      (await entorno.como(null).pedir("GET", "/api/catalogo")).cuerpo,
    ).toEqual([]);

    // La profesional lo corrige y lo envía otra vez: vuelve a la lista.
    await db.consultar(
      "update versiones_modulo set estado = 'en_revision' where id = $1",
      [version.id],
    );
    await userEvent.click(screen.getByRole("button", { name: "Actualizar" }));
    expect(
      await screen.findByRole("article", { name: "Módulo de ejemplo" }),
    ).toBeInTheDocument();
  });

  it("cancelar no devuelve nada", async () => {
    const version = await enviarModulo();
    await dibujarPagina(Modulos, { entorno });
    await userEvent.click(
      await screen.findByRole("button", { name: "Devolver con comentarios" }),
    );
    await userEvent.type(
      screen.getByLabelText("Tu comentario para la profesional"),
      "Algo",
    );
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect((await estadoDe(version.id)).estado).toBe("en_revision");
  });

  it("si otra persona ya lo decidió, avisa y actualiza la lista", async () => {
    const version = await enviarModulo();
    await dibujarPagina(Modulos, { entorno });
    const publicar = await screen.findByRole("button", { name: "Publicar" });
    await entorno
      .como({ ...ADMIN, id: "00000000-0000-4000-8000-0000000000a2" })
      .pedir("POST", `/api/admin/modulos/versiones/${version.id}/devolver`, {
        comentario: "Ya lo vi yo.",
      });
    await userEvent.click(publicar);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Otra persona de administración ya revisó este módulo.",
    );
    expect(
      await screen.findByRole("heading", {
        name: "No quedan módulos por revisar",
      }),
    ).toBeInTheDocument();
    expect((await estadoDe(version.id)).estado).toBe("devuelta");
  });

  it("sin pendientes lo dice", async () => {
    await dibujarPagina(Modulos, { entorno });
    expect(
      await screen.findByRole("heading", {
        name: "No quedan módulos por revisar",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Cuando una profesional envíe uno, aparece aquí."),
    ).toBeInTheDocument();
  });

  it("si no puede cargar, muestra el error y deja reintentar", async () => {
    await enviarModulo();
    // Sin sesión, el servidor no responde la lista.
    await dibujarPagina(Modulos, {
      entorno: entorno.como(null),
      sesion: { correo: ADMIN.correo, rol: "administracion" },
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Inicia sesión para continuar.",
    );
    expect(
      screen.getByRole("button", { name: "Reintentar" }),
    ).toBeInTheDocument();
  });
});
