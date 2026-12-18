import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Marco } from "./Marco";
import { resolverRuta, type EstadoSesion } from "./rutas";

const RUTAS_DE_LA_PROFESIONAL = ["/", "/carpeta/FSH-0001", "/accesos"];

function mostrar(camino: string, sesion: EstadoSesion = "activa") {
  const navegar = vi.fn();
  render(<Marco camino={camino} sesion={sesion} navegar={navegar} />);
  return { navegar };
}

afterEach(() => vi.unstubAllGlobals());

describe("resolverRuta", () => {
  it.each([
    ["/", { nombre: "builders" }],
    ["/carpeta/FSH-0001", { nombre: "carpeta", codigo: "FSH-0001" }],
    ["/accesos", { nombre: "accesos" }],
    ["/accesos/", { nombre: "accesos" }],
    // El enlace va en el fragmento: el navegador no lo envía al servidor.
    ["/pruebas#abc", { nombre: "pruebas", enlace: "abc" }],
    ["/pruebas", { nombre: "pruebas", enlace: "" }],
    ["/pruebas/abc", { nombre: "no-encontrada" }],
    ["/accesos#abc", { nombre: "accesos" }],
    ["/carpeta", { nombre: "no-encontrada" }],
    ["/carpeta/a/b", { nombre: "no-encontrada" }],
    ["/carpeta/%E0%A4%A", { nombre: "no-encontrada" }],
    ["/otra", { nombre: "no-encontrada" }],
  ])("%s", (camino, esperada) => {
    expect(resolverRuta(camino)).toEqual(esperada);
  });
});

describe("Marco del sitio de pacientes", () => {
  it("una dirección desconocida muestra el aviso y lleva a la lista", async () => {
    const { navegar } = mostrar("/no-existe");
    expect(
      screen.getByRole("heading", { name: "No encontramos esta página" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Revisa la dirección o vuelve a tu lista."),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("link", { name: "Ver mis builders" }),
    );
    expect(navegar).toHaveBeenCalledWith("/");
  });

  it("una dirección desconocida muestra el aviso también sin sesión", () => {
    mostrar("/no-existe", "sin-sesion");
    expect(
      screen.getByRole("heading", { name: "No encontramos esta página" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  });

  it.each(RUTAS_DE_LA_PROFESIONAL)(
    "sin identidad, %s no muestra datos ni pide nada al servidor",
    (camino) => {
      const pedir = vi.fn();
      vi.stubGlobal("fetch", pedir);
      mostrar(camino, "sin-sesion");
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
        "Sitio de pacientes",
      );
      expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
      expect(screen.queryByText(/Mis builders/)).not.toBeInTheDocument();
      expect(screen.queryByText(/Registro de accesos/)).not.toBeInTheDocument();
      expect(screen.queryByText(/FSH-0001/)).not.toBeInTheDocument();
      expect(pedir).not.toHaveBeenCalled();
    },
  );

  it.each(RUTAS_DE_LA_PROFESIONAL)(
    "con la sesión cerrada, %s solo dice que la sesión se cerró",
    (camino) => {
      mostrar(camino, "cerrada");
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
        "Tu sesión se cerró",
      );
      expect(
        screen.getByText(/Tu cuenta ya no tiene acceso a este sitio/),
      ).toBeInTheDocument();
      expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
      expect(screen.queryByText(/FSH-0001/)).not.toBeInTheDocument();
    },
  );

  it("la página de pruebas se abre sin cuenta y sin la barra de la profesional", () => {
    mostrar("/pruebas#un-enlace", "sin-sesion");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Pruebas",
    );
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    expect(screen.queryByText(/un-enlace/)).not.toBeInTheDocument();
  });

  it("con sesión muestra la barra y la página de cada sección", async () => {
    const { navegar } = mostrar("/");
    const barra = screen.getByRole("navigation", { name: "Secciones" });
    expect(barra).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: "Mis builders" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Mis builders" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await userEvent.click(
      screen.getByRole("link", { name: "Registro de accesos" }),
    );
    expect(navegar).toHaveBeenCalledWith("/accesos");
  });

  it("la carpeta no pone el código en el título", () => {
    mostrar("/carpeta/FSH-0001");
    expect(screen.getByRole("heading", { level: 1 })).not.toHaveTextContent(
      "FSH-0001",
    );
  });

  it("el registro de accesos tiene su página", () => {
    mostrar("/accesos");
    expect(
      screen.getByRole("heading", { level: 1, name: "Registro de accesos" }),
    ).toBeInTheDocument();
  });

  it("solo ofrece volver al panel si se conoce la dirección de la app", () => {
    const { unmount } = render(
      <Marco camino="/" sesion="activa" navegar={vi.fn()} />,
    );
    expect(
      screen.queryByRole("link", { name: "Volver a mi panel" }),
    ).not.toBeInTheDocument();
    unmount();
    render(
      <Marco
        camino="/"
        sesion="activa"
        navegar={vi.fn()}
        urlApp="https://app.ejemplo.com"
      />,
    );
    expect(
      screen.getByRole("link", { name: "Volver a mi panel" }),
    ).toHaveAttribute("href", "https://app.ejemplo.com/profesional");
  });
});
