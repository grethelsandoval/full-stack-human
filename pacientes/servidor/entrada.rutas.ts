import { ruta, type Ruta } from "../../servidor/comun/rutas.ts";
import type { Trabajo } from "../../servidor/comun/tipos.ts";
import type { Contexto } from "./comun/contexto.ts";
import {
  comprobarFirmaDeLaApp,
  recibir,
  RUTA_ENTRADA,
} from "./entrada.ts";
import { entregarAApp } from "./salida.ts";

export const rutas: Ruta<Contexto>[] = [
  ruta<Contexto>(
    "POST",
    RUTA_ENTRADA,
    "sistema",
    (contexto, peticion) => recibir(contexto, peticion),
    (contexto, peticion) => comprobarFirmaDeLaApp(contexto.reloj(), peticion),
  ),
];

export const trabajos: Trabajo<Contexto>[] = [
  { nombre: "entregar-a-app", ejecutar: entregarAApp },
];
