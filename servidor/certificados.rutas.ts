import {
  anular,
  emitir,
  listar,
  NO_EXISTE,
  verificar,
} from "./certificados.ts";
import { ruta, type Ruta } from "./comun/rutas.ts";
import type { Trabajo } from "./comun/tipos.ts";

/** La página pública no se indexa ni se guarda en cachés. */
const PUBLICA = { "x-robots-tag": "noindex", "cache-control": "no-store" };

const cuerpoDe = (cuerpo: unknown) =>
  typeof cuerpo === "object" && cuerpo !== null
    ? (cuerpo as Record<string, unknown>)
    : {};

export const rutas: Ruta[] = [
  ruta("POST", "/api/certificados", "builder", (contexto, { cuerpo }) =>
    emitir(contexto, contexto.identidad, cuerpoDe(cuerpo).moduloId),
  ),
  ruta("GET", "/api/certificados", "builder", (contexto) =>
    listar(contexto, contexto.identidad),
  ),
  ruta(
    "GET",
    "/api/verificar/:id",
    "publica",
    async (contexto, { parametros, consulta }) => {
      const resultado = await verificar(
        contexto,
        parametros.id,
        consulta.get("c"),
      );
      // Un ID inventado, un código cambiado o una cuenta borrada se ven igual.
      return resultado
        ? Response.json(resultado, { headers: PUBLICA })
        : Response.json(
            { error: { codigo: "no_encontrado", mensaje: NO_EXISTE } },
            { status: 404, headers: PUBLICA },
          );
    },
  ),
  ruta(
    "POST",
    "/api/admin/certificados/:id/anular",
    "administracion",
    (contexto, { parametros, cuerpo }) =>
      anular(
        contexto,
        contexto.identidad,
        parametros.id,
        cuerpoDe(cuerpo).motivo,
      ),
  ),
];
export const trabajos: Trabajo[] = [];
