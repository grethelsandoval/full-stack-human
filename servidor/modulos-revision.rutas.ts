import { ruta, type Ruta } from "./comun/rutas.ts";
import type { Trabajo } from "./comun/tipos.ts";
import {
  catalogo,
  devolver,
  enRevision,
  leerComentario,
  moduloDelCatalogo,
  publicar,
} from "./modulos-revision.ts";

export const rutas: Ruta[] = [
  ruta("GET", "/api/admin/modulos/revision", "administracion", (c) =>
    enRevision(c),
  ),
  // La capa y el contenido no se leen del cuerpo: se publica lo que envió la profesional.
  ruta(
    "POST",
    "/api/admin/modulos/versiones/:id/publicar",
    "administracion",
    (c, { parametros }) => publicar(c, parametros.id),
  ),
  ruta(
    "POST",
    "/api/admin/modulos/versiones/:id/devolver",
    "administracion",
    (c, { parametros, cuerpo }) =>
      devolver(c, parametros.id, leerComentario(cuerpo)),
  ),
  // Lo que ve cualquier visitante: solo datos públicos.
  ruta("GET", "/api/catalogo", "publica", (c) => catalogo(c)),
  ruta("GET", "/api/catalogo/:id", "publica", (c, { parametros }) =>
    moduloDelCatalogo(c, parametros.id),
  ),
];
export const trabajos: Trabajo[] = [];
