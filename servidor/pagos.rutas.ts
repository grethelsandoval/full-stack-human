import {
  ENCABEZADO_FECHA,
  ENCABEZADO_FIRMA,
  ENCABEZADO_ID,
  LARGO_MINIMO_CLAVE,
  verificar,
} from "../compartido/firma.ts";
import type { Contexto } from "./comun/tipos.ts";
import { ruta, type Peticion, type Ruta } from "./comun/rutas.ts";
import type { Trabajo } from "./comun/tipos.ts";
import {
  ErrorDePago,
  aplicarAviso,
  cobrar,
  listarPagos,
  revisarPagosUsdc,
  verPago,
  verPrecios,
} from "./pagos.ts";

const RUTA_AVISO = "/api/pagos/aviso";

function objeto(peticion: Peticion) {
  return typeof peticion.cuerpo === "object" && peticion.cuerpo !== null
    ? peticion.cuerpo
    : {};
}

/** Un rechazo incluye el id del pago para que la app pueda explicarlo al volver. */
async function responder<T>(hacer: () => Promise<T>) {
  try {
    return await hacer();
  } catch (error) {
    if (!(error instanceof ErrorDePago)) throw error;
    return Response.json(
      {
        error: {
          codigo: error.codigo,
          mensaje: error.message,
          pagoId: error.pagoId,
        },
      },
      { status: error.estado, headers: { "cache-control": "no-store" } },
    );
  }
}

/**
 * Firma del aviso del proveedor. Sin clave, o con una firma que no cierra,
 * no se toca ningún pago. La clave no se escribe en ningún mensaje de error.
 */
async function firmaDeAviso(
  ctx: Contexto,
  peticion: Omit<Peticion, "cuerpo">,
) {
  if ([...peticion.consulta.keys()].length > 0) return false;
  const clave = process.env.PAGOS_AVISO_CLAVE;
  if (!clave || clave.length < LARGO_MINIMO_CLAVE) return false;
  const fecha = peticion.cabeceras.get(ENCABEZADO_FECHA);
  const id = peticion.cabeceras.get(ENCABEZADO_ID);
  const firma = peticion.cabeceras.get(ENCABEZADO_FIRMA);
  if (!fecha || !id || !firma) return false;
  const resultado = await verificar(
    {
      metodo: "POST",
      ruta: RUTA_AVISO,
      fecha,
      id,
      cuerpo: peticion.texto,
      firma,
    },
    [clave],
    ctx.reloj().getTime(),
  );
  return resultado.ok;
}

export const rutas: Ruta[] = [
  ruta("GET", "/api/precios", "builder", (ctx, peticion) =>
    verPrecios(ctx, peticion.consulta.get("modulo") ?? ""),
  ),
  ruta("POST", "/api/pagos", "builder", (ctx, peticion) =>
    responder(() => cobrar(ctx, objeto(peticion))),
  ),
  ruta("GET", "/api/pagos", "builder", (ctx) => listarPagos(ctx)),
  ruta("GET", "/api/pagos/:id", "builder", (ctx, peticion) =>
    verPago(ctx, peticion.parametros.id),
  ),
  ruta(
    "POST",
    RUTA_AVISO,
    "sistema",
    (ctx, peticion) => aplicarAviso(ctx, peticion.cuerpo),
    firmaDeAviso,
  ),
];

export const trabajos: Trabajo[] = [
  { nombre: "revisar-pagos-usdc", ejecutar: revisarPagosUsdc },
];
