import { ruta, type Ruta } from "./comun/rutas.ts";
import type { Trabajo } from "./comun/tipos.ts";
import {
  enviar,
  guardarPreferencias,
  listar,
  marcarLeidos,
  preferencias,
  programar,
} from "./avisos.ts";

/** Reciben avisos el builder y la profesional; cada uno, solo los suyos. */
const CON_AVISOS = ["builder", "profesional"] as const;

export const rutas: Ruta[] = [
  ruta("GET", "/api/avisos", CON_AVISOS, async (contexto) => ({
    avisos: await listar(contexto, contexto.identidad),
  })),
  ruta("POST", "/api/avisos/leidos", CON_AVISOS, (contexto, { cuerpo }) =>
    marcarLeidos(contexto, contexto.identidad, cuerpo),
  ),
  // La profesional no elige: sus avisos son obligatorios.
  ruta("GET", "/api/avisos/preferencias", "builder", (contexto) =>
    preferencias(contexto, contexto.identidad),
  ),
  ruta("PUT", "/api/avisos/preferencias", "builder", (contexto, { cuerpo }) =>
    guardarPreferencias(contexto, contexto.identidad, cuerpo),
  ),
];

export const trabajos: Trabajo[] = [
  {
    nombre: "avisos",
    async ejecutar(contexto) {
      await programar(contexto);
      await enviar(contexto);
    },
  },
];
