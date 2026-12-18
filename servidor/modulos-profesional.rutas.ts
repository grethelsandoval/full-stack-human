import { ruta, type Ruta } from "./comun/rutas.ts";
import type { Trabajo } from "./comun/tipos.ts";
import {
  crear,
  enviarVersion,
  guardarCambios,
  leerContenido,
  listar,
  nuevaVersionDe,
  quiereEnviar,
} from "./modulos-profesional.ts";

export const rutas: Ruta[] = [
  ruta("GET", "/api/profesional/modulos", "profesional", (c) => listar(c)),
  ruta("POST", "/api/profesional/modulos", "profesional", (c, { cuerpo }) =>
    crear(c, leerContenido(cuerpo), quiereEnviar(cuerpo)),
  ),
  ruta(
    "POST",
    "/api/profesional/modulos/:id/versiones",
    "profesional",
    (c, { parametros }) => nuevaVersionDe(c, parametros.id),
  ),
  // `guardarCambios` recibe los seis campos ya leídos, no el cuerpo.
  ruta(
    "PATCH",
    "/api/profesional/modulos/versiones/:id",
    "profesional",
    (c, { parametros, cuerpo }) =>
      guardarCambios(c, parametros.id, leerContenido(cuerpo)),
  ),
  ruta(
    "POST",
    "/api/profesional/modulos/versiones/:id/enviar",
    "profesional",
    (c, { parametros }) => enviarVersion(c, parametros.id),
  ),
];

export const trabajos: Trabajo[] = [];
