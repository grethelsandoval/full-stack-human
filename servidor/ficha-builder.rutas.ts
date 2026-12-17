import { ruta, type Ruta } from "./comun/rutas.ts";
import type { Trabajo } from "./comun/tipos.ts";
import { builderDeSesion, verFicha } from "./ficha-builder.ts";

export const rutas: Ruta[] = [
  ruta(
    "GET",
    "/api/profesional/builders/:id",
    "profesional",
    (contexto, { parametros }) => verFicha(contexto, parametros.id),
  ),
  ruta(
    "GET",
    "/api/profesional/sesiones/:id/builder",
    "profesional",
    (contexto, { parametros }) => builderDeSesion(contexto, parametros.id),
  ),
];

export const trabajos: Trabajo[] = [];
