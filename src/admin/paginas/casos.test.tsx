import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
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
import { dibujarPagina } from "../../panel/prueba";
import Casos from "./casos";

const ADMIN: Identidad = {
  id: "00000000-0000-4000-8000-0000000000a1",
  correo: "admin@ejemplo.com",
  rol: "administracion",
};

const NOTA = "Nota privada del builder";
const MOTIVO = "Revisamos lo que pasó en la sesión.";

interface Disputa {
  entorno: Entorno;
  db: Db;
  casoId: string;
  builderId: string;
  profesionalId: string;
}

async function disputa(): Promise<Disputa> {
  const entorno = await crearEntorno({
    identidad: ADMIN,
    ahora: "2026-12-21T13:00:00.000Z",
  });
  const db = entorno.contexto.db;
  const profesional = await crearProfesional(db);
  const version = await crearModuloPublicado(db, profesional.id);
  const builder = await crearPersona(db, { nombre: "Builder Ejemplo" });
  const inscripcion = await crearInscripcion(db, builder.id, version.id);
  const sesion = await crearSesion(db, inscripcion, profesional.id, {
    inicia_en: new Date("2026-12-21T14:00:00.000Z"),
  });
  await crearPago(db, sesion);
  const suya = entorno.como({
    id: profesional.persona_id!,
    correo: profesional.correo,
    rol: "profesional",
    profesionalId: profesional.id,
  });
  entorno.avanzar(60 * 60 * 1000);
  expect(
    (await suya.pedir("POST", `/api/sesiones/${sesion.id}/iniciar`)).estado,
  ).toBe(200);
  const abierto = await entorno
    .como({
      id: builder.id,
      correo: builder.correo!,
      rol: "builder",
    })
    .pedir("POST", "/api/casos", {
      sesionId: sesion.id,
      motivo: "falla_tecnica",
      comentario: NOTA,
    });
  expect(abierto.estado).toBe(200);
  return {
    entorno,
    db,
    casoId: abierto.cuerpo.id as string,
    builderId: builder.id,
    profesionalId: profesional.persona_id!,
  };
}

async function avisos(db: Db) {
  return db.consultar<{ persona_id: string }>(
    "select persona_id from avisos where tipo = 'respuesta_reporte' order by persona_id",
  );
}

async function pago(db: Db) {
  const [fila] = await db.consultar<{ estado: string }>(
    "select estado from pagos",
  );
  return fila.estado;
}

describe("CP-N-01 · resolver una disputa", () => {
  it("muestra el motivo, la sesión y el pago, y exige una decisión con motivo", async () => {
    const caso = await disputa();
    await dibujarPagina(Casos, {
      entorno: caso.entorno,
      parametro: caso.casoId,
    });

    const ficha = await screen.findByRole("article", { name: "Reporte" });
    expect(ficha).toHaveTextContent("Falla técnica");
    expect(ficha).toHaveTextContent(NOTA);
    expect(ficha).toHaveTextContent("Módulo de ejemplo");
    expect(ficha).toHaveTextContent("Sesión 1 de 5");
    expect(ficha).toHaveTextContent("Builder Ejemplo");
    expect(ficha).toHaveTextContent("Profesional 1");
    expect(ficha).toHaveTextContent("150 Bs");
    expect(ficha).toHaveTextContent("Congelado");

    const decision = screen.getByRole("group", { name: "Decisión" });
    expect(
      within(decision).getByRole("radio", {
        name: "Liberar el pago a la profesional",
      }),
    ).toBeInTheDocument();
    expect(
      within(decision).getByRole("radio", {
        name: "Devolver el pago al builder",
      }),
    ).toBeInTheDocument();
    expect(
      within(decision).getByRole("radio", {
        name: "Reprogramar la sesión sin pagar de nuevo",
      }),
    ).toBeInTheDocument();
    expect(decision).toHaveTextContent("El pago se libera a la profesional.");
    expect(decision).toHaveTextContent("El pago vuelve al builder.");
    expect(decision).toHaveTextContent("El builder elige otra fecha.");
    expect(
      within(decision).queryByRole("radio", { name: /dividir/i }),
    ).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Resolver" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Elige una decisión",
    );
    expect(await pago(caso.db)).toBe("congelado");

    await userEvent.click(
      screen.getByRole("radio", { name: "Liberar el pago a la profesional" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Resolver" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Escribe el motivo");
    expect(await pago(caso.db)).toBe("congelado");
    expect(await avisos(caso.db)).toEqual([]);
  });

  it("liberar entrega el dinero a la profesional y avisa a las dos partes", async () => {
    const caso = await disputa();
    await dibujarPagina(Casos, {
      entorno: caso.entorno,
      parametro: caso.casoId,
    });
    await screen.findByRole("group", { name: "Decisión" });
    await userEvent.click(
      screen.getByRole("radio", { name: "Liberar el pago a la profesional" }),
    );
    await userEvent.type(
      screen.getByRole("textbox", { name: "Motivo de la decisión" }),
      MOTIVO,
    );
    await userEvent.click(screen.getByRole("button", { name: "Resolver" }));

    expect(await screen.findByText("Avisamos a los dos.")).toBeInTheDocument();
    expect(
      screen.getByText("El pago se libera a la profesional."),
    ).toBeInTheDocument();
    expect(await pago(caso.db)).toBe("liberado");
    const quienes = (await avisos(caso.db)).map((a) => a.persona_id).sort();
    expect(quienes).toEqual([caso.builderId, caso.profesionalId].sort());
  });

  it("devolver regresa el pago al builder y avisa a las dos partes", async () => {
    const caso = await disputa();
    await dibujarPagina(Casos, {
      entorno: caso.entorno,
      parametro: caso.casoId,
    });
    await screen.findByRole("group", { name: "Decisión" });
    await userEvent.click(
      screen.getByRole("radio", { name: "Devolver el pago al builder" }),
    );
    await userEvent.type(
      screen.getByRole("textbox", { name: "Motivo de la decisión" }),
      MOTIVO,
    );
    await userEvent.click(screen.getByRole("button", { name: "Resolver" }));

    expect(await screen.findByText("Avisamos a los dos.")).toBeInTheDocument();
    expect(screen.getByText("El pago vuelve al builder.")).toBeInTheDocument();
    expect(await pago(caso.db)).toBe("devuelto");
    expect(await avisos(caso.db)).toHaveLength(2);
  });

  it("reprogramar deja el pago protegido y avisa a las dos partes", async () => {
    const caso = await disputa();
    await dibujarPagina(Casos, {
      entorno: caso.entorno,
      parametro: caso.casoId,
    });
    await screen.findByRole("group", { name: "Decisión" });
    await userEvent.click(
      screen.getByRole("radio", {
        name: "Reprogramar la sesión sin pagar de nuevo",
      }),
    );
    await userEvent.type(
      screen.getByRole("textbox", { name: "Motivo de la decisión" }),
      MOTIVO,
    );
    await userEvent.click(screen.getByRole("button", { name: "Resolver" }));

    expect(await screen.findByText("Avisamos a los dos.")).toBeInTheDocument();
    expect(screen.getByText("El builder elige otra fecha.")).toBeInTheDocument();
    expect(await pago(caso.db)).toBe("protegido");
    expect(await avisos(caso.db)).toHaveLength(2);
  });
});
