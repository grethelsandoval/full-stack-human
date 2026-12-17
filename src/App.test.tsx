import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import paginaHtml from "../index.html?raw";
import App from "./App";

describe("página principal", () => {
  it("CP-P-01: no usa palabras de cripto y dice «sesiones individuales»", () => {
    const { container } = render(<App />);
    // Incluye las respuestas cerradas, los textos alternativos y los enlaces.
    const todo = container.innerHTML + paginaHtml;
    expect(todo).not.toMatch(
      /usdc|escrow|wallet|billetera|blockchain|web3|cripto|stellar|testnet|red de prueba|1 a 1/i,
    );
    expect(todo).toMatch(/sesiones individuales/i);
    expect(container).toHaveTextContent(/bolivianos o pesos argentinos/);
    expect(container).toHaveTextContent(/Precio: en evaluación/);
    expect(todo).not.toMatch(/USD|dólar/i);
  });

  it("muestra el título, los botones y el aviso del check aprobados", () => {
    render(<App />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Tu código compila. ¿Tu comunicación también?",
    );
    for (const boton of screen.getAllByRole("link", {
      name: "Haz tu Human Stack Check gratis",
    }))
      expect(boton).toHaveAttribute("href", "/app");
    expect(
      screen.getByText(
        "El Human Stack Check es una evaluación rápida creada por Full Stack Human. No es el BESSI ni un diagnóstico: solo te orienta sobre por dónde empezar.",
      ),
    ).toBeVisible();
  });

  it("muestra las secciones en el orden aprobado", () => {
    render(<App />);
    expect(
      screen
        .getAllByRole("heading", { level: 2 })
        .map((titulo) => titulo.textContent),
    ).toEqual([
      "¿Te ha pasado?",
      "Cómo funciona",
      "La misma habilidad no se entrena igual en dos personas",
      "Tu stack humano tiene 5 capas",
      "Empieza con uno de estos módulos",
      "¿Qué significa entrenar tus emociones?",
      "Profesionales en psicología",
      "Pago protegido",
      "Preguntas frecuentes",
      "¿Tu empresa o comunidad quiere entrenar a su equipo?",
      "Empieza por saber dónde estás",
    ]);
  });

  it("no ofrece lo que todavía no existe", () => {
    const { container } = render(<App />);
    expect(container.innerHTML).not.toMatch(
      /acompañamiento emocional|whatsapp|por definir/i,
    );
  });

  it("cada enlace interno lleva a una sección que existe", () => {
    render(<App />);
    const internos = screen
      .getAllByRole("link")
      .map((enlace) => enlace.getAttribute("href")!)
      .filter((href) => href.startsWith("#"));
    expect(internos).toEqual(
      expect.arrayContaining([
        "#camino",
        "#modulos",
        "#preguntas",
        "#empresas",
      ]),
    );
    for (const href of internos)
      expect(document.getElementById(href.slice(1)), href).not.toBeNull();
  });

  it("el menú del celular se cierra al elegir", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Abrir menú" }));
    expect(screen.getByRole("button", { name: "Cerrar menú" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    await user.click(
      within(
        screen.getByRole("navigation", { name: "Navegación móvil" }),
      ).getByRole("link", { name: "Módulos" }),
    );
    expect(
      screen.queryByRole("navigation", { name: "Navegación móvil" }),
    ).toBeNull();
    expect(screen.getByRole("button", { name: "Abrir menú" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });

  it("muestra los tres módulos con sus sesiones y minutos, y lleva al catálogo", () => {
    render(<App />);
    const modulos = screen.getAllByRole("article");
    expect(
      modulos.map((m) => within(m).getByRole("heading").textContent),
    ).toEqual([
      "Regulación de metas",
      "Habilidad para el trabajo en equipo",
      "Manejo del enfado",
    ]);
    for (const modulo of modulos) {
      expect(modulo).toHaveTextContent("5 sesiones de 45 minutos");
      expect(
        within(modulo).getByRole("link", { name: /^Ver módulo/ }),
      ).toHaveAttribute("href", "/app#/modulos");
    }
  });

  it("las preguntas se abren y se cierran con teclado", async () => {
    const user = userEvent.setup();
    render(<App />);
    const pregunta = screen.getByRole("button", {
      name: "¿Los módulos son terapia?",
    });
    const respuesta = screen.getByText(
      "No. Cada módulo entrena una habilidad.",
    );
    expect(respuesta).not.toBeVisible();

    while (document.activeElement !== pregunta) {
      await user.tab();
      expect(document.body).not.toHaveFocus();
    }
    await user.keyboard("{Enter}");
    expect(pregunta).toHaveAttribute("aria-expanded", "true");
    expect(pregunta).toHaveAttribute("aria-controls", respuesta.id);
    expect(respuesta).toBeVisible();

    await user.keyboard(" ");
    expect(pregunta).toHaveAttribute("aria-expanded", "false");
    expect(respuesta).not.toBeVisible();
  });

  it("cada imagen reserva su espacio y tiene texto alternativo", () => {
    render(<App />);
    const imagenes = screen.getAllByRole("img");
    expect(imagenes).toHaveLength(17);
    for (const imagen of imagenes) {
      expect(imagen).toHaveAttribute("width");
      expect(imagen).toHaveAttribute("height");
      expect(imagen).toHaveAccessibleName();
    }
  });
});
