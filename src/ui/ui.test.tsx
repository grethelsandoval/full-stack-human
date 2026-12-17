import { existsSync } from "node:fs";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TabBar } from "../dapp/ui";
import {
  Aviso,
  Boton,
  Campo,
  CARITAS,
  Carita,
  type Emocion,
  Dialogo,
  ErrorConReintento,
  EstadoSesion,
  type EstadoDeSesion,
  Filtros,
} from "./index";

describe("EstadoSesion", () => {
  it.each<[EstadoDeSesion, string, string]>([
    ["disponible", "Disponible", "○"],
    ["programada", "Programada", "●"],
    ["iniciada", "Iniciada", "▶"],
    ["confirmada", "Confirmada", "✓"],
    ["no-realizada", "No realizada", "✕"],
    ["sin-confirmar", "Sin confirmar", "✕"],
  ])("«%s» muestra su texto y su símbolo", (estado, texto, simbolo) => {
    const { container } = render(<EstadoSesion estado={estado} />);
    expect(screen.getByText(texto)).toBeInTheDocument();
    // El símbolo se ve, pero el lector de pantalla solo lee el texto.
    expect(within(container).getByText(simbolo)).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  });
});

function ConDialogo() {
  const [abierto, setAbierto] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setAbierto(true)}>
        Abrir
      </button>
      {abierto && (
        <Dialogo titulo="Confirmar sesión" onCerrar={() => setAbierto(false)}>
          <button type="button">Primero</button>
          <button type="button">Último</button>
        </Dialogo>
      )}
    </>
  );
}

describe("Dialogo", () => {
  it("recibe el foco al abrir, cierra con Escape y lo devuelve al botón que lo abrió", async () => {
    const user = userEvent.setup();
    render(<ConDialogo />);
    const abrir = screen.getByRole("button", { name: "Abrir" });
    await user.click(abrir);

    const dialogo = screen.getByRole("dialog", { name: "Confirmar sesión" });
    expect(dialogo).toContainElement(document.activeElement as HTMLElement);

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(abrir).toHaveFocus();
  });

  it("no deja salir el foco con Tab ni con Mayús + Tab", async () => {
    const user = userEvent.setup();
    render(<ConDialogo />);
    await user.click(screen.getByRole("button", { name: "Abrir" }));
    const cerrar = screen.getByRole("button", { name: "Cerrar" });
    const ultimo = screen.getByRole("button", { name: "Último" });

    // El foco empieza en el título, antes del primer control.
    await user.tab({ shift: true });
    expect(ultimo).toHaveFocus();
    await user.tab();
    expect(cerrar).toHaveFocus();
    await user.tab({ shift: true });
    expect(ultimo).toHaveFocus();
  });
});

describe("Campo", () => {
  it("con error queda anunciado con aria-invalid y aria-describedby", () => {
    render(
      <Campo etiqueta="Nombre" ayuda="Como en tu documento" error="Escríbelo">
        {(control) => <input {...control} />}
      </Campo>,
    );
    const control = screen.getByLabelText("Nombre");
    expect(control).toHaveAttribute("aria-invalid", "true");
    expect(control).toHaveAccessibleDescription(
      "Como en tu documento Escríbelo",
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Escríbelo");
  });

  it("sin error ni ayuda no apunta a textos que no existen", () => {
    render(
      <Campo etiqueta="Nombre">{(control) => <input {...control} />}</Campo>,
    );
    const control = screen.getByLabelText("Nombre");
    expect(control).not.toHaveAttribute("aria-invalid");
    expect(control).not.toHaveAttribute("aria-describedby");
  });
});

describe("Boton", () => {
  it("ocupado no se puede volver a pulsar", async () => {
    const user = userEvent.setup();
    const pulsar = vi.fn();
    render(
      <Boton ocupado onClick={pulsar}>
        Pagar
      </Boton>,
    );
    const boton = screen.getByRole("button", { name: "Pagar" });
    await user.click(boton);
    expect(boton).toHaveAttribute("aria-busy", "true");
    expect(pulsar).not.toHaveBeenCalled();
  });
});

describe("Filtros", () => {
  it("marca el elegido y avisa el cambio", async () => {
    const user = userEvent.setup();
    const cambiar = vi.fn();
    render(
      <Filtros
        etiqueta="Filtrar sesiones"
        opciones={[
          { valor: "todas", texto: "Todas" },
          { valor: "hoy", texto: "Hoy" },
        ]}
        valor="todas"
        onCambiar={cambiar}
      />,
    );
    const grupo = screen.getByRole("group", { name: "Filtrar sesiones" });
    expect(
      within(grupo).getByRole("button", { name: "Todas", pressed: true }),
    ).toBeInTheDocument();
    await user.click(within(grupo).getByRole("button", { name: "Hoy" }));
    expect(cambiar).toHaveBeenCalledWith("hoy");
  });
});

describe("Aviso y ErrorConReintento", () => {
  it("un error se anuncia como alerta y los demás como estado", () => {
    render(
      <>
        <Aviso tono="error">No se guardó</Aviso>
        <Aviso tono="ok">Guardado</Aviso>
      </>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("No se guardó");
    expect(screen.getByRole("status")).toHaveTextContent("Guardado");
  });

  it("ofrece reintentar", async () => {
    const user = userEvent.setup();
    const reintentar = vi.fn();
    render(
      <ErrorConReintento
        mensaje="No pudimos cargar."
        onReintentar={reintentar}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(reintentar).toHaveBeenCalledOnce();
  });
});

describe("Carita", () => {
  it.each(Object.keys(CARITAS) as Emocion[])(
    "«%s» tiene imagen y texto alternativo",
    (emocion) => {
      render(<Carita emocion={emocion} />);
      const imagen = screen.getByRole("img");
      expect(existsSync(`public${imagen.getAttribute("src")}`)).toBe(true);
      expect(imagen).toHaveAccessibleName(/carita/i);
    },
  );

  it("mide al menos 120 px, salvo si es un adorno, que no se anuncia", () => {
    const { container, rerender } = render(
      <Carita emocion="saluda" ancho={60} />,
    );
    expect(container.querySelector("img")).toHaveAttribute("width", "120");
    rerender(<Carita emocion="saluda" ancho={60} decorativa />);
    expect(container.querySelector("img")).toHaveAttribute("width", "60");
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });
});

describe("Barra de la app", () => {
  it("lleva a cada sección, sin Terapia, y marca la actual", async () => {
    const user = userEvent.setup();
    const elegir = vi.fn();
    render(<TabBar active="inicio" onSelect={elegir} avisos={3} />);
    const barra = screen.getByRole("navigation", { name: "Menú de la app" });

    expect(
      within(barra).getByRole("button", { name: "Panel", current: "page" }),
    ).toBeInTheDocument();
    await user.click(within(barra).getByRole("button", { name: "Módulos" }));
    await user.click(
      within(barra).getByRole("button", { name: "Certificados" }),
    );
    expect(elegir.mock.calls).toEqual([["modulos"], ["credenciales"]]);

    for (const [nombre, destino] of [
      ["Ayuda", "#/ayuda"],
      ["Mis avisos: 3 sin leer", "#/avisos"],
      ["Perfil", "#/perfil"],
    ])
      expect(within(barra).getByRole("link", { name: nombre })).toHaveAttribute(
        "href",
        destino,
      );
    expect(within(barra).queryByText(/terapia/i)).not.toBeInTheDocument();
  });
});
