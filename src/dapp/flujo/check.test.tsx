import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  ANA,
  BRUNO,
  WALLET,
  button,
  openApp,
  responses,
  seedAccount,
  setModule,
  type User,
} from "./preparar";
import {
  QUESTIONS,
  SCALE,
  buildResult,
  loadCheck,
  loadDraft,
  lowestLayers,
  scoreResponses,
} from "../humanStackCheck";
import { saveName } from "../profile";
import { CheckQuestions, CheckResultView } from "../screens/Check";

describe("2 · Cuestionario", () => {
  async function answer(user: User, count: number, option = /Muchas veces/) {
    for (let i = 0; i < count; i++) {
      await user.click(screen.getByRole("radio", { name: option }));
      await user.click(button(/Siguiente|Ver mi resultado/));
    }
  }

  it("CP-B-03: no avanza sin responder y al volver conserva la respuesta", async () => {
    saveName(ANA, "Ana Rojas");
    const user = openApp("#/check/preguntas");
    expect(button("Siguiente")).toBeDisabled();
    await answer(user, 1);
    expect(screen.getByText("Pregunta 2")).toBeInTheDocument();
    expect(button("Siguiente")).toBeDisabled();
    await user.click(button("Volver"));
    expect(screen.getByRole("radio", { name: /Muchas veces/ })).toBeChecked();
  });

  it("CP-B-01: al recargar a la mitad conserva las respuestas", async () => {
    saveName(ANA, "Ana Rojas");
    const user = openApp("#/check/preguntas");
    await answer(user, 4);
    cleanup();
    openApp("#/check/preguntas");
    expect(screen.getByText("Pregunta 5")).toBeInTheDocument();
  });

  it("CP-B-01: al volver ofrece continuar el check en progreso", async () => {
    saveName(ANA, "Ana Rojas");
    let user = openApp("#/check/preguntas");
    await answer(user, 4);
    expect(screen.getByRole("status")).toHaveTextContent("Guardado");
    cleanup();
    user = openApp("#/");
    expect(
      screen.getByRole("heading", {
        name: "Tienes un check en progreso (4/10)",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Te faltan 6 preguntas/)).toBeInTheDocument();
    await user.click(button("Continuar"));
    expect(screen.getByText("Pregunta 5")).toBeInTheDocument();
    await user.click(button("Volver"));
    expect(screen.getByRole("radio", { name: /Muchas veces/ })).toBeChecked();
  });

  it("CP-B-01: «Empezar de nuevo» borra las respuestas guardadas", async () => {
    saveName(ANA, "Ana Rojas");
    let user = openApp("#/check/preguntas");
    await answer(user, 4);
    cleanup();
    user = openApp("#/check");
    await user.click(button("Empezar de nuevo"));
    expect(screen.getByText("Pregunta 1")).toBeInTheDocument();
    expect(
      screen.getByRole("radio", { name: /Muchas veces/ }),
    ).not.toBeChecked();
    cleanup();
    openApp("#/check");
    expect(
      screen.queryByRole("heading", { name: /check en progreso/ }),
    ).toBeNull();
  });

  it("CP-B-01: el borrador es de una sola cuenta y se borra al terminar", async () => {
    saveName(ANA, "Ana Rojas");
    let user = openApp("#/check/preguntas");
    await answer(user, 4);
    expect(loadDraft(ANA)?.responses).toHaveLength(4);
    expect(loadDraft(BRUNO)).toBeNull();
    cleanup();
    user = openApp("#/check/preguntas");
    await answer(user, 6);
    expect(
      screen.getByRole("heading", { name: "Tu Human Stack, en 5 capas." }),
    ).toBeInTheDocument();
    expect(loadDraft(ANA)).toBeNull();
    expect(loadCheck(ANA)?.responses).toHaveLength(10);
  });

  it("CP-B-02: el resultado muestra las 5 capas con su nombre BESSI", () => {
    seedAccount();
    openApp("#/check/resultado");
    const rows = within(
      screen.getByRole("list", { name: "Resultado por capa" }),
    ).getAllByRole("listitem");
    expect(rows.map((row) => row.querySelector("p")?.textContent)).toEqual([
      "Runtime (Autogestión)",
      "API (Participación social)",
      "Merge (Cooperación)",
      "Firewall (Resiliencia emocional)",
      "Fork (Innovación)",
    ]);
  });

  it("CP-B-02: el resultado muestra el aviso nuevo (R-B-02)", () => {
    seedAccount();
    openApp("#/check/resultado");
    expect(document.body).toHaveTextContent(
      "El Human Stack Check es una evaluación rápida creada por Full Stack Human",
    );
  });

  it("CP-B-02: el aviso del resultado no muestra la etiqueta de revisión legal", () => {
    seedAccount();
    openApp("#/check/resultado");
    expect(document.body).toHaveTextContent(
      "Orientación, no diagnóstico. Tu resultado se guarda en un sitio privado, aparte de esta app. Lo ve solo quien te acompaña.",
    );
    expect(document.body).not.toHaveTextContent(/REVISIÓN LEGAL/i);
  });

  it("CP-B-02: los módulos sugeridos dicen sus sesiones, sin «1 a 1»", () => {
    seedAccount();
    setModule({ sessions: 4 });
    openApp("#/check/resultado");
    expect(
      screen.getByText("4 sesiones individuales · en vivo"),
    ).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/1 a 1|~5 sesiones/);
  });

  it("CP-B-04: puede dejar el check para después y retomarlo desde el panel", async () => {
    saveName(ANA, "Ana Rojas");
    const user = openApp();
    await user.click(button("Hacerlo más tarde"));
    expect(
      screen.getByRole("heading", { name: "Hola, Ana" }),
    ).toBeInTheDocument();
    await user.click(button("Haz el Human Stack Check"));
    expect(
      screen.getByRole("heading", { name: /¿Cómo sueles responder/ }),
    ).toBeInTheDocument();
  });

  it("CP-B-05: repetir el check reemplaza el resultado anterior", async () => {
    seedAccount();
    const user = openApp("#/perfil");
    await user.click(button("Repetir el Human Stack Check"));
    await user.click(button("Haz el Human Stack Check"));
    await answer(user, 10, /Casi siempre/);
    expect(
      screen.getByRole("heading", { name: "Tu Human Stack, en 5 capas." }),
    ).toBeInTheDocument();
    expect(loadCheck(ANA)?.scores).toEqual({
      runtime: 10,
      api: 10,
      merge: 10,
      firewall: 10,
      fork: 10,
    });
  });
});

describe("Human Stack Check V1", () => {
  it("keeps the 10 questions in the specified order and dimensions", () => {
    expect(QUESTIONS).toHaveLength(10);
    expect(QUESTIONS.map((q) => q.dimension)).toEqual([
      "runtime",
      "runtime",
      "api",
      "api",
      "merge",
      "merge",
      "firewall",
      "firewall",
      "fork",
      "fork",
    ]);
    expect(QUESTIONS[0].text).toBe(
      "Cuando tengo varias cosas importantes que hacer, decido qué atender primero y organizo mi tiempo para avanzar.",
    );
    expect(QUESTIONS[0].variable).toBe("runtime_q1");
    expect(SCALE.map((s) => s.label)).toEqual([
      "Casi nunca",
      "Pocas veces",
      "A veces",
      "Muchas veces",
      "Casi siempre",
    ]);
  });

  it("CP-B-02: scores each dimension as the sum of its two items (2–10), without a global score", () => {
    const scores = scoreResponses(responses([4, 4, 3, 3, 4, 3, 2, 3, 4, 4]));
    expect(scores).toEqual({
      runtime: 8,
      api: 6,
      merge: 7,
      firewall: 5,
      fork: 8,
    });
    expect(Object.keys(scores)).not.toContain("global");
  });

  it("CP-B-06: stores every individual response and reports ties as several focus layers", () => {
    const result = buildResult(
      WALLET,
      responses([1, 1, 1, 1, 5, 5, 5, 5, 5, 5]),
    );
    expect(result.responses).toHaveLength(10);
    expect(result.responses[0]).toMatchObject({
      question_id: 1,
      dimension: "runtime",
      response_value: 1,
    });
    expect(lowestLayers(result.scores)).toEqual(["runtime", "api"]);
  });

  it("CP-B-06: con empate el resultado sugiere todas las capas más bajas", () => {
    render(
      <CheckResultView
        result={buildResult(WALLET, responses([1, 1, 1, 1, 5, 5, 5, 5, 5, 5]))}
        onOpenModule={vi.fn()}
        onCatalog={vi.fn()}
      />,
    );
    expect(
      screen.getByText("Te sugerimos empezar por Runtime o API."),
    ).toBeInTheDocument();
    expect(
      screen.getAllByText("Una capa para empezar a explorar"),
    ).toHaveLength(2);
  });
});

describe("pantallas", () => {
  it("CP-B-03: answers the ten questions and returns the result", async () => {
    const user = userEvent.setup();
    const onComplete = vi.fn();
    render(
      <CheckQuestions
        wallet={WALLET}
        onExit={vi.fn()}
        onComplete={onComplete}
      />,
    );
    const next = () =>
      screen.getByRole("button", { name: /Siguiente|Ver mi resultado/ });
    expect(next()).toBeDisabled();
    for (let i = 0; i < 10; i++) {
      await user.click(screen.getByRole("radio", { name: /Muchas veces/ }));
      await user.click(next());
    }
    expect(onComplete).toHaveBeenCalledOnce();
    expect(onComplete.mock.calls[0][0].scores.firewall).toBe(8);
  });

  it("CP-B-02: shows the profile without levels, the focus module and the disclaimer", () => {
    render(
      <CheckResultView
        result={buildResult(WALLET, responses([4, 4, 3, 3, 4, 3, 2, 3, 4, 4]))}
        onOpenModule={vi.fn()}
        onCatalog={vi.fn()}
      />,
    );
    expect(
      screen.getByText("Una capa para empezar a explorar"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Regulación de la autoconfianza"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/No es el BESSI ni una versión oficial del BESSI/),
    ).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/nivel|BESSI-10/i);
  });
});
