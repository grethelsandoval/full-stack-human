import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import Empresas from "./Empresas";

const CONFIRMACION =
  "Gracias, Ana Ejemplo. Te escribiremos a ana@ejemplo.com.";

async function completar() {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText("Tu nombre"), "Ana Ejemplo");
  await user.type(
    screen.getByLabelText("Empresa o comunidad"),
    "Empresa Ejemplo",
  );
  await user.type(screen.getByLabelText("Correo"), "ana@ejemplo.com");
  await user.selectOptions(
    screen.getByLabelText("Tamaño del equipo"),
    "11 a 50",
  );
  await user.type(
    screen.getByLabelText(/qué necesita tu equipo/i),
    "Recibir feedback",
  );
  return user;
}

describe("formulario de empresas", () => {
  it("sin servidor no muestra el formulario", () => {
    render(<Empresas hayServidor={false} />);
    expect(
      screen.getByRole("heading", {
        name: "¿Tu empresa o comunidad quiere entrenar a su equipo?",
      }),
    ).toBeVisible();
    expect(screen.queryByLabelText("Tu nombre")).toBeNull();
    expect(screen.queryByRole("button", { name: "Enviar mensaje" })).toBeNull();
  });

  it("si falta un dato, el foco va al primer error", async () => {
    const user = userEvent.setup();
    const enviar = vi.fn();
    render(<Empresas hayServidor enviar={enviar} />);

    await user.click(screen.getByRole("button", { name: "Enviar mensaje" }));
    expect(screen.getByLabelText("Tu nombre")).toHaveFocus();
    expect(screen.getByText("Escribe tu nombre.")).toBeVisible();
    expect(
      screen.getByText("Escribe el nombre de tu empresa o comunidad."),
    ).toBeVisible();
    expect(
      screen.getByText("Escribe un correo válido, como nombre@empresa.com."),
    ).toBeVisible();
    expect(enviar).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText("Tu nombre"), "Ana Ejemplo");
    await user.type(
      screen.getByLabelText("Empresa o comunidad"),
      "Empresa Ejemplo",
    );
    await user.type(screen.getByLabelText("Correo"), "no-es-correo");
    await user.click(screen.getByRole("button", { name: "Enviar mensaje" }));
    expect(screen.getByLabelText("Correo")).toHaveFocus();
    expect(screen.queryByText("Escribe tu nombre.")).toBeNull();
    expect(enviar).not.toHaveBeenCalled();
  });

  it("si falla el envío, conserva lo escrito", async () => {
    const enviar = vi.fn().mockRejectedValue(new Error("sin red"));
    render(<Empresas hayServidor enviar={enviar} />);
    const user = await completar();

    await user.click(screen.getByRole("button", { name: "Enviar mensaje" }));

    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByLabelText("Tu nombre")).toHaveValue("Ana Ejemplo");
    expect(screen.getByLabelText("Empresa o comunidad")).toHaveValue(
      "Empresa Ejemplo",
    );
    expect(screen.getByLabelText("Correo")).toHaveValue("ana@ejemplo.com");
    expect(screen.getByLabelText("Tamaño del equipo")).toHaveValue("11 a 50");
    expect(screen.getByLabelText(/qué necesita tu equipo/i)).toHaveValue(
      "Recibir feedback",
    );
  });

  it("el doble clic envía una vez", async () => {
    let liberar: () => void = () => {};
    const enviar = vi.fn(
      () =>
        new Promise<{ confirmacion: string }>((resolve) => {
          liberar = () => resolve({ confirmacion: CONFIRMACION });
        }),
    );
    render(<Empresas hayServidor enviar={enviar} />);
    await completar();

    const boton = screen.getByRole("button", { name: "Enviar mensaje" });
    // Los dos clics ocurren antes de que termine la petición.
    fireEvent.click(boton);
    fireEvent.click(boton);
    expect(enviar).toHaveBeenCalledTimes(1);

    liberar();
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Ana Ejemplo"),
    );
  });

  it("al enviar, confirma con el nombre y sin un plazo", async () => {
    const enviar = vi.fn().mockResolvedValue({ confirmacion: CONFIRMACION });
    render(<Empresas hayServidor enviar={enviar} />);
    const user = await completar();

    await user.click(screen.getByRole("button", { name: "Enviar mensaje" }));

    const estado = await screen.findByRole("status");
    expect(estado).toHaveTextContent(CONFIRMACION);
    expect(estado).toHaveTextContent("Ana Ejemplo");
    expect(estado).not.toHaveTextContent(/plazo|d[ií]as|horas|semana|pronto/i);
    expect(enviar).toHaveBeenCalledWith({
      nombre: "Ana Ejemplo",
      organizacion: "Empresa Ejemplo",
      correo: "ana@ejemplo.com",
      tamano: "11 a 50",
      necesidad: "Recibir feedback",
      sitio: "",
    });
  });
});
