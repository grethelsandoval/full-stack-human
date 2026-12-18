/**
 * Qué pasarela usa este proceso. Las tareas de pago cambian solo este archivo.
 */
import {
  pasarelaApagada,
  pasarelaSimulada,
  type Pasarela,
} from "./conectores.ts";

/** Los pagos simulados solo corren si `PAGOS_SIMULADOS=si`. */
export function pasarelaDeEntorno(): Pasarela {
  return process.env.PAGOS_SIMULADOS === "si"
    ? pasarelaSimulada()
    : pasarelaApagada();
}
