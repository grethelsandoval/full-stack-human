import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { EnlacePruebas } from "./enlace";
import { PaginaPruebas, type AlAbrir } from "./pruebas";

const SECRETO = "secreto-de-prueba-que-no-se-muestra";
const CODIGO = "00000000-0000-4000-8000-0000000000b1";

const INVENTADOS = [
  {
    id: "bessi",
    preguntas: [
      { id: "b1", texto: "Pregunta inventada de la primera prueba" },
    ],
    opciones: [
      { id: "si", texto: "Opción inventada sí" },
      { id: "no", texto: "Opción inventada no" },
    ],
  },
  {
    id: "bigfive",
    preguntas: [{ id: "f1", texto: "Pregunta inventada de la segunda prueba" }],
    opciones: [
      { id: "a", texto: "Opción inventada A" },
      { id: "b", texto: "Opción inventada B" },
    ],
  },
];

const BIENVENIDA = {
  estado: "bienvenida" as const,
  venceEn: "2026-12-18T12:00:00.000Z",
  instrumentos: INVENTADOS,
};

function puertaQueAbre(respuesta: AlAbrir) {
  return {
    abrir: vi.fn(async () => respuesta),
    responder: vi.fn(async () => ({ estado: "terminado" as const })),
  };
}

describe("pruebas por enlace", () => {
  it("CP-Q-08 · la pantalla final no muestra ningún resultado", async () => {
    const user = userEvent.setup();
    const puerta = puertaQueAbre(BIENVENIDA);
    render(<PaginaPruebas enlace={SECRETO} puerta={puerta} />);

    expect(
      await screen.findByRole("heading", {
        name: "Dos pruebas para tu primera sesión",
      }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Pregunta inventada/)).toBeNull();
    expect(document.body).not.toHaveTextContent(SECRETO);

    await user.click(screen.getByRole("button", { name: "Empezar" }));
    expect(
      screen.getByRole("group", {
        name: "Pregunta inventada de la primera prueba",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("Prueba 1 de 2 · BESSI")).toBeInTheDocument();
    expect(screen.getByText("Pregunta 1 de 1")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Siguiente" })).toBeDisabled();

    await user.click(screen.getByRole("radio", { name: "Opción inventada sí" }));
    await user.click(screen.getByRole("button", { name: "Siguiente" }));
    expect(
      screen.getByRole("group", {
        name: "Pregunta inventada de la segunda prueba",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("Prueba 2 de 2 · Big Five")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Anterior" }));
    expect(
      screen.getByRole("radio", { name: "Opción inventada sí" }),
    ).toBeChecked();

    await user.click(screen.getByRole("button", { name: "Siguiente" }));
    await user.click(screen.getByRole("radio", { name: "Opción inventada A" }));
    await user.click(screen.getByRole("button", { name: "Siguiente" }));

    expect(
      await screen.findByRole("heading", {
        name: "Listo, terminaste las dos pruebas",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/te da la devolución en tus sesiones/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/solo «Completado» y la fecha/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Pregunta inventada/)).toBeNull();
    expect(screen.queryByText(/Opción inventada/)).toBeNull();
    expect(document.body).not.toHaveTextContent(
      /puntaje|percentil|informe|interpretaci[oó]n/i,
    );
    expect(document.body).not.toHaveTextContent(SECRETO);
    expect(puerta.responder).toHaveBeenCalledWith(SECRETO, {
      bessi: { b1: "si" },
      bigfive: { f1: "a" },
    });
  });

  it.each([
    [
      "vencido",
      {
        estado: "vencido" as const,
        mensaje:
          "Pide uno nuevo a tu profesional. Puedes hacerlo en el chat de tu sesión.",
      },
      "Este enlace ya venció",
    ],
    [
      "usado",
      {
        estado: "usado" as const,
        mensaje:
          "Se usa una sola vez y no muestra tus respuestas. Si necesitas responder de nuevo, pide otro enlace a tu profesional.",
      },
      "Ya respondiste con este enlace",
    ],
    [
      "no válido",
      {
        estado: "no_valido" as const,
        mensaje:
          "Pide uno nuevo a tu profesional. Puedes hacerlo en el chat de tu sesión.",
      },
      "Este enlace no es válido",
    ],
  ])("un enlace %s no muestra preguntas y pide uno nuevo", async (_caso, respuesta, titulo) => {
    render(
      <PaginaPruebas enlace={SECRETO} puerta={puertaQueAbre(respuesta)} />,
    );
    expect(
      await screen.findByRole("heading", { name: titulo }),
    ).toBeInTheDocument();
    expect(screen.getByText(respuesta.mensaje)).toBeInTheDocument();
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.queryByText(/Pregunta inventada/)).toBeNull();
    expect(document.body).not.toHaveTextContent(SECRETO);
  });

  it("si no puede abrir el enlace, avisa y deja reintentar", async () => {
    const user = userEvent.setup();
    const abrir = vi
      .fn()
      .mockRejectedValueOnce(new Error("No pudimos abrir el enlace."))
      .mockResolvedValueOnce(BIENVENIDA);
    render(
      <PaginaPruebas
        enlace={SECRETO}
        puerta={{ abrir, responder: vi.fn() }}
      />,
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No pudimos abrir el enlace.",
    );
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(
      await screen.findByRole("heading", {
        name: "Dos pruebas para tu primera sesión",
      }),
    ).toBeInTheDocument();
    expect(abrir).toHaveBeenCalledTimes(2);
  });
});

describe("crear enlace de pruebas", () => {
  it("sin instrumentos, Crear enlace está desactivado y dice por qué", () => {
    render(<EnlacePruebas codigo={CODIGO} instrumentos={[]} />);
    const boton = screen.getByRole("button", {
      name: "Crear enlace de pruebas",
    });
    expect(boton).toBeDisabled();
    expect(boton).toHaveAccessibleDescription(/licencia/i);
  });

  it("muestra el enlace una sola vez y se puede copiar", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    const secreto = "a".repeat(43);
    const crear = vi.fn(async () => ({
      secreto,
      venceEn: "2026-12-18T12:00:00.000Z",
    }));
    render(
      <EnlacePruebas
        codigo={CODIGO}
        instrumentos={INVENTADOS}
        crear={crear}
      />,
    );
    await user.click(
      screen.getByRole("button", { name: "Crear enlace de pruebas" }),
    );
    const dialogo = await screen.findByRole("dialog", {
      name: "Enlace de pruebas",
    });
    expect(crear).toHaveBeenCalledWith(CODIGO);
    expect(within(dialogo).getByLabelText("Enlace personal")).toHaveValue(
      `${window.location.origin}/pruebas/${secreto}`,
    );
    expect(within(dialogo).getByText(/24 horas/)).toBeInTheDocument();
    expect(within(dialogo).getByText(/una sola vez/)).toBeInTheDocument();

    await user.click(
      within(dialogo).getByRole("button", { name: "Copiar enlace" }),
    );
    expect(writeText).toHaveBeenCalledWith(
      `${window.location.origin}/pruebas/${secreto}`,
    );
    expect(within(dialogo).getByRole("status")).toHaveTextContent(
      "Enlace copiado",
    );

    await user.click(
      within(dialogo).getByRole("button", { name: "Ver qué recibe" }),
    );
    expect(
      within(dialogo).getByRole("heading", {
        name: "Dos pruebas para tu primera sesión",
      }),
    ).toBeInTheDocument();
    expect(within(dialogo).queryByText(/Pregunta inventada/)).toBeNull();

    const cerrar = within(dialogo)
      .getAllByRole("button", { name: "Cerrar" })
      .find((boton) => boton.textContent?.trim() === "Cerrar");
    await user.click(cerrar!);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByDisplayValue(/pruebas\/a{43}/)).toBeNull();
  });
});
