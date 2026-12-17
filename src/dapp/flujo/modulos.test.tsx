import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  MODULE,
  button,
  openApp,
  scheduleAndReachPayment,
  seedAccount,
  setModule,
} from "./preparar";
import { moduleProgress } from "../bookings";
import { catalog, layerLabel } from "../catalog";
import Catalog from "../screens/Catalog";
import ModuleDetail from "../screens/ModuleDetail";

describe("3 · Inscribirse a un programa (módulo)", () => {
  beforeEach(seedAccount);

  it("CP-D-01: al filtrar por capa solo aparecen sus módulos", async () => {
    const user = openApp("#/modulos");
    const modules = () =>
      screen
        .queryAllByRole("button", { name: /sesiones · / })
        .map((card) => card.querySelector(".fa-h3")?.textContent);
    expect(modules()).toHaveLength(3);
    await user.click(button("Merge"));
    expect(modules()).toEqual(["Habilidad para el trabajo en equipo"]);
    await user.click(button("Fork"));
    expect(modules()).toEqual([]);
    expect(
      screen.getByText(/Aún no hay módulos disponibles en Fork/),
    ).toBeInTheDocument();
  });

  it("CP-D-02: un módulo «próximamente» no se puede agendar", () => {
    openApp("#/modulos");
    const upcoming = screen
      .getAllByRole("list")
      .find((list) => list.textContent?.includes("Habilidades compuestas"))!;
    expect(within(upcoming).queryAllByRole("button")).toHaveLength(0);
    expect(within(upcoming).queryAllByRole("link")).toHaveLength(0);
  });

  it("CP-D-04: del catálogo a la inscripción; el módulo queda «En curso»", async () => {
    const user = openApp("#/modulos");
    await user.click(button(/Regulación de la autoconfianza/));
    await user.click(button("Agenda tu primera sesión"));
    await scheduleAndReachPayment(user);
    await user.click(button(/^Pagar/));
    expect(
      await screen.findByText("Sesión agendada y pagada"),
    ).toBeInTheDocument();
    await user.click(button("Módulos"));
    expect(button(/Regulación de la autoconfianza/)).toHaveTextContent(
      "En curso · 0 de 5",
    );
  });

  it("CP-D-05: la dirección de un módulo que no existe muestra un aviso", () => {
    openApp("#/agendar/no-existe");
    expect(screen.getByText("Módulo no encontrado.")).toBeInTheDocument();
  });

  it("CP-D-06: la ficha muestra la descripción, las sesiones y los minutos que cargó la psicóloga", () => {
    setModule({ sessions: 8, sessionMinutes: 60 });
    openApp(`#/modulo/${MODULE.id}`);
    expect(document.body).toHaveTextContent(MODULE.summary);
    expect(screen.getByText(/^~?8$/)).toBeInTheDocument();
    expect(screen.getByText("60 min")).toBeInTheDocument();
  });

  it.fails(
    "CP-D-06: la ficha muestra las pautas que cargó la psicóloga",
    () => {
      const guidelines = "Trae un ejemplo reciente de tu trabajo.";
      setModule({ guidelines });
      openApp(`#/modulo/${MODULE.id}`);
      expect(screen.getByText(guidelines)).toBeInTheDocument();
    },
  );

  it.fails(
    "CP-D-07: la ficha muestra foto, biografía e idiomas de quien entrena",
    () => {
      const bio = "Acompaña a equipos de tecnología desde 2018.";
      setModule(
        {},
        {
          photo: "data:image/png;base64,iVBORw0KGgo=",
          bio,
          languages: ["Español", "Quechua"],
        },
      );
      openApp(`#/modulo/${MODULE.id}`);
      expect(screen.getByText("Shirley Ali")).toBeInTheDocument();
      expect(screen.getByRole("img", { name: /Shirley Ali/ })).toHaveAttribute(
        "src",
      );
      expect(screen.getByText(bio)).toBeInTheDocument();
      expect(document.body).toHaveTextContent(/Español.*Quechua/);
    },
  );

  it.todo("CP-D-08: solo se ofrece la última versión del módulo");
});

describe("catálogo", () => {
  it("offers the three available modules with their psychologists", () => {
    expect(catalog.map((m) => [m.skill, m.psychologist.name])).toEqual([
      ["Regulación de metas", "Madai Aramayo"],
      ["Habilidad para el trabajo en equipo", "Yohana Condori"],
      ["Regulación de la autoconfianza", "Shirley Ali"],
    ]);
  });

  it("CP-H-03: gives every psychologist her own Meet room", () => {
    for (const module of catalog)
      expect(module.psychologist.meetUrl).toMatch(
        /^https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}$/,
      );
  });

  it("always writes the layer with its domain", () => {
    expect(layerLabel("firewall")).toBe("Firewall (Resiliencia emocional)");
  });
});

describe("pantallas", () => {
  it("CP-D-03: recommends the module that matches the check in the catalog", () => {
    render(
      <Catalog
        recommendedLayers={["firewall"]}
        bookings={[]}
        onSelect={vi.fn()}
      />,
    );
    expect(screen.getAllByRole("button", { name: /sesiones/ })).toHaveLength(3);
    expect(screen.getByText("Según tu check")).toBeInTheDocument();
  });

  it("CP-D-04: invites to book the first session with the human CTA", () => {
    render(
      <ModuleDetail
        module={MODULE}
        progress={moduleProgress([], MODULE.id)}
        onBack={vi.fn()}
        onSchedule={vi.fn()}
        onOpenSession={vi.fn()}
        onClaim={vi.fn()}
      />,
    );
    expect(
      screen.getByRole("button", { name: "Agenda tu primera sesión" }),
    ).toHaveClass("fa-btn--human");
    expect(screen.getByText("Shirley Ali")).toBeInTheDocument();
  });
});
