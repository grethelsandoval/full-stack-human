import { cleanup, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadBookings, saveBooking } from "../bookings";
import {
  ANA,
  button,
  MODULE,
  noButton,
  openApp,
  seedAccount,
  seedReleased,
  session,
  setModule,
} from "../flujo/preparar";
import { saveName } from "../profile";

const loProximo = () => screen.getByRole("region", { name: "Lo próximo" });
/** La única tarjeta de «Lo próximo». */
const tarjeta = () => {
  const tarjetas = within(loProximo()).getAllByRole("article");
  expect(tarjetas).toHaveLength(1);
  return tarjetas[0];
};
const principal = () => screen.getByRole("region", { name: "Ahora" });
const filas = () =>
  within(screen.getByRole("list", { name: /^Tus \d+ sesiones$/ })).getAllByRole(
    "listitem",
  );
const link = (name: string | RegExp) => screen.getByRole("link", { name });

const COMPLETO = { alcance: "completo" } as const;
const FALTA = {
  psychologistMarkedAt: "2026-10-06T23:02:00.000Z",
  studentAbsentAt: "2026-10-06T23:20:00.000Z",
  absences: 1,
};

describe("Panel principal", () => {
  it("sin check: solo «Haz el Human Stack Check»", async () => {
    saveName(ANA, "Ana Rojas");
    const user = openApp();
    await user.click(button("Hacerlo más tarde"));
    expect(tarjeta()).toHaveTextContent("Empieza por saber dónde estás");
    expect(within(tarjeta()).getByRole("button")).toHaveAccessibleName(
      "Haz el Human Stack Check",
    );
    expect(screen.queryByText(/sesiones confirmadas/)).toBeNull();
  });

  describe("con cuenta y check", () => {
    beforeEach(seedAccount);

    it("con check y sin módulo: sugiere su capa más baja", async () => {
      const user = openApp();
      expect(tarjeta()).toHaveTextContent("Según tu check");
      // Respuestas de seedAccount: la capa más baja es Firewall.
      expect(tarjeta()).toHaveTextContent(
        "Te sugerimos entrenar tu capa Firewall",
      );
      expect(tarjeta()).toHaveTextContent(MODULE.skill);
      await user.click(button("Explorar módulos sugeridos"));
      expect(window.location.hash).toBe("#/modulos");
    });

    it("CP-C-01: con sesión agendada muestra fecha y hora en su zona horaria", () => {
      saveBooking(session(1));
      openApp();
      const proxima = within(loProximo()).getByRole("article", {
        name: "Tu próxima sesión · Sesión 1 de 5",
      });
      expect(tarjeta()).toBe(proxima);
      // 23:00 UTC es 19:00 en La Paz.
      expect(proxima).toHaveTextContent("Martes 6 de octubre, 19:00");
      expect(proxima).toHaveTextContent(
        `En tu hora local · ${MODULE.skill} · 45 minutos por Google Meet`,
      );
    });

    it("CP-C-01: la hora sigue la zona de quien reservó", () => {
      saveBooking(session(1, "funded", { timezone: "Europe/Madrid" }));
      openApp();
      expect(tarjeta()).toHaveTextContent("Miércoles 7 de octubre, 01:00");
    });

    it("sesión por agendar: lleva a agendar la siguiente", async () => {
      seedReleased(2);
      const user = openApp();
      expect(tarjeta()).toHaveTextContent("Agenda tu sesión 3 de 5");
      await user.click(button("Agendar mi próxima sesión"));
      expect(window.location.hash).toBe(`#/agendar/${MODULE.id}`);
    });

    it("módulo terminado: crea su certificado", async () => {
      seedReleased(5);
      const user = openApp();
      expect(tarjeta()).toHaveTextContent("Llegaste a la cima");
      expect(tarjeta()).toHaveTextContent(`Terminaste ${MODULE.skill}`);
      await user.click(button("Crear mi certificado"));
      expect(window.location.hash).toBe(`#/credencial/${MODULE.id}`);
    });

    it("módulo de 3 sesiones: el camino tiene 3 pasos", () => {
      setModule({ sessions: 3 });
      seedReleased(1);
      openApp();
      const camino = screen.getByRole("region", {
        name: "Tu camino a la cima",
      });
      expect(camino).toHaveTextContent("1 de 3 sesiones confirmadas");
      expect(within(camino).getAllByRole("listitem")).toHaveLength(3);
      expect(tarjeta()).toHaveTextContent("Agenda tu sesión 2 de 3");
    });

    it("a 11 minutos todavía no avisa", () => {
      saveBooking(session(1));
      vi.setSystemTime(new Date("2026-10-06T22:49:00.000Z"));
      openApp();
      expect(screen.queryByText(/Tu sesión empieza en/)).toBeNull();
    });

    it("a 10 minutos el aviso lleva a la sesión", async () => {
      saveBooking(session(1));
      vi.setSystemTime(new Date("2026-10-06T22:50:00.000Z"));
      const user = openApp();
      expect(screen.getByRole("status")).toHaveTextContent(
        "Tu sesión empieza en 10 minutos",
      );
      await user.click(button("Entrar a mi sesión"));
      expect(window.location.hash).toBe("#/sesion/CSESION1");
    });

    it("no repite el logo ni el perfil de la barra y enlaza sus sesiones", () => {
      openApp();
      const main = screen.getByRole("main");
      expect(within(main).queryByRole("button", { name: "Perfil" })).toBeNull();
      expect(within(main).queryByText("Full Stack Human")).toBeNull();
      expect(within(main).queryByText(/Stellar|Testnet/)).toBeNull();
      expect(link("Mis sesiones")).toHaveAttribute("href", "#/sesiones");
      expect(link(/Certificados/)).toHaveAttribute("href", "#/credenciales");
      expect(within(main).queryByText(/Terapia/)).toBeNull();
    });

    it("el camino abre «Mi módulo»", async () => {
      seedReleased(1);
      const user = openApp();
      await user.click(button("Ver mi módulo"));
      expect(window.location.hash).toBe(`#/mi-modulo/${MODULE.id}`);
      expect(
        screen.getByRole("heading", { level: 1, name: MODULE.skill }),
      ).toBeInTheDocument();
    });
  });
});

describe("Mi módulo", () => {
  beforeEach(seedAccount);
  const abrir = () => openApp(`#/mi-modulo/${MODULE.id}`);

  it("muestra la próxima sesión y todas las sesiones con su estado", () => {
    seedReleased(2);
    saveBooking(session(3));
    abrir();
    expect(principal()).toHaveTextContent("Tu próxima sesión");
    expect(principal()).toHaveTextContent("Martes 6 de octubre, 19:00");
    expect(principal()).toHaveTextContent("Sesión 3 de 5 · 45 minutos");
    expect(screen.getByText("2 de 5 sesiones confirmadas")).toBeInTheDocument();
    const estados = filas().map((fila) => fila.textContent);
    expect(estados).toHaveLength(5);
    expect(estados[0]).toMatch(/Confirmada/);
    expect(estados[1]).toMatch(/Confirmada/);
    expect(estados[2]).toMatch(/Programada/);
    expect(estados[3]).toMatch(/Por agendar/);
    expect(estados[4]).toMatch(/Se habilita al completar la anterior/);
  });

  it("por agendar: «Agendar la siguiente»", async () => {
    seedReleased(3);
    const user = abrir();
    expect(principal()).toHaveTextContent("Agenda tu sesión 4 de 5");
    await user.click(button("Agendar la siguiente"));
    expect(window.location.hash).toBe(`#/agendar/${MODULE.id}`);
  });

  it("primera sesión: ahí responde las pruebas", () => {
    saveBooking(session(1));
    abrir();
    expect(principal()).toHaveTextContent("Tu primera sesión");
    expect(principal()).toHaveTextContent(/respondes dos pruebas/);
    expect(
      screen.getByRole("region", { name: "Mis pruebas" }),
    ).toHaveTextContent("Pendientes");
  });

  it("falta su confirmación: la profesional la inició", async () => {
    seedReleased(2);
    saveBooking(
      session(3, "funded", {
        psychologistMarkedAt: "2026-10-06T23:02:00.000Z",
      }),
    );
    vi.setSystemTime(new Date("2026-10-06T23:50:00.000Z"));
    const user = abrir();
    expect(principal()).toHaveTextContent("¿Ya realizaste tu sesión 3?");
    expect(filas()[2]).toHaveTextContent("Iniciada");
    await user.click(button("Ya realicé mi sesión"));
    expect(window.location.hash).toBe("#/sesion/CSESION3/confirmar");
  });

  it("sin que la profesional la inicie no pide confirmar", () => {
    saveBooking(session(1));
    vi.setSystemTime(new Date("2026-10-06T23:50:00.000Z"));
    abrir();
    noButton("Ya realicé mi sesión");
  });

  it("CP-G-11: con el módulo completo pagado, «No pagas de nuevo» y se libera por sesión", async () => {
    saveBooking(session(1, "released", COMPLETO));
    const user = abrir();
    expect(principal()).toHaveTextContent("Módulo completo · ya pagado");
    expect(principal()).toHaveTextContent("Agenda tu sesión 2 de 5");
    expect(principal()).toHaveTextContent(
      "No pagas de nuevo: ya pagaste las 5 sesiones.",
    );
    // Solo se liberó la parte de la sesión 1; el resto sigue protegido.
    expect(principal()).toHaveTextContent(
      "Liberado: 1 de 5 sesiones. El resto sigue protegido.",
    );
    expect(filas()[0]).toHaveTextContent("Confirmada");
    for (const fila of filas().slice(1))
      expect(fila).not.toHaveTextContent("Confirmada");
    expect(link("Ver mi pago")).toHaveAttribute("href", "#/pagos");
    await user.click(button("Agendar la siguiente"));
    expect(window.location.hash).toBe(`#/agendar/${MODULE.id}`);
  });

  it("CP-G-11: pagando por sesión no dice «No pagas de nuevo»", () => {
    saveBooking(session(1, "released"));
    abrir();
    expect(principal()).not.toHaveTextContent(/No pagas de nuevo/);
  });

  it("CP-H-16: módulo completo y segunda falta, aunque sea en otra sesión: «Abandonado»", async () => {
    saveBooking(session(1, "released", COMPLETO));
    // Faltó a la 2 y la repuso; después faltó a la 3.
    saveBooking(session(2, "released", { ...COMPLETO, absences: 1 }));
    saveBooking(session(3, "released", { ...COMPLETO, ...FALTA }));
    const user = abrir();
    expect(principal()).toHaveTextContent(
      "Este módulo quedó como «Abandonado»",
    );
    expect(principal()).toHaveTextContent("Se liberó lo que quedaba retenido");
    expect(principal()).toHaveTextContent(/Coordina con tu profesional/);
    noButton(/Agendar/);
    expect(screen.queryByRole("link", { name: /Agendar/ })).toBeNull();
    expect(filas()[2]).toHaveTextContent("No realizada");
    for (const fila of filas().slice(3)) {
      expect(fila).toHaveTextContent("Cerrada");
      expect(fila).toHaveTextContent("Ya no se puede agendar");
    }
    expect(link("Pedir ayuda")).toHaveAttribute("href", "#/ayuda");
    await user.click(button("Ver otros módulos"));
    expect(window.location.hash).toBe("#/modulos");
  });

  it("CP-H-16: en el panel el módulo abandonado no ofrece agendar", () => {
    saveBooking(session(1, "released", COMPLETO));
    saveBooking(session(2, "released", { ...COMPLETO, absences: 1 }));
    saveBooking(session(3, "released", { ...COMPLETO, ...FALTA }));
    openApp();
    const camino = screen.getByRole("region", { name: "Tu camino a la cima" });
    expect(camino).toHaveTextContent("Abandonado");
    noButton(/Agendar/);
    expect(tarjeta()).not.toHaveTextContent(/Agenda tu sesión/);
    expect(loadBookings(ANA)).toHaveLength(3);
  });

  it.each([
    ["faltó en la sesión 3", 3],
    ["faltó en la última sesión", 5],
  ])(
    "CP-H-16: abandonado (%s), la dirección de agendar tampoco deja agendar",
    (_caso, ultima) => {
      for (let n = 1; n < ultima; n++)
        saveBooking(
          session(n, "released", {
            ...COMPLETO,
            absences: n === 2 ? 1 : 0,
          }),
        );
      saveBooking(session(ultima, "released", { ...COMPLETO, ...FALTA }));
      openApp(`#/agendar/${MODULE.id}`);
      expect(screen.queryByText(/Agenda tu sesión \d/)).toBeNull();
      noButton("Continuar al pago");
      expect(
        screen.getByText(/Coordina con tu profesional/),
      ).toBeInTheDocument();

      cleanup();
      openApp(`#/pagar/${MODULE.id}`);
      noButton("Continuar al pago");
      expect(screen.queryByText(/Agenda tu sesión \d/)).toBeNull();
    },
  );

  it("CP-H-16: pagando por sesión, dos faltas no abandonan el módulo", () => {
    saveBooking(session(1, "released", { absences: 1 }));
    saveBooking(session(2, "released", FALTA));
    abrir();
    expect(principal()).not.toHaveTextContent(/Abandonado/);
    expect(principal()).toHaveTextContent("Agenda tu sesión");
  });

  it("completado: crea su certificado", () => {
    seedReleased(5);
    abrir();
    expect(principal()).toHaveTextContent("Completaste el módulo");
    expect(principal()).toHaveTextContent("Tus 5 sesiones están confirmadas");
    expect(button("Crear mi certificado")).toBeInTheDocument();
  });

  it("módulo de 3 sesiones: lista 3, no 5", () => {
    setModule({ sessions: 3 });
    seedReleased(3);
    abrir();
    expect(filas()).toHaveLength(3);
    expect(principal()).toHaveTextContent("Tus 3 sesiones están confirmadas");
  });

  it("dice quién lo acompaña", () => {
    abrir();
    const quien = screen.getByRole("region", { name: "Quién te acompaña" });
    expect(quien).toHaveTextContent(MODULE.psychologist.name);
    expect(quien).toHaveTextContent("te acompaña en las 5 sesiones");
  });

  it("un módulo que no existe lo dice", () => {
    openApp("#/mi-modulo/no-existe");
    expect(screen.queryByRole("region", { name: "Ahora" })).toBeNull();
  });
});
