import { ruta, type Ruta } from "./comun/rutas.ts";
import type { Trabajo } from "./comun/tipos.ts";
import { verCobros } from "./cobros.ts";

export const rutas: Ruta[] = [
  ruta("GET", "/api/profesional/cobros", "profesional", (contexto) =>
    verCobros(contexto),
  ),
];

export const trabajos: Trabajo[] = [];
