import { ruta, type Ruta } from "./comun/rutas.ts";
import type { Trabajo } from "./comun/tipos.ts";
import { verSemana, verSesion } from "./sesiones-profesional.ts";

export const rutas: Ruta[] = [
  ruta("GET", "/api/profesional/semana", "profesional", (contexto) =>
    verSemana(contexto),
  ),
  ruta(
    "GET",
    "/api/profesional/sesiones/:id",
    "profesional",
    (contexto, { parametros }) => verSesion(contexto, parametros.id),
  ),
];

export const trabajos: Trabajo[] = [];
