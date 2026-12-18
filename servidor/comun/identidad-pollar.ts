/**
 * Comprueba el token de Pollar y une a la persona con su billetera.
 * La caché guarda la cuenta por la huella del token, nunca el token.
 */
import { createHash } from "node:crypto";
import type { Db } from "./db.ts";
import {
  sesionNoComprobable,
  type Cuenta,
  type VerificarCuenta,
} from "./identidad.ts";

const URL_VERIFICAR = "https://server.api.pollar.xyz/v3/tokens/verify";
const CINCO_MIN = 5 * 60 * 1000;
const RECHAZOS = new Set([
  "SDK_AUTH_TOKEN_EXPIRED",
  "SDK_AUTH_INVALID_TOKEN",
  "SDK_TOKEN_WRONG_APPLICATION",
]);

interface Guardada {
  cuenta: Cuenta;
  /** Epoch en ms. Pasada esta hora, se vuelve a preguntar a Pollar. */
  hasta: number;
}

const cache = new Map<string, Guardada>();

/** Huella del token. El token en claro no se guarda ni se escribe. */
function huella(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function leer(digesto: string, ahora: number): Cuenta | null {
  const entrada = cache.get(digesto);
  if (!entrada) return null;
  if (entrada.hasta <= ahora) {
    cache.delete(digesto);
    return null;
  }
  return { ...entrada.cuenta };
}

function guardar(
  digesto: string,
  cuenta: Cuenta,
  expiresAt: unknown,
  ahora: number,
) {
  const tope = ahora + CINCO_MIN;
  // El SDK entrega el vencimiento en segundos unix.
  const absoluto =
    typeof expiresAt === "number" && Number.isFinite(expiresAt)
      ? expiresAt * 1000
      : tope;
  const hasta = Math.min(tope, absoluto);
  if (hasta <= ahora) return;
  for (const [clave, entrada] of cache) {
    if (entrada.hasta <= ahora) cache.delete(clave);
  }
  cache.set(digesto, { cuenta, hasta });
}

function codigoDe(cuerpo: unknown): string | null {
  if (!cuerpo || typeof cuerpo !== "object") return null;
  const codigo = (cuerpo as { code?: unknown }).code;
  return typeof codigo === "string" ? codigo : null;
}

function contenido(cuerpo: unknown): Record<string, unknown> | null {
  if (!cuerpo || typeof cuerpo !== "object") return null;
  const datos = (cuerpo as { content?: unknown }).content;
  if (!datos || typeof datos !== "object") return null;
  return datos as Record<string, unknown>;
}

function correoDe(perfil: unknown): string | null {
  if (!perfil || typeof perfil !== "object") return null;
  const email = (perfil as { email?: unknown }).email;
  if (typeof email !== "string") return null;
  const correo = email.trim().toLowerCase();
  return correo === "" ? null : correo;
}

function billeteraDe(wallet: unknown): string | null {
  if (!wallet || typeof wallet !== "object") return null;
  const address = (wallet as { address?: unknown }).address;
  if (typeof address !== "string") return null;
  const limpia = address.trim();
  return limpia === "" ? null : limpia;
}

async function leerJson(respuesta: Response): Promise<unknown> {
  try {
    return await respuesta.json();
  } catch {
    return undefined;
  }
}

interface CuentaPollar {
  userId: string;
  correo: string;
  billetera: string | null;
  expiresAt: unknown;
}

async function consultar(
  pedir: typeof fetch,
  clave: string,
  token: string,
): Promise<CuentaPollar | null> {
  let respuesta: Response;
  try {
    respuesta = await pedir(URL_VERIFICAR, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-pollar-api-key": clave,
      },
      body: JSON.stringify({ token }),
    });
  } catch {
    throw sesionNoComprobable();
  }

  const cuerpo = await leerJson(respuesta);
  const codigo = codigoDe(cuerpo);
  if (codigo && RECHAZOS.has(codigo)) return null;
  if (respuesta.status >= 500 || cuerpo === undefined) throw sesionNoComprobable();
  if (!respuesta.ok || codigo !== "SERVER_TOKEN_VERIFIED") {
    throw sesionNoComprobable();
  }

  const datos = contenido(cuerpo);
  if (!datos) throw sesionNoComprobable();
  if (datos.network !== "testnet") return null;
  const proveedor =
    typeof datos.authProvider === "string"
      ? datos.authProvider.trim().toLowerCase()
      : "";
  if (proveedor !== "google") return null;
  const correo = correoDe(datos.profile);
  if (!correo) return null;
  const userId = datos.userId;
  if (typeof userId !== "string" || userId.trim() === "") {
    throw sesionNoComprobable();
  }
  return {
    userId: userId.trim(),
    correo,
    billetera: billeteraDe(datos.wallet),
    expiresAt: datos.expiresAt,
  };
}

function esUnico(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === "23505"
  );
}

/**
 * La persona de ese correo, creándola si no existe. Si otra entrada la está
 * creando, esta espera y se queda con la misma: el correo es único.
 */
async function personaDe(tx: Db, correo: string): Promise<string> {
  const [existente] = await tx.consultar<{ id: string }>(
    "select id from personas where correo = $1",
    [correo],
  );
  if (existente) return existente.id;

  const [fila] = await tx.consultar<{ id: string }>(
    `insert into personas (id, correo) values ($1, $2)
     on conflict (correo) where correo is not null
     do update set correo = excluded.correo
     returning id`,
    [crypto.randomUUID(), correo],
  );
  if (!fila) throw sesionNoComprobable();
  return fila.id;
}

async function guardarCuenta(
  db: Db,
  datos: CuentaPollar,
  ahora: Date,
): Promise<string> {
  return db.transaccion(async (tx) => {
    const [ya] = await tx.consultar<{
      persona_id: string;
      billetera: string | null;
    }>("select persona_id, billetera from cuentas_pollar where pollar_id = $1", [
      datos.userId,
    ]);
    if (ya) {
      if ((ya.billetera ?? null) !== datos.billetera) {
        await tx.consultar(
          `update cuentas_pollar
           set billetera = $2, actualizada_en = $3
           where pollar_id = $1`,
          [datos.userId, datos.billetera, ahora],
        );
      }
      return ya.persona_id;
    }

    const personaId = await personaDe(tx, datos.correo);
    // Si la otra entrada ya insertó, nos quedamos con su persona.
    const [fila] = await tx.consultar<{ persona_id: string }>(
      `insert into cuentas_pollar
         (pollar_id, persona_id, billetera, actualizada_en)
       values ($1, $2, $3, $4)
       on conflict (pollar_id) do update set
         billetera = excluded.billetera,
         actualizada_en = excluded.actualizada_en
       returning persona_id`,
      [datos.userId, personaId, datos.billetera, ahora],
    );
    if (!fila) throw sesionNoComprobable();
    if (fila.persona_id !== personaId) {
      await tx.consultar(
        `delete from personas where id = $1
         and not exists (select 1 from cuentas_pollar where persona_id = $1)`,
        [personaId],
      );
    }
    return fila.persona_id;
  });
}

async function cuentaDe(
  db: Db,
  datos: CuentaPollar,
  ahora: Date,
): Promise<Cuenta> {
  let id = "";
  for (let intento = 0; intento < 3; intento++) {
    try {
      id = await guardarCuenta(db, datos, ahora);
      break;
    } catch (error) {
      if (!esUnico(error) || intento === 2) throw error;
    }
  }
  return datos.billetera
    ? { id, correo: datos.correo, billetera: datos.billetera }
    : { id, correo: datos.correo };
}

/**
 * El verificador de la app. Sin respuesta de Pollar, o con un 5xx, lanza 503.
 * Un token vencido, ajeno o que no es de Google en testnet no vale: `null`.
 */
export function verificadorPollar(
  db: Db,
  clave: string,
  pedir: typeof fetch = fetch,
): VerificarCuenta {
  return async (token, ahora) => {
    const digesto = huella(token);
    const guardada = leer(digesto, ahora.getTime());
    if (guardada) return guardada;

    const pollar = await consultar(pedir, clave, token);
    if (!pollar) return null;
    const cuenta = await cuentaDe(db, pollar, ahora);
    guardar(digesto, cuenta, pollar.expiresAt, ahora.getTime());
    return cuenta;
  };
}
