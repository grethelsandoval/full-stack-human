import { render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { crearPedir } from "../../../src/panel/usarDatos";
import type { Db } from "../../../servidor/comun/db.ts";
import {
  crearEntorno,
  profesional,
  type Entorno,
} from "../../pruebas/entorno.ts";
import { PaginaBuilders } from "./builders";
import { PaginaCarpeta } from "./carpeta";

const AHORA = "2026-12-17T15:00:00.000Z";
const ELLA = "00000000-0000-4000-8000-0000000000a1";
const OTRA = "00000000-0000-4000-8000-0000000000a2";
const SUYO = "00000000-0000-4000-8000-0000000000b1";
const AJENO = "00000000-0000-4000-8000-0000000000b2";
const NOTA_NUEVA_ID = "00000000-0000-4000-8000-0000000000c1";
const NOTA_VIEJA_ID = "00000000-0000-4000-8000-0000000000c2";
const NOTA_OTRA_ID = "00000000-0000-4000-8000-0000000000c3";
const SESION_NUEVA = "00000000-0000-4000-8000-0000000000d1";
const SESION_VIEJA = "00000000-0000-4000-8000-0000000000d2";
const SESION_OTRA = "00000000-0000-4000-8000-0000000000d3";
const TEXTO_NUEVA = "Segunda sesión. Avanzó el objetivo.";
const TEXTO_VIEJA = "Primera sesión. Respondió las dos pruebas.";
const TEXTO_OTRA = "Nota que solo ve la otra profesional.";

vi.mock("../../servidor/salida.ts", async (original) => {
  const real = await original<typeof import("../../servidor/salida.ts")>();
  return {
    ...real,
    pedirNombres: async (...args: [unknown, string, readonly string[]]) => {
      const codigos = args[2];
      return codigos.map((codigo) => ({
        codigo,
        nombre: codigo === SUYO ? "Builder Ejemplo" : "Builder Ejemplo 4",
      }));
    },
  };
});

let entorno: Entorno;
let db: Db;

beforeEach(async () => {
  document.title = "antes";
  entorno = await crearEntorno({
    ahora: AHORA,
    identidad: profesional(ELLA, "profesional1@ejemplo.com"),
  });
  db = entorno.contexto.db;
  return () => entorno.cerrar();
});

async function alta(id: string, correo: string) {
  await db.consultar(
    `insert into profesionales (id, correo, estado) values ($1, $2, 'activa')`,
    [id, correo],
  );
}

async function asignar(codigo: string, profesionalId: string, desde: string) {
  await db.consultar(
    `insert into asignaciones (codigo, profesional_id, desde) values ($1, $2, $3)`,
    [codigo, profesionalId, new Date(desde)],
  );
}

async function nota(
  id: string,
  codigo: string,
  profesionalId: string,
  sesionId: string,
  texto: string,
  en: string,
) {
  await db.consultar(
    `insert into notas (id, codigo, profesional_id, sesion_id, creada_en)
     values ($1, $2, $3, $4, $5)`,
    [id, codigo, profesionalId, sesionId, new Date(en)],
  );
  await db.consultar(
    `insert into versiones_nota (nota_id, numero, texto, creada_en)
     values ($1, 1, $2, $3)`,
    [id, texto, new Date(en)],
  );
}

function pedir() {
  return crearPedir(entorno.atender, "https://pacientes.ejemplo.com");
}

describe("carpeta del paciente", () => {
  it("CP-Q-09 · Carpeta del paciente", async () => {
    await alta(ELLA, "profesional1@ejemplo.com");
    await asignar(SUYO, ELLA, "2026-12-01T12:00:00Z");
    await db.consultar(
      `insert into checks (codigo, version, respuestas, resultado, completado_en)
       values ($1, 'hsc-v1', $2, $3, $4)`,
      [
        SUYO,
        [1, 1, 1, 1, 1, 1, 1, 1, 2, 1],
        { runtime: 8, api: 8, merge: 8, firewall: 3, fork: 8 },
        new Date("2026-12-02T12:00:00Z"),
      ],
    );
    await db.consultar(
      `insert into pruebas (codigo, prueba, estado, completada_en) values
         ($1, 'bessi', 'completado', $2),
         ($1, 'bigfive', 'pendiente', null)`,
      [SUYO, new Date("2026-12-03T12:00:00Z")],
    );
    await nota(
      NOTA_VIEJA_ID,
      SUYO,
      ELLA,
      SESION_VIEJA,
      TEXTO_VIEJA,
      "2026-12-01T12:00:00Z",
    );
    await nota(
      NOTA_NUEVA_ID,
      SUYO,
      ELLA,
      SESION_NUEVA,
      TEXTO_NUEVA,
      "2026-12-10T12:00:00Z",
    );

    render(
      <PaginaCarpeta codigo={SUYO} navegar={vi.fn()} pedir={pedir()} />,
    );

    expect(
      await screen.findByRole("heading", { level: 1, name: "Builder Ejemplo" }),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(document.title).toBe("Builder Ejemplo · Full Stack Human"),
    );
    expect(document.title).not.toContain(SUYO);
    expect(screen.queryByText(SUYO)).not.toBeInTheDocument();

    const check = screen.getByRole("region", { name: "Human Stack Check" });
    expect(check).toHaveTextContent("Completado");
    expect(check).toHaveTextContent("Capa sugerida");
    expect(check).toHaveTextContent("Firewall");

    expect(screen.getByRole("region", { name: "BESSI" })).toHaveTextContent(
      "Resultados disponibles pronto",
    );
    const bigFive = screen.getByRole("region", { name: "Big Five" });
    expect(bigFive).toHaveTextContent("Pendiente");
    expect(bigFive).toHaveTextContent("Se responde en la primera sesión.");

    const notas = within(screen.getByRole("list", { name: "Mis notas" })).getAllByRole(
      "listitem",
    );
    expect(notas[0]).toHaveTextContent(TEXTO_NUEVA);
    expect(notas[1]).toHaveTextContent(TEXTO_VIEJA);
    expect(
      screen.queryByText(/otra profesional/i),
    ).not.toBeInTheDocument();
  });

  it("con dos profesionales avisa y cada una ve solo sus notas", async () => {
    await alta(ELLA, "profesional1@ejemplo.com");
    await alta(OTRA, "profesional2@ejemplo.com");
    await asignar(SUYO, ELLA, "2026-12-01T12:00:00Z");
    await asignar(SUYO, OTRA, "2026-12-06T12:00:00Z");
    await nota(
      NOTA_NUEVA_ID,
      SUYO,
      ELLA,
      SESION_NUEVA,
      TEXTO_NUEVA,
      "2026-12-10T12:00:00Z",
    );
    await nota(
      NOTA_OTRA_ID,
      SUYO,
      OTRA,
      SESION_OTRA,
      TEXTO_OTRA,
      "2026-12-11T12:00:00Z",
    );

    render(
      <PaginaCarpeta codigo={SUYO} navegar={vi.fn()} pedir={pedir()} />,
    );

    expect(
      await screen.findByText(
        "Este builder también toma un módulo con otra profesional. Las dos ven el check y las pruebas. Cada una ve solo sus propias notas.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(TEXTO_NUEVA)).toBeInTheDocument();
    expect(screen.queryByText(TEXTO_OTRA)).not.toBeInTheDocument();
    expect(document.title).not.toContain(SUYO);
  });

  it("la lista dice que solo ve a quienes reservaron con ella", async () => {
    await alta(ELLA, "profesional1@ejemplo.com");
    await alta(OTRA, "profesional2@ejemplo.com");
    await asignar(SUYO, ELLA, "2026-12-01T12:00:00Z");
    await asignar(AJENO, OTRA, "2026-12-02T12:00:00Z");
    await db.consultar(
      `insert into pruebas (codigo, prueba, estado, completada_en) values
         ($1, 'bessi', 'completado', $2),
         ($1, 'bigfive', 'completado', $2)`,
      [SUYO, new Date("2026-12-03T12:00:00Z")],
    );

    render(<PaginaBuilders navegar={vi.fn()} pedir={pedir()} />);

    expect(
      screen.getByRole("heading", { level: 1, name: "Mis builders" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Solo ves a quienes reservaron contigo."),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("heading", { level: 2, name: "Builder Ejemplo" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Pruebas completas")).toBeInTheDocument();
    expect(screen.queryByText("Builder Ejemplo 4")).not.toBeInTheDocument();
    expect(screen.queryByText(SUYO)).not.toBeInTheDocument();
    expect(screen.queryByText(AJENO)).not.toBeInTheDocument();
    expect(document.title).not.toContain(SUYO);
    expect(document.title).not.toContain(AJENO);
  });
});
