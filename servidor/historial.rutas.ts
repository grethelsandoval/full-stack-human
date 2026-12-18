import { listar } from "./historial.ts";
import { ruta, type Ruta } from "./comun/rutas.ts";
import type { Trabajo } from "./comun/tipos.ts";

export const rutas: Ruta[] = [
  ruta(
    "GET",
    "/api/admin/historial",
    "administracion",
    (contexto, peticion) => listar(contexto, peticion.consulta),
  ),
];

export const trabajos: Trabajo[] = [];
