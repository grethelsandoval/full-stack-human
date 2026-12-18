import { screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import {
  button,
  MODULE,
  noButton,
  openApp,
  seedAccount,
  session,
  ANA,
} from "../flujo/preparar";
import { saveBooking } from "../bookings";
import { saveTests } from "../profile";

const COMPLETADAS = {
  bessi: { estado: "completado", fecha: "2026-10-06T23:40:00.000Z" },
  bigFive: { estado: "completado", fecha: "2026-10-06T23:45:00.000Z" },
} as const;

describe("Perfil · inicio", () => {
  beforeEach(seedAccount);

  it("muestra su próxima sesión y los accesos a cada sección", async () => {
    saveBooking(session(1, "released", { sessionAt: "2026-09-29T23:00:00Z" }));
    saveBooking(session(2));
    const user = openApp("#/perfil");
    expect(
      screen.getByRole("heading", { name: "Hola, Ana" }),
    ).toBeInTheDocument();
    expect(screen.getByText("ana@example.com")).toBeInTheDocument();
    const proxima = screen.getByRole("region", { name: "Tu próxima sesión" });
    expect(proxima).toHaveTextContent(/Sesión 2 de 5/);
    expect(proxima).toHaveTextContent(MODULE.psychologist.name);
    await user.click(button("Ver mis datos"));
    expect(
      screen.getByRole("heading", { name: "Mis datos" }),
    ).toBeInTheDocument();
  });

  it("sin sesiones, invita a elegir un módulo", async () => {
    const user = openApp("#/perfil");
    expect(screen.getByText("Aún no tienes sesiones")).toBeInTheDocument();
    await user.click(button("Ver módulos"));
    expect(window.location.hash).toBe("#/modulos");
  });
});

describe("Perfil · mis sesiones", () => {
  beforeEach(seedAccount);

  it("agrupa las sesiones por módulo y las filtra por estado", async () => {
    saveBooking(session(1, "released"));
    saveBooking(session(2));
    const user = openApp("#/sesiones");
    const modulo = screen.getByRole("region", {
      name: new RegExp(MODULE.skill),
    });
    expect(modulo).toHaveTextContent("1 de 5 confirmadas");
    expect(within(modulo).getAllByRole("listitem")).toHaveLength(2);
    await user.click(button("Confirmadas (1)"));
    expect(button("Confirmadas (1)")).toHaveAttribute("aria-pressed", "true");
    const filas = within(modulo).getAllByRole("listitem");
    expect(filas).toHaveLength(1);
    expect(filas[0]).toHaveTextContent(/Sesión 1.*Confirmada/);
    await user.click(button("Programadas (1)"));
    expect(within(modulo).getAllByRole("listitem")[0]).toHaveTextContent(
      /Sesión 2.*Programada/,
    );
  });

  it("ofrece agendar la siguiente sesión cuando la anterior está confirmada", async () => {
    saveBooking(session(1, "released"));
    const user = openApp("#/sesiones");
    await user.click(button("Agendar la sesión 2"));
    expect(window.location.hash).toBe(`#/agendar/${MODULE.id}`);
  });

  it("sin sesiones, lo dice y lleva a los módulos", () => {
    openApp("#/sesiones");
    expect(
      screen.getByRole("heading", { name: "Todavía no tienes sesiones" }),
    ).toBeInTheDocument();
    expect(button("Ver módulos")).toBeInTheDocument();
    noButton(/Confirmadas/);
  });
});

describe("Perfil · mis pruebas", () => {
  beforeEach(seedAccount);

  it("CP-Q-08: ve solo «Completado» y la fecha, y que la devolución es en sesión", () => {
    saveTests(ANA, COMPLETADAS);
    openApp("#/pruebas");
    for (const nombre of ["BESSI", "Prueba de personalidad (Big Five)"]) {
      const prueba = screen.getByRole("region", { name: nombre });
      expect(prueba).toHaveTextContent("Completado");
      expect(prueba).toHaveTextContent("6 de octubre");
    }
    expect(screen.queryByText(/Pendiente/)).toBeNull();
    expect(
      screen.getByText(/te da la devolución en tus sesiones/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Tus respuestas y resultados no se guardan en esta app.",
      ),
    ).toBeInTheDocument();
  });

  it("antes de su primera sesión, las pruebas están pendientes", () => {
    openApp("#/pruebas");
    for (const nombre of ["BESSI", "Prueba de personalidad (Big Five)"]) {
      const prueba = screen.getByRole("region", { name: nombre });
      expect(prueba).toHaveTextContent("Pendiente");
      expect(prueba).toHaveTextContent("En tu primera sesión");
    }
  });

  it.each(["#/perfil", "#/sesiones", "#/pruebas", "#/datos"])(
    "CP-M-36: %s no muestra respuestas, puntajes ni informes",
    (hash) => {
      saveTests(ANA, COMPLETADAS);
      saveBooking(session(1, "released"));
      openApp(hash);
      expect(document.body).not.toHaveTextContent(
        /puntaje|percentil|informe|interpretaci[oó]n|\d+\s*\/\s*\d+|\d+\s*%/i,
      );
    },
  );
});

describe("Perfil · textos", () => {
  beforeEach(seedAccount);

  it.each(["#/perfil", "#/sesiones", "#/pruebas", "#/datos"])(
    "CP-P-01: %s no usa palabras de cripto y habla de sesiones individuales",
    (hash) => {
      saveBooking(session(1));
      openApp(hash);
      expect(document.body).not.toHaveTextContent(
        /USDC|wallet|escrow|blockchain|testnet|stellar|\bgas\b|1 a 1/i,
      );
    },
  );
});
