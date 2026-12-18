import { ruta, type Ruta } from "../../servidor/comun/rutas.ts";
import type { Trabajo } from "../../servidor/comun/tipos.ts";
import type { Contexto } from "./comun/contexto.ts";
import {
  corregirNota,
  crearNota,
  leerEntradaCorreccion,
  leerEntradaNueva,
  leerNota,
  listarNotas,
} from "./notas.ts";

export const rutas: Ruta<Contexto>[] = [
  ruta<Contexto>("GET", "/api/carpetas/:codigo/notas", "profesional", (c, p) =>
    listarNotas(c, p.parametros.codigo),
  ),
  ruta<Contexto>(
    "POST",
    "/api/carpetas/:codigo/notas",
    "profesional",
    (c, p) => crearNota(c, p.parametros.codigo, leerEntradaNueva(p.cuerpo)),
  ),
  ruta<Contexto>("GET", "/api/notas/:id", "profesional", (c, p) =>
    leerNota(c, p.parametros.id),
  ),
  ruta<Contexto>("POST", "/api/notas/:id", "profesional", (c, p) =>
    corregirNota(c, p.parametros.id, leerEntradaCorreccion(p.cuerpo)),
  ),
];
export const trabajos: Trabajo<Contexto>[] = [];
