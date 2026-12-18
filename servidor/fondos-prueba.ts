/**
 * Carga 1.000 USDC de prueba en la cuenta de quien pide.
 * La espera de un minuto vive en este proceso y usa el reloj del servidor.
 */
import type { Db } from "./comun/db.ts";
import { ErrorApi } from "./comun/errores.ts";
import type { Activo, RedStellar } from "./comun/red-stellar.ts";
import type { Contexto, Identidad } from "./comun/tipos.ts";

const MONTO = 1000;
const ESPERA_MS = 60_000;
const CODIGO = "USDC";

const ultimoEnvio = new Map<string, number>();

function texto(valor: string | undefined) {
  if (typeof valor !== "string") return null;
  const limpio = valor.trim();
  return limpio === "" ? null : limpio;
}

/** Testnet con emisor y clave. Si falta algo, la ruta no existe. */
export function entornoDeFondos() {
  if (texto(process.env.STELLAR_RED) !== "testnet") return null;
  const emisor = texto(process.env.FSH_USDC_EMISOR);
  const clave = texto(process.env.FSH_USDC_EMISOR_CLAVE);
  if (!emisor || !clave) return null;
  return { emisor, clave };
}

function espera(segundos: number) {
  return Response.json(
    {
      error: {
        codigo: "espera",
        mensaje: `Puedes volver a cargar en ${segundos} segundos.`,
        segundos,
      },
    },
    { status: 429, headers: { "cache-control": "no-store" } },
  );
}

function segundosQueFaltan(desde: number, ahora: number) {
  const faltan = ESPERA_MS - (ahora - desde);
  if (faltan <= 0) return null;
  return Math.ceil(faltan / 1000);
}

async function billeteraDe(db: Db, personaId: string) {
  const [fila] = await db.consultar<{ billetera: string | null }>(
    "select billetera from cuentas_pollar where persona_id = $1",
    [personaId],
  );
  return texto(fila?.billetera ?? undefined);
}

/**
 * Prepara la cuenta si no existe y envía 1.000 USDC.
 * Sin línea responde 409 `sin_linea` y no envía: la crea el navegador.
 */
export async function cargarFondosDePrueba(
  ctx: Contexto & { identidad: Identidad },
  red: RedStellar,
  emisor: string,
): Promise<{ monto: number } | Response> {
  const personaId = ctx.identidad.id;
  const ahora = ctx.reloj().getTime();
  const previo = ultimoEnvio.get(personaId);
  if (previo !== undefined) {
    const segundos = segundosQueFaltan(previo, ahora);
    if (segundos !== null) return espera(segundos);
  }

  const billetera = await billeteraDe(ctx.db, personaId);
  if (!billetera) {
    throw new ErrorApi(
      "sin_billetera",
      409,
      "Todavía no podemos cargar saldo en tu cuenta.",
    );
  }

  const activo: Activo = { codigo: CODIGO, emisor };
  try {
    if (!(await red.existe(billetera))) {
      await red.financiarConFriendbot(billetera);
    }
    if (!(await red.tieneLinea(billetera, activo))) {
      throw new ErrorApi(
        "sin_linea",
        409,
        "Falta activar USDC en tu cuenta.",
      );
    }
    await red.enviar({ desde: emisor, hacia: billetera, monto: MONTO, activo });
  } catch (error) {
    if (error instanceof ErrorApi) throw error;
    // El fallo de la red puede citar la clave. No se conserva.
    // eslint-disable-next-line preserve-caught-error
    throw new Error("No se pudo cargar el saldo de prueba.");
  }

  ultimoEnvio.set(personaId, ahora);
  return { monto: MONTO };
}
