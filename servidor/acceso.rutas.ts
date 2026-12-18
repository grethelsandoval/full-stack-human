import { leerPrimerAcceso, primerAcceso, yo } from "./acceso.ts";
import { ruta, type Ruta } from "./comun/rutas.ts";
import type { Trabajo } from "./comun/tipos.ts";

export const rutas: Ruta[] = [
  ruta("GET", "/api/yo", ["builder", "profesional", "administracion"], (c) =>
    yo(c),
  ),
  ruta(
    "POST",
    "/api/yo/primer-acceso",
    ["builder", "profesional"],
    (contexto, { cuerpo }) => primerAcceso(contexto, leerPrimerAcceso(cuerpo)),
  ),
];
export const trabajos: Trabajo[] = [];
