import { cleanup, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  MODULE,
  button,
  noButton,
  openApp,
  scheduleAndReachPayment,
  seedAccount,
  session,
  setModule,
} from "./preparar";
import { moduleProgress, saveBooking } from "../bookings";
import { guardarPreciosLocales } from "../datos/pagos";
import { catalog, findModule, layerLabel } from "../catalog";
import Catalog from "../screens/Catalog";
import ModuleDetail from "../screens/ModuleDetail";

describe("3 · Inscribirse a un programa (módulo)", () => {
  beforeEach(seedAccount);

  it("CP-D-01: al filtrar por capa solo aparecen sus módulos", async () => {
    setModule({ upcoming: true });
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

  it("CP-D-01: los «próximamente» de la capa se ven aparte de los disponibles", async () => {
    setModule({ upcoming: true });
    const user = openApp("#/modulos");
    await user.click(button("Firewall"));
    expect(button(/Manejo del enfado/)).toHaveTextContent("sesiones · ");
    const proximos = screen.getByRole("list", { name: "Próximamente" });
    expect(proximos).toHaveTextContent("Regulación de la autoconfianza");
    expect(
      screen.queryByRole("button", { name: /Regulación de la autoconfianza/ }),
    ).toBeNull();
  });

  it("CP-D-02: un módulo «próximamente» no se puede agendar y ofrece «Avísame cuando abra»", async () => {
    setModule({ upcoming: true });
    const user = openApp("#/modulos");
    const proximos = screen.getByRole("list", { name: "Próximamente" });
    expect(within(proximos).queryAllByRole("link")).toHaveLength(0);
    expect(
      within(proximos).queryByRole("button", { name: /Agenda/ }),
    ).toBeNull();
    await user.click(
      within(proximos).getByRole("button", { name: /Avísame cuando abra/ }),
    );
    expect(proximos).toHaveTextContent("Listo. Te avisaremos cuando abra.");
  });

  it("CP-D-02: «Avísame» queda guardado para la próxima visita", async () => {
    setModule({ upcoming: true });
    const user = openApp("#/modulos");
    await user.click(button(/Avísame cuando abra/));
    cleanup();
    openApp("#/modulos");
    noButton(/Avísame cuando abra/);
    expect(
      screen.getByRole("list", { name: "Próximamente" }),
    ).toHaveTextContent("Listo. Te avisaremos cuando abra.");
  });

  it("CP-D-02: la ficha de un módulo «próximamente» no deja agendar", async () => {
    setModule({ upcoming: true });
    const user = openApp("#/modulo/regulacion-de-la-confianza");
    expect(screen.getByText("Próximamente")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Agenda/ })).toBeNull();
    await user.click(button("Avísame cuando abra"));
    expect(
      screen.getByText("Listo. Te avisaremos cuando abra."),
    ).toBeInTheDocument();
  });

  it("CP-D-02: por su dirección tampoco se agenda un módulo «próximamente»", () => {
    setModule({ upcoming: true });
    openApp("#/agendar/regulacion-de-la-confianza");
    noButton("Continuar al pago");
    expect(screen.queryByText(/Agenda tu sesión 1/)).toBeNull();
    expect(button("Avísame cuando abra")).toBeInTheDocument();
  });

  it("D-37: quien ya empezó un módulo «próximamente» lo sigue viendo", async () => {
    setModule({ upcoming: true });
    saveBooking(session(1, "released"));
    const user = openApp("#/modulos");
    expect(button(/Regulación de la autoconfianza/)).toHaveTextContent(
      "En curso · 1 de 5",
    );
    await user.click(button(/Regulación de la autoconfianza/));
    expect(button("Agenda tu sesión 2")).toBeInTheDocument();
  });

  it("CP-D-04: del catálogo a la inscripción; el módulo queda «En curso»", async () => {
    guardarPreciosLocales([{ centavos: 300, moneda: "BOB" }]);
    const user = openApp("#/modulos");
    await user.click(button(/Manejo del enfado/));
    await user.click(button("Agenda tu primera sesión"));
    await scheduleAndReachPayment(user);
    await user.click(button("Continuar"));
    await user.click(button("Elegir cómo pagar"));
    await user.click(button(/^Pagar/));
    expect(
      await screen.findByText("Sesión agendada y pagada"),
    ).toBeInTheDocument();
    await user.click(button("Ver mi sesión"));
    await user.click(button("Módulos"));
    expect(button(/Manejo del enfado/)).toHaveTextContent("En curso · 0 de 5");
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

  it("CP-D-06: la ficha muestra las pautas que cargó la psicóloga", () => {
    const guidelines = "Trae un ejemplo reciente de tu trabajo.";
    setModule({ guidelines });
    openApp(`#/modulo/${MODULE.id}`);
    expect(screen.getByText(guidelines)).toBeInTheDocument();
  });

  it("CP-D-07: la ficha muestra foto, biografía e idiomas de quien entrena", () => {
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
  });
});

describe("catálogo", () => {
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
    setModule({ upcoming: true });
    render(
      <Catalog
        recommendedLayers={["firewall"]}
        bookings={[]}
        onSelect={vi.fn()}
      />,
    );
    expect(screen.getAllByRole("button", { name: /sesiones/ })).toHaveLength(3);
    expect(button(/Manejo del enfado/)).toHaveTextContent("Según tu check");
  });

  it("CP-D-04: invites to book the first session with the human CTA", () => {
    const available = findModule("manejo-del-enfado")!;
    render(
      <ModuleDetail
        module={available}
        progress={moduleProgress([], available.id)}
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
