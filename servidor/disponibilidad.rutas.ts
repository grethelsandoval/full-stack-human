import { ruta, type Ruta } from "./comun/rutas.ts";
import type { Trabajo } from "./comun/tipos.ts";
import { fijarCasilla, verCalendario } from "./disponibilidad.ts";

export const rutas: Ruta[] = [
  ruta("GET", "/api/profesional/calendario", "profesional", (contexto, peticion) =>
    verCalendario(contexto, peticion.consulta.get("semana")),
  ),
  ruta("PUT", "/api/profesional/casillas", "profesional", (contexto, peticion) =>
    fijarCasilla(contexto, peticion.cuerpo),
  ),
];

export const trabajos: Trabajo[] = [];
