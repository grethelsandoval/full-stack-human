import { ruta, type Peticion, type Ruta } from "./comun/rutas.ts";
import type { Trabajo } from "./comun/tipos.ts";
import {
  ErrorConDatos,
  horariosDeModulo,
  liberarRetenidas,
  misSesiones,
  reprogramar,
  reservar,
} from "./reservas.ts";

/** Un choque responde 409 con los datos que la app necesita para ofrecer otra opción. */
async function conDatos<T>(hacer: () => Promise<T>) {
  try {
    return await hacer();
  } catch (error) {
    if (!(error instanceof ErrorConDatos)) throw error;
    return Response.json(
      {
        error: { codigo: error.codigo, mensaje: error.message, ...error.datos },
      },
      { status: error.estado, headers: { "cache-control": "no-store" } },
    );
  }
}

const objeto = (p: Peticion) =>
  typeof p.cuerpo === "object" && p.cuerpo !== null
    ? (p.cuerpo as Record<string, unknown>)
    : {};

export const rutas: Ruta[] = [
  ruta("GET", "/api/modulos/:id/horarios", "builder", (ctx, p) =>
    conDatos(() => horariosDeModulo(ctx, p.parametros.id)),
  ),
  ruta("POST", "/api/reservas", "builder", (ctx, p) =>
    conDatos(async () => {
      const sesion = await reservar(ctx, objeto(p));
      return Response.json(
        { sesion },
        { status: 201, headers: { "cache-control": "no-store" } },
      );
    }),
  ),
  ruta("POST", "/api/sesiones/:id/reprogramar", "builder", (ctx, p) =>
    conDatos(async () => ({
      sesion: await reprogramar(ctx, p.parametros.id, objeto(p)),
    })),
  ),
  ruta("GET", "/api/mis-sesiones", "builder", (ctx) => misSesiones(ctx)),
];

export const trabajos: Trabajo[] = [
  { nombre: "liberar-retenidas", ejecutar: liberarRetenidas },
];
