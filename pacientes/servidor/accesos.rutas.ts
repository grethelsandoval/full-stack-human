import { ruta, type Ruta } from "../../servidor/comun/rutas.ts";
import type { Trabajo } from "../../servidor/comun/tipos.ts";
import { verAccesos } from "./accesos.ts";
import type { Contexto } from "./comun/contexto.ts";

export const rutas: Ruta<Contexto>[] = [
  ruta<Contexto>("GET", "/api/accesos", "profesional", (contexto, peticion) =>
    verAccesos(contexto, peticion.consulta),
  ),
];
export const trabajos: Trabajo<Contexto>[] = [];
