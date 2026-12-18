import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { saveBooking } from "../bookings";
import { SESSION_PRICE_USD } from "../config";
import { MODULE, openApp, seedAccount, session } from "../flujo/preparar";
import Payments, { type PagoVista } from "../screens/Payments";

const bs = (centavos: number) => ({ centavos, moneda: "BOB" as const });

function pago(datos: Partial<PagoVista> & Pick<PagoVista, "id">): PagoVista {
  return {
    titulo: "Sesión 3 de 5 · Regulación de metas",
    alcance: "sesion",
    estado: "protegido",
    total: bs(15000),
    pagadoEn: new Date("2026-10-01T15:00:00.000Z"),
    iniciaEn: new Date("2026-10-08T23:00:00.000Z"),
    profesional: "Profesional 1",
    medio: "tarjeta",
    partes: [{ sesion: 3, estado: "protegida", monto: bs(15000) }],
    ...datos,
  };
}

function abrir(
  pagos: PagoVista[],
  extra: Partial<Parameters<typeof Payments>[0]> = {},
) {
  const props = {
    pagos,
    zona: "America/La_Paz",
    onVolver: vi.fn(),
    onAbrir: vi.fn(),
    onModulos: vi.fn(),
    ...extra,
  };
  const user = userEvent.setup();
  render(<Payments {...props} />);
  return { user, props };
}

const COMPLETO = pago({
  id: "completo",
  titulo: "Módulo completo · Regulación de metas",
  alcance: "completo",
  estado: "parcial",
  total: bs(50001),
  iniciaEn: null,
  partes: [1, 2, 3, 4, 5].map((sesion) => ({
    sesion,
    estado: sesion <= 2 ? "liberada" : "protegida",
    monto: bs(sesion === 5 ? 10001 : 10000),
  })),
});

describe("Mis pagos", () => {
  it("CP-G-10: cada pago muestra el monto y la moneda con que se pagó", async () => {
    const { user } = abrir([
      pago({ id: "a", total: bs(12000), partes: [] }),
      pago({
        id: "b",
        titulo: "Sesión 1 de 5 · Manejo del enfado",
        total: { centavos: 2500000, moneda: "ARS" },
        partes: [],
      }),
    ]);
    const lista = screen.getByRole("list", { name: "Tus pagos" });
    expect(lista).toHaveTextContent("120,00 Bs");
    expect(lista).toHaveTextContent("25.000,00 ARS");
    await user.click(
      within(lista).getByRole("button", { name: /Manejo del enfado/ }),
    );
    const resumen = screen.getByRole("region", { name: "Resumen" });
    expect(resumen).toHaveTextContent("25.000,00 ARS");
    expect(resumen).not.toHaveTextContent("Bs");
  });

  it("CP-G-11: con el módulo completo se libera una parte por sesión y el resto sigue protegido", async () => {
    const { user } = abrir([COMPLETO]);
    await user.click(screen.getByRole("button", { name: /Módulo completo/ }));
    expect(
      screen.getByRole("heading", {
        name: "Se libera una parte por cada sesión",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Completaste 2 de 5. Las otras 3 partes siguen protegidas hasta que completes cada sesión.",
      ),
    ).toBeInTheDocument();
    const recorrido = screen.getByRole("list", { name: "Recorrido del pago" });
    expect(recorrido).toHaveTextContent("2 partes liberadas");
    expect(recorrido).toHaveTextContent("Sesiones 1 y 2 · 200,00 Bs");
    expect(recorrido).toHaveTextContent("3 partes protegidas");
    expect(recorrido).toHaveTextContent("Sesiones 3, 4 y 5 · 300,01 Bs");
    expect(screen.getByRole("region", { name: "Resumen" })).toHaveTextContent(
      "500,01 Bs",
    );
  });

  it("CP-G-11: una sola parte liberada se dice en singular", async () => {
    const { user } = abrir([
      {
        ...COMPLETO,
        partes: COMPLETO.partes.map((parte) => ({
          ...parte,
          estado: parte.sesion === 1 ? "liberada" : "protegida",
        })),
      },
    ]);
    await user.click(screen.getByRole("button", { name: /Módulo completo/ }));
    const recorrido = screen.getByRole("list", { name: "Recorrido del pago" });
    expect(recorrido).toHaveTextContent("1 parte liberada");
    expect(recorrido).toHaveTextContent("Sesión 1 · 100,00 Bs");
    expect(recorrido).toHaveTextContent("4 partes protegidas");
  });

  it("resume y filtra los pagos protegidos y liberados", async () => {
    const { user } = abrir([
      pago({ id: "p1" }),
      pago({
        id: "l1",
        titulo: "Sesión 2 de 5 · Regulación de metas",
        estado: "liberado",
        partes: [{ sesion: 2, estado: "liberada", monto: bs(15000) }],
      }),
      COMPLETO,
    ]);
    expect(
      screen.getByRole("region", { name: "Protegidos" }),
    ).toHaveTextContent("4 sesiones");
    expect(screen.getByRole("region", { name: "Liberados" })).toHaveTextContent(
      "3 sesiones",
    );
    const lista = () => screen.getByRole("list", { name: "Tus pagos" });
    expect(within(lista()).getAllByRole("listitem")).toHaveLength(3);
    await user.click(screen.getByRole("button", { name: "Liberados (1)" }));
    expect(within(lista()).getAllByRole("listitem")).toHaveLength(1);
    expect(lista()).toHaveTextContent("Sesión 2 de 5");
    await user.click(screen.getByRole("button", { name: "Protegidos (2)" }));
    expect(within(lista()).getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getByText("2 pagos")).toBeInTheDocument();
  });

  it("el detalle cuenta el recorrido del dinero y lleva a la sesión", async () => {
    const pagado = pago({ id: "p1", sesionId: "s3" });
    const { user, props } = abrir([pagado]);
    await user.click(screen.getByRole("button", { name: /Sesión 3 de 5/ }));
    expect(
      screen.getByRole("heading", { name: "Tu pago está protegido" }),
    ).toBeInTheDocument();
    const pasos = within(
      screen.getByRole("list", { name: "Recorrido del pago" }),
    ).getAllByRole("listitem");
    expect(pasos[0]).toHaveTextContent("Hecho: Pagaste");
    expect(pasos[0]).toHaveTextContent("Con tarjeta");
    expect(pasos[1]).toHaveTextContent("Ahora: Protegido");
    expect(pasos[2]).toHaveTextContent("Pendiente: Liberado");
    expect(screen.getByText("Pagaste con tarjeta")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Ver mi sesión" }));
    expect(props.onAbrir).toHaveBeenCalledWith(pagado, "sesion");
    await user.click(screen.getByRole("button", { name: "Mis pagos" }));
    expect(screen.getByRole("list", { name: "Tus pagos" })).toBeInTheDocument();
  });

  it("un pago congelado lleva al caso y uno devuelto, a agendar de nuevo", async () => {
    const congelado = pago({ id: "c", estado: "congelado", sesionId: "s3" });
    const devuelto = pago({
      id: "d",
      titulo: "Sesión 4 de 5 · Regulación de metas",
      estado: "devuelto",
      moduloId: "regulacion-de-metas",
    });
    const { user, props } = abrir([congelado, devuelto]);
    await user.click(screen.getByRole("button", { name: /Sesión 3 de 5/ }));
    expect(
      screen.getByRole("heading", { name: "Tu pago está congelado" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("list", { name: "Recorrido del pago" }),
    ).toHaveTextContent("Ahora: Congelado");
    await user.click(screen.getByRole("button", { name: "Ver mi caso" }));
    expect(props.onAbrir).toHaveBeenCalledWith(congelado, "caso");

    await user.click(screen.getByRole("button", { name: "Mis pagos" }));
    await user.click(screen.getByRole("button", { name: /Sesión 4 de 5/ }));
    expect(
      screen.getByRole("heading", { name: "Te devolvimos el 100 %" }),
    ).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/POR DEFINIR|\[/);
    await user.click(screen.getByRole("button", { name: "Agendar de nuevo" }));
    expect(props.onAbrir).toHaveBeenCalledWith(devuelto, "agendar");
  });

  it("el comprobante se descarga con la función de imprimir", async () => {
    const imprimir = vi.spyOn(window, "print").mockImplementation(() => {});
    const { user } = abrir([pago({ id: "p1" })]);
    await user.click(screen.getByRole("button", { name: /Sesión 3 de 5/ }));
    await user.click(
      screen.getByRole("button", { name: "Descargar comprobante" }),
    );
    expect(imprimir).toHaveBeenCalledOnce();
    imprimir.mockRestore();
  });

  it("sin pagos lo dice y lleva a los módulos", async () => {
    const { user, props } = abrir([]);
    expect(
      screen.getByRole("heading", { name: "Todavía no tienes pagos" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Ver módulos" }));
    expect(props.onModulos).toHaveBeenCalled();
  });

  it("muestra la carga y el error con «Reintentar»", async () => {
    const onReintentar = vi.fn();
    const { user } = abrir([], {
      error: "No pudimos cargar tus pagos.",
      onReintentar,
    });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "No pudimos cargar tus pagos.",
    );
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(onReintentar).toHaveBeenCalled();
  });

  it("muestra que está cargando", () => {
    abrir([], { cargando: true });
    expect(screen.getByRole("status")).toHaveTextContent("Cargando");
  });
});

describe("página Mis pagos", () => {
  it("CP-G-10: una sesión pagada antes de un cambio de precio conserva lo que pagó", async () => {
    seedAccount();
    expect(SESSION_PRICE_USD).not.toBe(2);
    saveBooking(session(1, "funded", { amount: 2 }));
    saveBooking(
      session(2, "released", { sessionAt: "2026-09-29T23:00:00.000Z" }),
    );
    const user = openApp("#/pagos");
    const lista = screen.getByRole("list", { name: "Tus pagos" });
    const fila = within(lista).getByRole("button", { name: /Sesión 1 de 5/ });
    expect(fila).toHaveTextContent("2,00");
    expect(fila).toHaveTextContent("Protegido");
    expect(
      within(lista).getByRole("button", { name: /Sesión 2 de 5/ }),
    ).toHaveTextContent("Liberado");
    expect(document.body).not.toHaveTextContent(/USDC|escrow/i);
    await user.click(fila);
    expect(
      screen.getByRole("heading", { name: "Tu pago está protegido" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Ver mi sesión" }));
    expect(window.location.hash).toBe("#/sesion/CSESION1");
    expect(MODULE.id).toBeTruthy();
  });
});
