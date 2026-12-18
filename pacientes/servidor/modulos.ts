import type { Ruta } from "../../servidor/comun/rutas.ts";
import type { Trabajo } from "../../servidor/comun/tipos.ts";
import { rutasDeTrabajos } from "../../servidor/trabajos.ts";
import type { Contexto } from "./comun/contexto.ts";
import * as acceso from "./acceso.rutas.ts";
import * as accesos from "./accesos.rutas.ts";
import * as carpeta from "./carpeta.rutas.ts";
import * as check from "./check.rutas.ts";
import * as enlaces from "./enlaces.rutas.ts";
import * as entrada from "./entrada.rutas.ts";
import * as notas from "./notas.rutas.ts";

/** Cada módulo aporta aquí sus rutas y sus tareas programadas. */
const modulos = [acceso, accesos, carpeta, check, enlaces, entrada, notas];

export const trabajos: Trabajo<Contexto>[] = modulos.flatMap((m) => m.trabajos);
export const rutas: Ruta<Contexto>[] = [
  ...modulos.flatMap((m) => m.rutas),
  ...rutasDeTrabajos(trabajos),
];
