import type { CryptoKey } from "jose";
import { VARIABLE_PRIVADA, clavePrivadaDePase } from "../compartido/pase.ts";
import { ruta, type Ruta } from "./comun/rutas.ts";
import type { Trabajo } from "./comun/tipos.ts";
import { pasePacientes } from "./pase-pacientes.ts";

// La clave se importa una vez por valor de la variable.
let guardada: { valor: string; clave: Promise<CryptoKey> } | undefined;

function clave(): Promise<CryptoKey> | null {
  const valor = process.env[VARIABLE_PRIVADA];
  if (!valor) return null;
  if (guardada?.valor !== valor) {
    guardada = {
      valor,
      clave: clavePrivadaDePase({ [VARIABLE_PRIVADA]: valor }),
    };
  }
  return guardada.clave;
}

export const rutas: Ruta[] = [
  ruta(
    "POST",
    "/api/profesional/pase-pacientes",
    "profesional",
    async (contexto) => pasePacientes(contexto, await clave()),
  ),
];
export const trabajos: Trabajo[] = [];
