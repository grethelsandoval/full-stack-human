import { beforeEach, describe, expect, it } from "vitest";
import { MODULE, openApp, seedAccount, session } from "./preparar";
import { saveBooking } from "../bookings";

const PROHIBIDO =
  /USDC|wallet|escrow|blockchain|testnet|stellar|\bgas\b|1 a 1|web3|cripto/i;

/** Todas las rutas del builder. El precio, cuando se ve, es el del alumno. */
const PANTALLAS: [string, string][] = [
  ["panel", "#/"],
  ["check", "#/check"],
  ["preguntas del check", "#/check/preguntas"],
  ["resultado del check", "#/check/resultado"],
  ["módulos", "#/modulos"],
  ["detalle del módulo", `#/modulo/${MODULE.id}`],
  ["agendar", `#/agendar/${MODULE.id}`],
  ["pagar", `#/pagar/${MODULE.id}`],
  ["recarga", `#/recarga/${MODULE.id}`],
  ["sesión", "#/sesion/CSESION1"],
  ["reprogramar", "#/sesion/CSESION1/reprogramar"],
  ["confirmar", "#/sesion/CSESION1/confirmar"],
  ["liberada", "#/sesion/CSESION1/liberada"],
  ["sesiones", "#/sesiones"],
  ["reclamar", `#/reclamar/${MODULE.id}`],
  ["credenciales", "#/credenciales"],
  ["credencial", `#/credencial/${MODULE.id}`],
  ["perfil", "#/perfil"],
  ["mi módulo", `#/mi-modulo/${MODULE.id}`],
  ["problema", "#/problema/CSESION1"],
  ["calendario", "#/calendario"],
  ["pagos", "#/pagos"],
  ["avisos", "#/avisos"],
  ["pruebas", "#/pruebas"],
  ["datos", "#/datos"],
  ["ayuda", "#/ayuda"],
  ["privacidad", "#/privacidad"],
  ["términos", "#/terminos"],
];

describe("Transversal", () => {
  beforeEach(seedAccount);

  const abrir = (hash: string) => {
    saveBooking(session(1, "funded", { moneda: "BOB", amount: 150 }));
    openApp(hash);
  };

  it.each(PANTALLAS)(
    "CP-P-01: sin palabras de cripto ni «1 a 1» en %s",
    (_nombre, hash) => {
      abrir(hash);
      expect(document.body).not.toHaveTextContent(PROHIBIDO);
    },
  );

  it("CP-P-01: dice «sesiones individuales» y el precio va en la moneda del alumno", () => {
    abrir("#/terminos");
    expect(document.body).toHaveTextContent(/sesiones individuales/i);
    expect(document.body).not.toHaveTextContent(PROHIBIDO);

    abrir("#/sesion/CSESION1");
    expect(document.body).toHaveTextContent(/150 Bs protegidos/);
    expect(document.body).not.toHaveTextContent(PROHIBIDO);

    abrir("#/pagos");
    expect(document.body).toHaveTextContent(/150 Bs/);
    expect(document.body).not.toHaveTextContent(PROHIBIDO);
  });
});
