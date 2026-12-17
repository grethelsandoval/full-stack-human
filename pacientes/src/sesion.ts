import type { EstadoSesion } from "./rutas";

/**
 * Estado de la sesión de la profesional. Hasta que exista el ingreso con
 * segundo paso, nadie tiene sesión.
 */
export function useSesion(): EstadoSesion {
  return "sin-sesion";
}
