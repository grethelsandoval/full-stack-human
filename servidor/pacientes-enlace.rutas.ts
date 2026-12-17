import { ruta, type Ruta } from "./comun/rutas.ts";
import type { Trabajo } from "./comun/tipos.ts";
import {
  comprobarFirmaDePacientes,
  entregarAPacientes,
  recibirDePacientes,
  RUTA_ENTRADA,
} from "./pacientes-enlace.ts";

export const rutas: Ruta[] = [
  ruta(
    "POST",
    RUTA_ENTRADA,
    "sistema",
    (contexto, peticion) => recibirDePacientes(contexto, peticion),
    (contexto, peticion) =>
      comprobarFirmaDePacientes(contexto.reloj(), peticion),
  ),
];

export const trabajos: Trabajo[] = [
  { nombre: "entregar-a-pacientes", ejecutar: entregarAPacientes },
];
