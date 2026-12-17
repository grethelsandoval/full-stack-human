import type { CryptoKey } from "jose";
import {
  VARIABLE_PUBLICA,
  clavesPublicasDePase,
  comprobarPase,
} from "../../compartido/pase.ts";
import {
  ErrorApi,
  sinPermiso,
  sinSesion,
} from "../../servidor/comun/errores.ts";
import { ruta, type Peticion, type Ruta } from "../../servidor/comun/rutas.ts";
import type { Trabajo } from "../../servidor/comun/tipos.ts";
import { guardarCheck, leerCheck, leerEntradaCheck } from "./check.ts";
import type { Contexto } from "./comun/contexto.ts";

/**
 * El navegador del builder habla directo con este sitio, con el pase que le
 * dio la app. Solo se acepta el origen de la app (`FSH_APP_ORIGEN`).
 * El pase va en la cabecera `Authorization`, nunca en la dirección.
 */
export const VARIABLE_ORIGEN = "FSH_APP_ORIGEN";
export const RUTA_CHECK = "/api/check";

const noDisponible = () =>
  new ErrorApi("no_disponible", 503, "El check no está disponible por ahora.");

function origenDeLaApp(): string {
  const origen = process.env[VARIABLE_ORIGEN];
  if (!origen) throw noDisponible();
  return origen;
}

// Las claves se importan una vez por valor de las variables.
let guardadas: { valor: string; claves: Promise<CryptoKey[]> } | undefined;
function clavesPublicas(): Promise<CryptoKey[]> {
  const entorno = {
    [VARIABLE_PUBLICA]: process.env[VARIABLE_PUBLICA],
    [`${VARIABLE_PUBLICA}_ANTERIOR`]:
      process.env[`${VARIABLE_PUBLICA}_ANTERIOR`],
  };
  if (!entorno[VARIABLE_PUBLICA]) throw noDisponible();
  const valor = JSON.stringify(entorno);
  if (guardadas?.valor !== valor) {
    guardadas = { valor, claves: clavesPublicasDePase(entorno) };
  }
  return guardadas.claves;
}

const cabecerasCors = (origen: string) => ({
  "access-control-allow-origin": origen,
  vary: "Origin",
  "cache-control": "no-store",
});

/** Solo la app puede pedir. Devuelve su origen para responderle. */
function exigirOrigen(cabeceras: Headers): string {
  const origen = origenDeLaApp();
  if (cabeceras.get("origin") !== origen) {
    throw sinPermiso("Esta petición solo se acepta desde la app.");
  }
  return origen;
}

async function codigoDelPase(cabeceras: Headers, ahora: Date): Promise<string> {
  const [esquema, pase] = (cabeceras.get("authorization") ?? "").split(" ");
  if (esquema !== "Bearer" || !pase)
    throw sinSesion("Falta el pase del check.");
  const comprobado = await comprobarPase(pase, await clavesPublicas(), {
    uso: "check",
    ahora: ahora.getTime(),
  });
  if (comprobado.ok) return comprobado.codigo;
  if (comprobado.motivo === "vencido") {
    throw new ErrorApi("pase_vencido", 401, "El pase venció. Pide uno nuevo.");
  }
  throw sinSesion("El pase del check no es válido.");
}

/**
 * Responde con los permisos de CORS para la app, también los errores:
 * así el navegador sabe, por ejemplo, que debe pedir otro pase.
 */
function conCors(
  manejar: (
    contexto: Contexto,
    peticion: Peticion,
    codigo: string,
  ) => Promise<unknown>,
) {
  return async (contexto: Contexto, peticion: Peticion) => {
    const origen = exigirOrigen(peticion.cabeceras);
    const cabeceras = cabecerasCors(origen);
    try {
      const codigo = await codigoDelPase(peticion.cabeceras, contexto.reloj());
      return Response.json(await manejar(contexto, peticion, codigo), {
        headers: cabeceras,
      });
    } catch (error) {
      if (!(error instanceof ErrorApi)) throw error;
      return Response.json(
        { error: { codigo: error.codigo, mensaje: error.message } },
        { status: error.estado, headers: cabeceras },
      );
    }
  };
}

/** Respuesta a la consulta previa (`OPTIONS`) del navegador. */
export function consultaPreviaCheck(solicitud: Request): Response {
  const origen = process.env[VARIABLE_ORIGEN];
  if (!origen || solicitud.headers.get("origin") !== origen) {
    return new Response(null, { status: 403 });
  }
  return new Response(null, {
    status: 204,
    headers: {
      ...cabecerasCors(origen),
      "access-control-allow-methods": "GET, PUT",
      "access-control-allow-headers": "authorization, content-type",
      "access-control-max-age": "600",
    },
  });
}

export const rutas: Ruta<Contexto>[] = [
  ruta<Contexto>(
    "PUT",
    RUTA_CHECK,
    "publica",
    conCors((contexto, { cuerpo }, codigo) =>
      guardarCheck(contexto, codigo, leerEntradaCheck(cuerpo)),
    ),
  ),
  ruta<Contexto>(
    "GET",
    RUTA_CHECK,
    "publica",
    conCors(async (contexto, _peticion, codigo) => ({
      check: await leerCheck(contexto, codigo),
    })),
  ),
];
export const trabajos: Trabajo<Contexto>[] = [];
