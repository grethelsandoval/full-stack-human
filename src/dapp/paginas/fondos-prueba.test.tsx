import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FondosDePrueba } from "./fondos-prueba";

const EMISOR = "GEMISORPUBLICOPRUEBA117";

const { setTrustline } = vi.hoisted(() => ({
  setTrustline: vi.fn(),
}));

vi.mock("@pollar/react", () => ({
  usePollar: () => ({ setTrustline }),
}));

function json(estado: number, cuerpo: unknown) {
  return new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: { "content-type": "application/json" },
  });
}

const listo = () => json(200, { monto: 1000 });
const sinLinea = () =>
  json(409, {
    error: {
      codigo: "sin_linea",
      mensaje: "Falta activar USDC en tu cuenta.",
    },
  });

describe("cargar saldo de prueba", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_STELLAR_RED", "testnet");
    vi.stubEnv("VITE_USDC_EMISOR", EMISOR);
    setTrustline.mockReset();
    setTrustline.mockResolvedValue({ status: "success" });
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    cleanup();
  });

  function abrir() {
    const user = userEvent.setup();
    render(<FondosDePrueba />);
    return user;
  }

  it("con sin_linea crea la línea con Pollar y repite el pedido una sola vez", async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValueOnce(sinLinea()).mockResolvedValueOnce(listo());
    const user = abrir();
    await user.click(
      screen.getByRole("button", { name: "Cargar saldo de prueba" }),
    );
    expect(setTrustline).toHaveBeenCalledTimes(1);
    expect(setTrustline).toHaveBeenCalledWith({
      code: "USDC",
      issuer: EMISOR,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "/api/fondos-prueba",
      expect.objectContaining({ method: "POST" }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/api/fondos-prueba",
      expect.objectContaining({ method: "POST" }),
    );
    expect(
      screen.getByText("Listo: sumamos 1.000 USDC de prueba."),
    ).toBeInTheDocument();

    cleanup();
    fetchMock.mockReset();
    setTrustline.mockClear();
    fetchMock.mockImplementation(() => Promise.resolve(sinLinea()));
    render(<FondosDePrueba />);
    await user.click(
      screen.getByRole("button", { name: "Cargar saldo de prueba" }),
    );
    expect(setTrustline).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(
      screen.queryByText("Listo: sumamos 1.000 USDC de prueba."),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Reintentar" }),
    ).toBeInTheDocument();
  });

  it("muestra el éxito, la espera con segundos y el error con reintento", async () => {
    let soltar: (respuesta: Response) => void = () => {};
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockReturnValueOnce(
      new Promise<Response>((resolver) => {
        soltar = resolver;
      }),
    );
    const user = abrir();
    expect(
      screen.getByText("Solo para probar: no es dinero real."),
    ).toBeInTheDocument();
    const click = user.click(
      screen.getByRole("button", { name: "Cargar saldo de prueba" }),
    );
    expect(
      await screen.findByRole("button", { name: "Cargando saldo…" }),
    ).toBeDisabled();
    soltar(listo());
    await click;
    expect(
      screen.getByText("Listo: sumamos 1.000 USDC de prueba."),
    ).toBeInTheDocument();

    cleanup();
    fetchMock.mockResolvedValueOnce(
      json(429, {
        error: {
          codigo: "espera",
          mensaje: "Puedes volver a cargar en 42 segundos.",
          segundos: 42,
        },
      }),
    );
    render(<FondosDePrueba />);
    await user.click(
      screen.getByRole("button", { name: "Cargar saldo de prueba" }),
    );
    expect(screen.getByRole("status")).toHaveTextContent("42");
    expect(screen.getByRole("status")).toHaveTextContent("segundos");
    expect(
      screen.getByRole("button", { name: "Cargar saldo de prueba" }),
    ).toBeDisabled();

    cleanup();
    fetchMock.mockResolvedValueOnce(
      json(500, {
        error: {
          codigo: "interno",
          mensaje: "Algo salió mal de nuestro lado. Inténtalo otra vez.",
        },
      }),
    );
    render(<FondosDePrueba />);
    await user.click(
      screen.getByRole("button", { name: "Cargar saldo de prueba" }),
    );
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Algo salió mal de nuestro lado. Inténtalo otra vez.",
    );
    fetchMock.mockResolvedValueOnce(listo());
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(
      screen.getByText("Listo: sumamos 1.000 USDC de prueba."),
    ).toBeInTheDocument();
  });

  it("fuera de testnet no se muestra", () => {
    vi.stubEnv("VITE_STELLAR_RED", "public");
    const { rerender } = render(<FondosDePrueba />);
    expect(
      screen.queryByRole("button", { name: "Cargar saldo de prueba" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText("Solo para probar: no es dinero real."),
    ).not.toBeInTheDocument();

    vi.stubEnv("VITE_STELLAR_RED", "");
    rerender(<FondosDePrueba />);
    expect(
      screen.queryByTestId("fondos-prueba"),
    ).not.toBeInTheDocument();
  });
});
