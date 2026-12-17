import { ruta, type Ruta } from "./comun/rutas.ts";
import type { Trabajo } from "./comun/tipos.ts";
import { abrir, listar, reabrir, resolver, ver } from "./casos.ts";

export const rutas: Ruta[] = [
  ruta("POST", "/api/casos", "builder", (contexto, { cuerpo }) =>
    abrir(contexto, cuerpo),
  ),
  ruta("GET", "/api/casos/:id", "builder", (contexto, { parametros }) =>
    ver(contexto, parametros.id),
  ),
  ruta(
    "POST",
    "/api/casos/:id/revision",
    "builder",
    (contexto, { parametros }) => reabrir(contexto, parametros.id),
  ),
  ruta("GET", "/api/admin/casos", "administracion", (contexto) =>
    listar(contexto),
  ),
  ruta(
    "POST",
    "/api/admin/casos/:id/resolver",
    "administracion",
    (contexto, { parametros, cuerpo }) =>
      resolver(contexto, parametros.id, cuerpo),
  ),
];

export const trabajos: Trabajo[] = [];
