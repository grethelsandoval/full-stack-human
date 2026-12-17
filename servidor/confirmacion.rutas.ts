import { ruta, type Ruta } from "./comun/rutas.ts";
import type { Trabajo } from "./comun/tipos.ts";
import {
  confirmar,
  iniciar,
  registrarFalta,
  trabajos as trabajosDeSesiones,
} from "./confirmacion.ts";

export const rutas: Ruta[] = [
  ruta(
    "POST",
    "/api/sesiones/:id/iniciar",
    "profesional",
    (contexto, { parametros }) => iniciar(contexto, parametros.id),
  ),
  ruta(
    "POST",
    "/api/sesiones/:id/falta",
    "profesional",
    (contexto, { parametros }) => registrarFalta(contexto, parametros.id),
  ),
  ruta(
    "POST",
    "/api/sesiones/:id/confirmar",
    "builder",
    (contexto, { parametros }) => confirmar(contexto, parametros.id),
  ),
];

export const trabajos: Trabajo[] = trabajosDeSesiones;
