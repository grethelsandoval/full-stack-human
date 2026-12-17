import type { CryptoKey } from "jose";
import { VARIABLE_PRIVADA, clavePrivadaDePase } from "../compartido/pase.ts";
import { ErrorApi } from "./comun/errores.ts";
import { ruta, type Ruta } from "./comun/rutas.ts";
import type { Trabajo } from "./comun/tipos.ts";
import { paseCheck } from "./pase-check.ts";

const noDisponible = () =>
  new ErrorApi("no_disponible", 503, "El check no está disponible por ahora.");

// La clave se importa una vez por valor de la variable.
let guardada: { valor: string; clave: Promise<CryptoKey> } | undefined;

function clave(): Promise<CryptoKey> {
  const valor = process.env[VARIABLE_PRIVADA];
  // Sin clave, el resto de la app sigue: solo el check queda sin pase.
  if (!valor) throw noDisponible();
  if (guardada?.valor !== valor) {
    guardada = {
      valor,
      clave: clavePrivadaDePase({ [VARIABLE_PRIVADA]: valor }),
    };
  }
  return guardada.clave;
}

export const rutas: Ruta[] = [
  ruta("POST", "/api/pase-check", "builder", async (contexto) =>
    paseCheck(contexto, await clave()),
  ),
];
export const trabajos: Trabajo[] = [];
