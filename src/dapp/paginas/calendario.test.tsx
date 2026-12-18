import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { saveBooking } from "../bookings";
import { MODULE, openApp, seedAccount, session } from "../flujo/preparar";
import Calendar, { type SesionCalendario } from "../screens/Calendar";

const AHORA = new Date("2026-10-01T15:00:00.000Z"); // jueves

function sesion(
  datos: Partial<SesionCalendario> & Pick<SesionCalendario, "id">,
): SesionCalendario {
  return {
    iniciaEn: new Date("2026-10-06T23:30:00.000Z"),
    minutos: 45,
    titulo: "Sesión 1 de 5 · Regulación de metas",
    profesional: "Profesional 1",
    estado: "programada",
    ...datos,
  };
}

function abrir(
  sesiones: SesionCalendario[],
  extra: Partial<Parameters<typeof Calendar>[0]> = {},
) {
  const props = {
    sesiones,
    zona: "America/La_Paz",
    ahora: AHORA,
    enlaceSesion: (id: string) => `https://app.ejemplo.com/app#/sesion/${id}`,
    onVolver: vi.fn(),
    onAbrirSesion: vi.fn(),
    onReprogramar: vi.fn(),
    onModulos: vi.fn(),
    ...extra,
  };
  const user = userEvent.setup();
  render(<Calendar {...props} />);
  return { user, props };
}

const decodificar = (href: string) =>
  decodeURIComponent(href.slice(href.indexOf(",") + 1));

describe("Mi calendario", () => {
  it("CP-F-04: muestra la hora en la zona de quien mira y el evento descargado va en UTC con un título neutro", () => {
    abrir([sesion({ id: "s1" })]);
    expect(screen.getByText(/tu hora local/)).toHaveTextContent(
      "America/La_Paz",
    );
    const detalle = screen.getByRole("region", { name: "Sesión elegida" });
    expect(detalle).toHaveTextContent("19:30");
    expect(detalle).toHaveTextContent("Martes 6 oct 2026");

    const ics = screen.getByRole("link", { name: "Archivo .ics" });
    expect(ics).toHaveAttribute("download");
    const texto = decodificar(ics.getAttribute("href")!);
    expect(texto).toContain("DTSTART:20261006T233000Z");
    expect(texto).toContain("DTEND:20261007T001500Z");
    expect(texto).toContain("SUMMARY:Sesión en Full Stack Human");
    expect(texto).not.toMatch(/Regulación|Profesional 1/);
    expect(texto.replace(/\r\n /g, "")).toContain(
      "https://app.ejemplo.com/app#/sesion/s1",
    );

    const google = screen.getByRole("link", { name: "Google Calendar" });
    expect(google.getAttribute("href")).toContain(
      "dates=20261006T233000Z%2F20261007T001500Z",
    );
    expect(google.getAttribute("href")).not.toMatch(/Regulaci/);
    expect(
      screen.getByRole("link", { name: "Outlook" }).getAttribute("href"),
    ).toContain("startdt=2026-10-06T23%3A30%3A00Z");
  });

  it("CP-F-04: en otra zona, la misma sesión cae en otro día y otra hora", () => {
    abrir([sesion({ id: "s1" })], { zona: "Europe/Madrid" });
    const detalle = screen.getByRole("region", { name: "Sesión elegida" });
    expect(detalle).toHaveTextContent("01:30");
    expect(detalle).toHaveTextContent("Miércoles 7 oct 2026");
    const ics = screen.getByRole("link", { name: "Archivo .ics" });
    expect(decodificar(ics.getAttribute("href")!)).toContain(
      "DTSTART:20261006T233000Z",
    );
  });

  it("cada sesión dice su estado con texto, no solo con color", () => {
    abrir([
      sesion({ id: "s1", estado: "confirmada" }),
      sesion({
        id: "s2",
        estado: "programada",
        iniciaEn: new Date("2026-10-08T23:00:00.000Z"),
        titulo: "Sesión 2 de 5 · Regulación de metas",
      }),
    ]);
    const semana = screen.getByRole("list", { name: "Días de la semana" });
    expect(
      within(semana).getByRole("button", { name: /Sesión 1 de 5.*Confirmada/ }),
    ).toHaveTextContent("19:30");
    expect(
      within(semana).getByRole("button", { name: /Sesión 2 de 5.*Programada/ }),
    ).toHaveTextContent("19:00");
  });

  it("abre la próxima sesión con su siguiente paso", async () => {
    const { user, props } = abrir([
      sesion({
        id: "pasada",
        estado: "confirmada",
        iniciaEn: new Date("2026-09-29T23:00:00.000Z"),
      }),
      sesion({ id: "s2", titulo: "Sesión 2 de 5 · Regulación de metas" }),
    ]);
    const detalle = screen.getByRole("region", { name: "Sesión elegida" });
    expect(detalle).toHaveTextContent("Sesión 2 de 5");
    expect(detalle).toHaveTextContent("45 minutos · con Profesional 1");
    await user.click(
      within(detalle).getByRole("button", { name: "Reprogramar" }),
    );
    expect(props.onReprogramar).toHaveBeenCalledWith("s2");
    await user.click(
      within(detalle).getByRole("button", { name: "Ver mi sesión" }),
    );
    expect(props.onAbrirSesion).toHaveBeenCalledWith("s2");
  });

  it("el siguiente paso cambia con el estado de la sesión", async () => {
    const { user } = abrir([
      sesion({
        id: "c",
        estado: "confirmada",
        iniciaEn: new Date("2026-09-29T23:00:00.000Z"),
      }),
      sesion({
        id: "i",
        estado: "iniciada",
        iniciaEn: new Date("2026-09-30T23:00:00.000Z"),
      }),
    ]);
    await user.click(screen.getByRole("button", { name: /Confirmada/ }));
    const detalle = screen.getByRole("region", { name: "Sesión elegida" });
    expect(detalle).toHaveTextContent(
      "La confirmaste y tu pago se liberó. No tienes nada pendiente.",
    );
    expect(
      within(detalle).queryByRole("link", { name: "Archivo .ics" }),
    ).toBeNull();
    await user.click(screen.getByRole("button", { name: /Iniciada/ }));
    expect(detalle).toHaveTextContent(
      "Tu profesional la inició. Si ya terminó, confírmala.",
    );
  });

  it("se mueve entre semanas", async () => {
    const { user } = abrir([
      sesion({ id: "s1" }),
      sesion({ id: "s3", iniciaEn: new Date("2026-10-20T23:00:00.000Z") }),
    ]);
    expect(
      screen.getByRole("heading", { name: /Semana del lunes 5/ }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Semana siguiente" }));
    await user.click(screen.getByRole("button", { name: "Semana siguiente" }));
    expect(
      screen.getByRole("heading", { name: /Semana del lunes 19/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Programada/ }),
    ).toHaveTextContent("19:00");
  });

  it("al agregarla a otro calendario confirma que quedó guardada", async () => {
    const { user } = abrir([sesion({ id: "s1" })]);
    await user.click(screen.getByRole("link", { name: "Archivo .ics" }));
    expect(screen.getByRole("status")).toHaveTextContent(
      "Listo. La sesión quedó en tu calendario, con el enlace a la app para entrar.",
    );
  });

  it("sin sesiones lo dice y lleva a los módulos", async () => {
    const { user, props } = abrir([]);
    expect(
      screen.getByRole("heading", { name: "Todavía no tienes sesiones" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Ver módulos" }));
    expect(props.onModulos).toHaveBeenCalled();
  });

  it("muestra la carga y el error con «Reintentar»", async () => {
    const onReintentar = vi.fn();
    const { user } = abrir([], {
      error: "No pudimos cargar tu calendario.",
      onReintentar,
    });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "No pudimos cargar tu calendario.",
    );
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(onReintentar).toHaveBeenCalled();
  });

  it("muestra que está cargando", () => {
    abrir([], { cargando: true });
    expect(screen.getByRole("status")).toHaveTextContent("Cargando");
  });
});

describe("página Mi calendario", () => {
  it("una sesión confirmada cuyo pago falta liberar no dice que se liberó", () => {
    seedAccount();
    saveBooking(session(1, "approved"));
    openApp("#/calendario");
    const detalle = screen.getByRole("region", { name: "Sesión elegida" });
    expect(detalle).toHaveTextContent("Confirmada");
    expect(detalle).not.toHaveTextContent("se liberó");
    expect(detalle).toHaveTextContent("Falta terminar de liberar el pago");
    expect(
      within(detalle).getByRole("button", { name: "Ver mi sesión" }),
    ).toBeInTheDocument();
  });

  it("muestra las sesiones pagadas del builder", async () => {
    seedAccount();
    saveBooking(
      session(1, "released", { sessionAt: "2026-09-29T23:00:00.000Z" }),
    );
    saveBooking(session(2, "funded"));
    const user = openApp("#/calendario");
    const detalle = screen.getByRole("region", { name: "Sesión elegida" });
    expect(detalle).toHaveTextContent(`Sesión 2 de 5 · ${MODULE.skill}`);
    expect(detalle).toHaveTextContent(MODULE.psychologist.name);
    await user.click(
      within(detalle).getByRole("button", { name: "Ver mi sesión" }),
    );
    expect(window.location.hash).toBe("#/sesion/CSESION2");
  });
});
