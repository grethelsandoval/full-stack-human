import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { crearEntorno } from "../../pruebas/entorno.ts";
import { ruta } from "../../servidor/comun/rutas.ts";
import type { Identidad } from "../../servidor/comun/tipos.ts";
import Admin from "../admin/Admin";
import Profesional from "../profesional/Profesional";
import {
  Marco,
  type Cuenta,
  type PropsPagina,
  type Seccion,
  type Sesion,
  type TextosPanel,
} from "./Marco";
import { dibujarPagina } from "./prueba";
import { crearPedir, ErrorDePeticion, useDatos, type Pedir } from "./usarDatos";

const PROFESIONAL: Sesion = {
  correo: "profesional@ejemplo.com",
  rol: "profesional",
};
const ADMINISTRACION: Sesion = {
  correo: "admin@ejemplo.com",
  rol: "administracion",
};
const BUILDER: Sesion = { correo: "otra@ejemplo.com", rol: "builder" };

/** Una cuenta simulada. `pedir` nunca responde: solo se cuenta si se llamó. */
function cuenta(sesion: Sesion | null | undefined) {
  const pedir = vi.fn(() => new Promise<never>(() => {}));
  return {
    sesion,
    pedir: pedir as typeof pedir & Pedir,
    ingresar: vi.fn(),
    salir: vi.fn(),
  } satisfies Cuenta;
}

function abrir(camino: string) {
  window.history.replaceState(null, "", camino);
}

const TEXTOS: TextosPanel = {
  ingreso: { titulo: "Entra al panel", texto: "Con tu cuenta de Google." },
  sinAcceso: { titulo: "Esta cuenta no tiene acceso", texto: "Sin datos." },
};

/** La página diferida de la sección ya cargó. */
const seccionAbierta = () =>
  waitFor(() =>
    expect(screen.queryByText("Abriendo la sección…")).not.toBeInTheDocument(),
  );

/** Lo que muestra el panel por dentro: su menú y el título de una sección. */
const menu = () => screen.queryByRole("navigation", { name: /menú/i });

beforeEach(() => abrir("/"));
afterEach(() => abrir("/"));

describe("Psicóloga 1. Entrar con Google", () => {
  it("CP-M-04: un correo que no es de una profesional no ve ningún dato del panel", async () => {
    // Entra con Google.
    const sinSesion = cuenta(null);
    abrir("/profesional");
    const { rerender } = render(<Profesional cuenta={sinSesion} configurado />);
    await userEvent.click(
      screen.getByRole("button", { name: "Continuar con Google" }),
    );
    expect(sinSesion.ingresar).toHaveBeenCalledOnce();

    const conBuilder = cuenta(BUILDER);
    rerender(<Profesional cuenta={conBuilder} configurado />);
    expect(
      screen.getByRole("heading", {
        name: "Esta cuenta no está registrada como profesional",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText(/solo puedes entrar como builder/)).toBeVisible();
    expect(screen.getByRole("link", { name: "Ir a la app" })).toHaveAttribute(
      "href",
      "/app",
    );
    expect(menu()).not.toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Usar otra cuenta" }),
    );
    expect(conBuilder.salir).toHaveBeenCalledOnce();
    expect(conBuilder.pedir).not.toHaveBeenCalled();
  });

  it("CP-M-04: abrir a mano una sección del panel tampoco muestra datos", async () => {
    for (const sesion of [BUILDER, ADMINISTRACION]) {
      const conOtroRol = cuenta(sesion);
      abrir("/profesional/cobros");
      const { unmount } = render(
        <Profesional cuenta={conOtroRol} configurado />,
      );
      expect(
        screen.getByRole("heading", {
          name: "Esta cuenta no está registrada como profesional",
        }),
      ).toBeInTheDocument();
      expect(menu()).not.toBeInTheDocument();
      expect(
        screen.queryByRole("heading", { name: "Mis cobros" }),
      ).not.toBeInTheDocument();
      // Da tiempo a que cargue cualquier página diferida.
      await act(() => new Promise((listo) => setTimeout(listo, 20)));
      expect(conOtroRol.pedir).not.toHaveBeenCalled();
      unmount();
    }
  });
});

describe("Administración 1. Acceso", () => {
  it("CP-N-03: un builder o una profesional no entra y no se pide ningún dato", async () => {
    for (const sesion of [BUILDER, PROFESIONAL]) {
      for (const camino of [
        "/admin",
        "/admin/profesionales",
        "/admin/casos/1",
      ]) {
        const sinPermiso = cuenta(sesion);
        abrir(camino);
        const { unmount } = render(<Admin cuenta={sinPermiso} configurado />);
        expect(
          screen.getByRole("heading", { name: "Esta cuenta no tiene acceso" }),
        ).toBeInTheDocument();
        expect(screen.getByText(/No se muestra ningún dato/)).toBeVisible();
        expect(menu()).not.toBeInTheDocument();
        await act(() => new Promise((listo) => setTimeout(listo, 20)));
        expect(sinPermiso.pedir).not.toHaveBeenCalled();
        unmount();
      }
    }
  });

  it("sin sesión pide entrar con Google y no muestra el panel", async () => {
    const sinSesion = cuenta(null);
    abrir("/admin/historial");
    render(<Admin cuenta={sinSesion} configurado />);
    await userEvent.click(
      screen.getByRole("button", { name: "Continuar con Google" }),
    );
    expect(sinSesion.ingresar).toHaveBeenCalledOnce();
    expect(menu()).not.toBeInTheDocument();
    expect(sinSesion.pedir).not.toHaveBeenCalled();
  });
});

describe("Marco de los paneles", () => {
  it("sin el servidor configurado dice «Disponible pronto»", () => {
    abrir("/profesional");
    const { unmount } = render(<Profesional cuenta={cuenta(PROFESIONAL)} />);
    expect(screen.getByText("Disponible pronto")).toBeInTheDocument();
    expect(menu()).not.toBeInTheDocument();
    unmount();

    abrir("/admin");
    render(<Admin configurado />);
    expect(screen.getByText("Disponible pronto")).toBeInTheDocument();
    expect(menu()).not.toBeInTheDocument();
  });

  it("mientras comprueba la sesión no muestra nada del panel", () => {
    abrir("/admin");
    render(<Admin cuenta={cuenta(undefined)} configurado />);
    expect(screen.getByRole("status")).toHaveTextContent(/Cargando/);
    expect(menu()).not.toBeInTheDocument();
  });

  it("la profesional ve su menú y cambia de sección; el título recibe el foco", async () => {
    abrir("/profesional");
    render(<Profesional cuenta={cuenta(PROFESIONAL)} configurado />);
    const nav = menu()!;
    expect(
      within(nav)
        .getAllByRole("link")
        .map((enlace) => enlace.textContent),
    ).toEqual([
      "Inicio",
      "Calendario",
      "Mis módulos",
      "Mis cobros",
      "Mi perfil",
    ]);
    expect(within(nav).getByRole("link", { name: "Inicio" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Inicio",
    );
    expect(screen.getByRole("heading", { level: 1 })).not.toHaveFocus();

    await userEvent.click(
      within(nav).getByRole("link", { name: "Mis cobros" }),
    );
    const titulo = screen.getByRole("heading", { level: 1 });
    expect(titulo).toHaveTextContent("Mis cobros");
    expect(titulo).toHaveFocus();
    expect(window.location.pathname).toBe("/profesional/cobros");
    expect(
      within(nav).getByRole("link", { name: "Mis cobros" }),
    ).toHaveAttribute("aria-current", "page");
    await seccionAbierta();

    // Volver atrás en el navegador.
    await act(async () => {
      window.history.back();
      await new Promise((listo) => setTimeout(listo, 20));
    });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Inicio",
    );
  });

  it("cada sección de los dos paneles tiene su página", async () => {
    const paginas: [string, string, typeof Profesional, Sesion][] = [
      ["/profesional", "Inicio", Profesional, PROFESIONAL],
      ["/profesional/calendario", "Calendario", Profesional, PROFESIONAL],
      ["/profesional/modulos", "Mis módulos", Profesional, PROFESIONAL],
      ["/profesional/cobros", "Mis cobros", Profesional, PROFESIONAL],
      ["/profesional/perfil", "Mi perfil", Profesional, PROFESIONAL],
      [
        "/profesional/bienvenida",
        "Te damos la bienvenida",
        Profesional,
        PROFESIONAL,
      ],
      ["/profesional/sesion/s-1", "Sesión", Profesional, PROFESIONAL],
      ["/profesional/builder/b-1", "Builder", Profesional, PROFESIONAL],
      ["/admin", "Métricas", Admin, ADMINISTRACION],
      ["/admin/profesionales", "Profesionales", Admin, ADMINISTRACION],
      ["/admin/precios", "Precios", Admin, ADMINISTRACION],
      ["/admin/modulos", "Módulos", Admin, ADMINISTRACION],
      ["/admin/por-resolver", "Por resolver", Admin, ADMINISTRACION],
      ["/admin/casos/c-1", "Reporte", Admin, ADMINISTRACION],
      ["/admin/historial", "Historial", Admin, ADMINISTRACION],
    ];
    for (const [camino, titulo, Panel, sesion] of paginas) {
      abrir(camino);
      const { unmount } = render(<Panel cuenta={cuenta(sesion)} configurado />);
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
        titulo,
      );
      await seccionAbierta();
      expect(screen.queryByText(/No encontramos/)).not.toBeInTheDocument();
      unmount();
    }
  });

  it("una página de detalle recibe su parámetro y marca su sección en el menú", async () => {
    function Detalle({ parametro, ir }: PropsPagina) {
      return <button onClick={() => ir("")}>Detalle de {parametro}</button>;
    }
    const secciones: Seccion[] = [
      {
        ruta: "",
        titulo: "Lista",
        menu: "Lista",
        Pagina: () => <p>La lista</p>,
      },
      { ruta: "detalle/:id", titulo: "Detalle", padre: "", Pagina: Detalle },
    ];
    abrir("/prueba/detalle/c%207");
    render(
      <Marco
        rol="administracion"
        base="/prueba"
        nombre="Panel de prueba"
        secciones={secciones}
        textos={TEXTOS}
        cuenta={cuenta(ADMINISTRACION)}
        configurado
      />,
    );
    expect(
      within(menu()!).getByRole("link", { name: "Lista" }),
    ).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Detalle",
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Detalle de c 7" }),
    );
    expect(screen.getByText("La lista")).toBeInTheDocument();
    expect(window.location.pathname).toBe("/prueba");
  });

  it("una dirección que no existe lo dice y ofrece volver al inicio", async () => {
    abrir("/admin/no-existe");
    render(<Admin cuenta={cuenta(ADMINISTRACION)} configurado />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "No encontramos esta sección",
    );
    await userEvent.click(screen.getByRole("link", { name: "Ir a Métricas" }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Métricas",
    );
  });

  it("en celular el menú se pliega y se abre con su botón", async () => {
    abrir("/admin");
    render(<Admin cuenta={cuenta(ADMINISTRACION)} configurado />);
    const boton = screen.getByRole("button", { name: "Menú" });
    expect(boton).toHaveAttribute("aria-expanded", "false");
    expect(boton).toHaveAttribute("aria-controls", menu()!.id);
    await userEvent.click(boton);
    expect(boton).toHaveAttribute("aria-expanded", "true");
    // Al elegir una sección se vuelve a plegar.
    await userEvent.click(
      within(menu()!).getByRole("link", { name: "Historial" }),
    );
    expect(boton).toHaveAttribute("aria-expanded", "false");
  });

  it("muestra con qué cuenta entró y permite salir", async () => {
    abrir("/admin");
    const conAdmin = cuenta(ADMINISTRACION);
    render(<Admin cuenta={conAdmin} configurado />);
    expect(screen.getByText("admin@ejemplo.com")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Salir" }));
    expect(conAdmin.salir).toHaveBeenCalledOnce();
  });
});

describe("usarDatos", () => {
  function Lista({ pedir }: PropsPagina) {
    const datos = useDatos<{ nombres: string[] }>(pedir, "/api/nombres");
    if (datos.estado === "cargando") return <p role="status">Cargando…</p>;
    if (datos.estado === "error")
      return (
        <div>
          <p role="alert">{datos.mensaje}</p>
          <button onClick={datos.recargar}>Reintentar</button>
        </div>
      );
    return (
      <div>
        <ul>
          {datos.datos.nombres.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
        <button onClick={datos.recargar} disabled={datos.recargando}>
          Actualizar
        </button>
      </div>
    );
  }

  it("carga, muestra el error con reintento y vuelve a pedir", async () => {
    let fallar = true;
    let nombres = ["Builder Ejemplo"];
    const entorno = await crearEntorno({
      rutas: [
        ruta("GET", "/api/nombres", "publica", () => {
          if (fallar) {
            throw new Error("se cayó");
          }
          return { nombres };
        }),
      ],
    });
    await dibujarPagina(Lista, { entorno });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /No pudimos|inesperado|Inténtalo/i,
    );
    expect(screen.getByRole("alert")).not.toHaveTextContent("se cayó");

    fallar = false;
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Builder Ejemplo")).toBeInTheDocument();

    nombres = ["Builder Ejemplo", "Builder Ejemplo 2"];
    await userEvent.click(screen.getByRole("button", { name: "Actualizar" }));
    expect(await screen.findByText("Builder Ejemplo 2")).toBeInTheDocument();
  });

  it("la página dibujada pide con la identidad del entorno", async () => {
    const quien: Identidad = {
      id: "p-1",
      correo: "profesional@ejemplo.com",
      rol: "profesional",
      profesionalId: "p-1",
    };
    const entorno = await crearEntorno({
      identidad: quien,
      rutas: [
        ruta("GET", "/api/nombres", "profesional", ({ identidad }) => ({
          nombres: [identidad.correo],
        })),
      ],
    });
    await dibujarPagina(Lista, { entorno });
    expect(
      await screen.findByText("profesional@ejemplo.com"),
    ).toBeInTheDocument();

    await dibujarPagina(Lista, { entorno: entorno.como(null) });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Inicia sesión para continuar.",
    );
  });
});

describe("crearPedir", () => {
  it("envía JSON y devuelve la respuesta; los errores llevan código y mensaje", async () => {
    const enviar = vi.fn(async (solicitud: Request) => {
      if (solicitud.method === "POST") {
        expect(await solicitud.json()).toEqual({ nombre: "Profesional 1" });
        return Response.json({ id: "p-1" });
      }
      if (new URL(solicitud.url).pathname === "/api/vacio") {
        return new Response(null, { status: 204 });
      }
      return Response.json(
        {
          error: {
            codigo: "sin_permiso",
            mensaje: "Tu cuenta no tiene acceso a esta sección.",
          },
        },
        { status: 403 },
      );
    });
    const pedir = crearPedir(enviar, "https://app.ejemplo.com");
    await expect(
      pedir("/api/profesionales", {
        metodo: "POST",
        cuerpo: { nombre: "Profesional 1" },
      }),
    ).resolves.toEqual({ id: "p-1" });
    await expect(pedir("/api/vacio")).resolves.toBeUndefined();
    const error = await pedir("/api/otra").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ErrorDePeticion);
    expect(error).toMatchObject({
      codigo: "sin_permiso",
      estado: 403,
      message: "Tu cuenta no tiene acceso a esta sección.",
    });
  });

  it("sin conexión da un mensaje en español", async () => {
    const pedir = crearPedir(async () => {
      throw new TypeError("Failed to fetch");
    }, "https://app.ejemplo.com");
    await expect(pedir("/api/x")).rejects.toMatchObject({
      codigo: "sin_conexion",
      message: expect.stringMatching(/conexión/),
    });
  });
});
