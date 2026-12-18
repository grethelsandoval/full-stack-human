import { ruta, type Ruta } from "../../servidor/comun/rutas.ts";
import type { Trabajo } from "../../servidor/comun/tipos.ts";
import { abrirCarpeta, listarBuilders } from "./carpeta.ts";
import type { Contexto } from "./comun/contexto.ts";

export const rutas: Ruta<Contexto>[] = [
  ruta<Contexto>("GET", "/api/builders", "profesional", (contexto) =>
    listarBuilders(contexto),
  ),
  ruta<Contexto>(
    "GET",
    "/api/carpeta/:codigo",
    "profesional",
    (contexto, peticion) => abrirCarpeta(contexto, peticion.parametros.codigo),
  ),
];

export const trabajos: Trabajo<Contexto>[] = [];
