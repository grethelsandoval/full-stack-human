import { inRange, type Range } from "../src/dapp/admin.ts";
import { noValido } from "./comun/errores.ts";
import { ruta, type Ruta } from "./comun/rutas.ts";
import type { Trabajo } from "./comun/tipos.ts";
import { verMetricas } from "./metricas.ts";

/** Un día `2026-10-06`, o nada si no vino. Una fecha mal escrita no sigue. */
function leerRango(consulta: URLSearchParams): Range {
  const desde = consulta.get("desde");
  const hasta = consulta.get("hasta");
  try {
    inRange("2026-06-15T16:00:00.000Z", desde, hasta);
  } catch (error) {
    if (error instanceof RangeError) throw noValido(error.message);
    throw error;
  }
  if (desde && hasta && desde > hasta) {
    throw noValido("La fecha de inicio es posterior a la de fin.");
  }
  return { from: desde, to: hasta };
}

export const rutas: Ruta[] = [
  ruta("GET", "/api/admin/metricas", "administracion", (contexto, peticion) =>
    verMetricas(contexto, leerRango(peticion.consulta)),
  ),
];

export const trabajos: Trabajo[] = [];
