import { ruta, type Ruta } from "./comun/rutas.ts";
import type { Trabajo } from "./comun/tipos.ts";
import { agregar, darDeBaja, listar } from "./profesionales.ts";

export const rutas: Ruta[] = [
  ruta("GET", "/api/admin/profesionales", "administracion", (contexto) =>
    listar(contexto),
  ),
  ruta("POST", "/api/admin/profesionales", "administracion", (contexto, peticion) =>
    agregar(contexto, peticion.cuerpo),
  ),
  ruta(
    "POST",
    "/api/admin/profesionales/:id/baja",
    "administracion",
    (contexto, peticion) => darDeBaja(contexto, peticion.parametros.id),
  ),
];

export const trabajos: Trabajo[] = [];
