import { ruta, type Ruta } from "../../servidor/comun/rutas.ts";
import type { Trabajo } from "../../servidor/comun/tipos.ts";
import type { Contexto } from "./comun/contexto.ts";
import {
  abrirEnlace,
  consumirIntento,
  crearEnlace,
  responderEnlace,
} from "./enlaces.ts";

/**
 * The secret travels in `fsh-enlace`, never in the path or the query, so an
 * access log of the URL does not keep the link.
 */
function conTope(
  atender: (contexto: Contexto, cabeceras: Headers, cuerpo: unknown) => Promise<unknown>,
) {
  return (contexto: Contexto, peticion: { cabeceras: Headers; cuerpo: unknown }) => {
    consumirIntento(peticion.cabeceras, contexto.reloj());
    return atender(contexto, peticion.cabeceras, peticion.cuerpo);
  };
}

export const rutas: Ruta<Contexto>[] = [
  ruta<Contexto>("POST", "/api/enlaces", "profesional", (contexto, peticion) =>
    crearEnlace(contexto, peticion.cuerpo),
  ),
  ruta<Contexto>(
    "GET",
    "/api/pruebas",
    "publica",
    conTope((contexto, cabeceras) => abrirEnlace(contexto, cabeceras)),
  ),
  ruta<Contexto>(
    "POST",
    "/api/pruebas",
    "publica",
    conTope((contexto, cabeceras, cuerpo) =>
      responderEnlace(contexto, cabeceras, cuerpo),
    ),
  ),
];

export const trabajos: Trabajo<Contexto>[] = [];
