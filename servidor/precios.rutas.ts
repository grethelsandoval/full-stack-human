import { ruta, type Ruta } from "./comun/rutas.ts";
import type { Trabajo } from "./comun/tipos.ts";
import {
  cambiarActiva,
  cambiarComision,
  cambiarPrecio,
  cambiarProfesional,
  ver,
} from "./precios.ts";

export const rutas: Ruta[] = [
  ruta("GET", "/api/admin/precios", "administracion", (ctx) => ver(ctx)),
  ruta("POST", "/api/admin/precios/profesional", "administracion", (ctx, p) =>
    cambiarProfesional(ctx, p.cuerpo),
  ),
  ruta("POST", "/api/admin/precios/comision", "administracion", (ctx, p) =>
    cambiarComision(ctx, p.cuerpo),
  ),
  ruta(
    "POST",
    "/api/admin/precios/:moneda/activa",
    "administracion",
    (ctx, p) => cambiarActiva(ctx, p.parametros.moneda, p.cuerpo),
  ),
  ruta("POST", "/api/admin/precios/:moneda", "administracion", (ctx, p) =>
    cambiarPrecio(ctx, p.parametros.moneda, p.cuerpo),
  ),
];

export const trabajos: Trabajo[] = [];
