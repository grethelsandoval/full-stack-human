import { buscarCertificado, listar, verReporte } from "./pendientes.ts";
import { ruta, type Ruta } from "./comun/rutas.ts";
import type { Trabajo } from "./comun/tipos.ts";

export const rutas: Ruta[] = [
  ruta("GET", "/api/admin/pendientes", "administracion", (contexto, peticion) =>
    listar(contexto, peticion.consulta.get("tipo")),
  ),
  ruta(
    "GET",
    "/api/admin/pendientes/reportes/:id",
    "administracion",
    (contexto, peticion) => verReporte(contexto, peticion.parametros.id),
  ),
  ruta(
    "GET",
    "/api/admin/pendientes/certificados/:id",
    "administracion",
    (contexto, peticion) => buscarCertificado(contexto, peticion.parametros.id),
  ),
];

export const trabajos: Trabajo[] = [];
