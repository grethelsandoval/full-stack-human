import { ruta, type Ruta } from "./comun/rutas.ts";
import type { Trabajo } from "./comun/tipos.ts";
import { borrarCuenta, copia, editarPerfil } from "./datos-personales.ts";

const DESCARGA = {
  "cache-control": "no-store",
  "content-disposition": 'attachment; filename="mis-datos-fsh.json"',
};

export const rutas: Ruta[] = [
  ruta("PUT", "/api/yo", "builder", (contexto, { cuerpo }) =>
    editarPerfil(contexto, cuerpo),
  ),
  ruta("GET", "/api/yo/copia", "builder", async (contexto) =>
    Response.json(await copia(contexto), { headers: DESCARGA }),
  ),
  // Responde 204 y el cliente cierra la sesión.
  ruta("POST", "/api/yo/borrar", "builder", (contexto) =>
    borrarCuenta(contexto),
  ),
];
export const trabajos: Trabajo[] = [];
