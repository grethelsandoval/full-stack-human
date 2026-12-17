import { screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import {
  ANA,
  button,
  noButton,
  NOW,
  openApp,
  seedAccount,
} from "../flujo/preparar";
import {
  type AvisoRecibido,
  cargarAvisos,
  cargarPreferencias,
  guardarAvisos,
} from "../datos/avisos";

const hace = (minutos: number) =>
  new Date(NOW.getTime() - minutos * 60_000).toISOString();

const AVISOS: AvisoRecibido[] = [
  {
    id: "a1",
    aviso: {
      tipo: "confirmar_sesion",
      sesionId: "CSESION1",
      numero: 1,
      total: 5,
    },
    creadoEn: hace(60),
    leido: false,
  },
  {
    id: "a2",
    aviso: { tipo: "sesion_no_realizada", sesionId: "CSESION2" },
    creadoEn: hace(180),
    leido: false,
  },
  {
    id: "a3",
    aviso: {
      tipo: "certificado_listo",
      moduloId: "regulacion-de-la-confianza",
      modulo: "Regulación de la confianza",
    },
    creadoEn: hace(60 * 24 * 3),
    leido: true,
  },
];

const campana = () => screen.getByRole("link", { name: /^Mis avisos/ });
const lista = () => screen.getByRole("list", { name: "Tus avisos" });

describe("Mis avisos", () => {
  beforeEach(() => {
    seedAccount();
    guardarAvisos(ANA, AVISOS);
  });

  it("la campana dice cuántos avisos no leyó", () => {
    openApp("#/");
    expect(campana()).toHaveAccessibleName("Mis avisos: 2 sin leer");
  });

  it("muestra los avisos, del más nuevo al más antiguo, y cuáles son nuevos", () => {
    openApp("#/avisos");
    expect(
      screen.getByRole("heading", { level: 1, name: "Mis avisos" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Tienes 2 avisos sin leer.")).toBeInTheDocument();
    const items = within(lista()).getAllByRole("listitem");
    expect(items.map((item) => item.textContent)).toEqual([
      expect.stringMatching(/^Confirma tu sesión 1 de 5.*Hace 1 hora.*Nuevo/),
      expect.stringMatching(/^Tu sesión no se realizó.*Hace 3 horas.*Nuevo/),
      expect.stringMatching(/^Tu certificado de Regulación de la confianza/),
    ]);
    expect(items[2]).not.toHaveTextContent("Nuevo");
  });

  it("marcar todos deja la campana en cero", async () => {
    const user = openApp("#/avisos");
    await user.click(button("Marcar todos como leídos"));
    expect(campana()).toHaveAccessibleName("Mis avisos");
    expect(within(campana()).queryByText("2")).toBeNull();
    expect(
      screen.getByText("Listo. Marcaste todos tus avisos como leídos."),
    ).toBeInTheDocument();
    expect(screen.getByText("Estás al día.")).toBeInTheDocument();
    noButton("Marcar todos como leídos");
    expect(cargarAvisos(ANA).every((aviso) => aviso.leido)).toBe(true);
  });

  it("el filtro «Sin leer» deja solo los nuevos", async () => {
    const user = openApp("#/avisos");
    await user.click(button("Sin leer (2)"));
    expect(within(lista()).getAllByRole("listitem")).toHaveLength(2);
    await user.click(button("Marcar todos como leídos"));
    expect(screen.getByText("No tienes avisos sin leer.")).toBeInTheDocument();
    await user.click(button("Todos (3)"));
    expect(within(lista()).getAllByRole("listitem")).toHaveLength(3);
  });

  it("abrir un aviso lo marca como leído y lleva a su pantalla", async () => {
    const user = openApp("#/avisos");
    await user.click(
      within(lista()).getByRole("link", { name: /Tu sesión no se realizó/ }),
    );
    expect(window.location.hash).toBe("#/sesion/CSESION2/reprogramar");
    expect(cargarAvisos(ANA).find((aviso) => aviso.id === "a2")?.leido).toBe(
      true,
    );
    window.location.hash = "#/avisos";
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    expect(
      await screen.findByText("Tienes 1 aviso sin leer."),
    ).toBeInTheDocument();
    expect(campana()).toHaveAccessibleName("Mis avisos: 1 sin leer");
  });

  it("las preferencias obligatorias aparecen bloqueadas y explicadas", async () => {
    const user = openApp("#/avisos");
    await user.click(button("Elegir qué recibo"));
    expect(
      screen.getByRole("heading", {
        name: "Elige qué avisos recibes por correo",
      }),
    ).toBeInTheDocument();
    const obligatoria = screen.getByRole("switch", {
      name: "Cambios de fecha y cancelaciones",
    });
    expect(obligatoria).toBeChecked();
    expect(obligatoria).toBeDisabled();
    expect(obligatoria).toHaveAccessibleDescription(
      /Siempre te escribimos si tu sesión cambia de fecha o se cancela/,
    );
    await user.click(obligatoria);
    expect(obligatoria).toBeChecked();
    expect(cargarPreferencias(ANA)).toEqual({});
  });

  it("apaga una preferencia y queda guardada", async () => {
    const user = openApp("#/avisos");
    await user.click(button("Elegir qué recibo"));
    const recordatorios = screen.getByRole("switch", {
      name: "Recordatorios de mis sesiones",
    });
    expect(recordatorios).toBeChecked();
    await user.click(recordatorios);
    expect(recordatorios).not.toBeChecked();
    expect(screen.getByText("Guardado.")).toBeInTheDocument();
    expect(cargarPreferencias(ANA)).toEqual({ recordatorios: false });
    await user.click(button("Volver a Mis avisos"));
    expect(within(lista()).getAllByRole("listitem")).toHaveLength(3);
  });

  it("sin avisos, lo dice y ofrece volver al Panel", async () => {
    guardarAvisos(ANA, []);
    const user = openApp("#/avisos");
    expect(
      screen.getByRole("heading", { name: "Todavía no tienes avisos" }),
    ).toBeInTheDocument();
    noButton("Marcar todos como leídos");
    await user.click(button("Ir a mi Panel"));
    expect(
      screen.getByRole("heading", { name: /^Hola, Ana/ }),
    ).toBeInTheDocument();
  });
});

describe("La barra marca la sección de cada ruta", () => {
  beforeEach(seedAccount);

  const actual = () =>
    screen
      .getByRole("navigation", { name: "Menú de la app" })
      .querySelectorAll('[aria-current="page"]');

  it.each([
    ["#/", "Panel"],
    ["#/modulos", "Módulos"],
    ["#/credenciales", "Certificados"],
    ["#/ayuda", "Ayuda"],
    ["#/avisos", "Mis avisos"],
    ["#/perfil", "Perfil"],
  ])("en %s marca «%s»", (ruta, seccion) => {
    openApp(ruta);
    const marcadas = actual();
    expect(marcadas).toHaveLength(1);
    expect(marcadas[0]).toHaveAccessibleName(seccion);
  });

  it("muestra la inicial del nombre en el perfil", () => {
    openApp("#/");
    expect(screen.getByRole("link", { name: "Perfil" })).toHaveTextContent("A");
  });
});
