import { noEncontrado } from "./comun/errores.ts";
import { redHorizon } from "./comun/red-horizon.ts";
import type { RedStellar } from "./comun/red-stellar.ts";
import { ruta, type Ruta } from "./comun/rutas.ts";
import type { Trabajo } from "./comun/tipos.ts";
import { cargarFondosDePrueba, entornoDeFondos } from "./fondos-prueba.ts";

/** Las pruebas ponen aquí la red simulada. Sin esto se usa Horizon. */
let redInyectada: RedStellar | null = null;

export function usarRed(red: RedStellar | null) {
  redInyectada = red;
}

export const rutas: Ruta[] = [
  ruta("POST", "/api/fondos-prueba", "builder", (ctx) => {
    const entorno = entornoDeFondos();
    if (!entorno) throw noEncontrado();
    const red = redInyectada ?? redHorizon(entorno.clave);
    return cargarFondosDePrueba(ctx, red, entorno.emisor);
  }),
];

export const trabajos: Trabajo[] = [];
