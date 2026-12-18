import { ruta, type Ruta } from "./comun/rutas.ts";
import type { Trabajo } from "./comun/tipos.ts";
import { guardarPerfil, leerCambios, verPerfil } from "./perfil-profesional.ts";

export const rutas: Ruta[] = [
  ruta("GET", "/api/profesional/perfil", "profesional", (contexto) =>
    verPerfil(contexto),
  ),
  // Sin id en la ruta: solo se edita el perfil de quien tiene la sesión.
  ruta("PUT", "/api/profesional/perfil", "profesional", (contexto, { cuerpo }) =>
    guardarPerfil(contexto, leerCambios(cuerpo)),
  ),
];

export const trabajos: Trabajo[] = [];
