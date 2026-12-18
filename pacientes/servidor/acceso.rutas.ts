import { ruta, type Ruta } from "../../servidor/comun/rutas.ts";
import type { Trabajo } from "../../servidor/comun/tipos.ts";
import { verAlumnos, vincular } from "./acceso.ts";
import type { Contexto } from "./comun/contexto.ts";

export const rutas: Ruta<Contexto>[] = [
  ruta<Contexto>("GET", "/api/alumnos", "publica", (contexto, peticion) =>
    verAlumnos(contexto.db, peticion.cabeceras, contexto.reloj()),
  ),
  ruta<Contexto>("POST", "/api/vincular", "publica", (contexto, peticion) =>
    vincular(contexto.db, peticion.cabeceras, peticion.cuerpo, contexto.reloj()),
  ),
];
export const trabajos: Trabajo<Contexto>[] = [];
