import type { Ruta } from "./comun/rutas.ts";
import { ruta } from "./comun/rutas.ts";
import type { Trabajo } from "./comun/tipos.ts";
import { pendientes, recibir, responder } from "./empresas.ts";

export const rutas: Ruta[] = [
  ruta("POST", "/api/empresas", "publica", (contexto, { cuerpo, cabeceras }) =>
    recibir(contexto, cuerpo, cabeceras),
  ),
  ruta("GET", "/api/admin/empresas", "administracion", (contexto) =>
    pendientes(contexto),
  ),
  ruta(
    "POST",
    "/api/admin/empresas/:id/respondido",
    "administracion",
    (contexto, { parametros }) => responder(contexto, parametros.id),
  ),
];

export const trabajos: Trabajo[] = [];
