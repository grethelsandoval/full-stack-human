/**
 * Quién pide. El token solo dice quién es la persona; el rol se lee de la
 * base en cada petición, para que una baja valga al instante.
 */
import {
  createRemoteJWKSet,
  errors,
  jwtVerify,
  type JWTPayload,
  type JWTVerifyGetKey,
} from "jose";
import type { Db } from "./db.ts";
import { ErrorApi } from "./errores.ts";
import type { Identidad } from "./tipos.ts";

/** Con qué se comprueba el token. */
export interface Verificador {
  /** Las claves públicas del proyecto de Supabase. */
  claves: JWTVerifyGetKey;
  emisor: string;
  audiencia: string;
}

/** Firmas asimétricas de Supabase Auth. Nunca un secreto compartido. */
const ALGORITMOS = ["ES256", "RS256"];

/** El verificador de un proyecto de Supabase, con sus claves públicas. */
export function verificadorSupabase(url: string): Verificador {
  const emisor = `${url.replace(/\/+$/, "")}/auth/v1`;
  return {
    claves: createRemoteJWKSet(new URL(`${emisor}/.well-known/jwks.json`)),
    emisor,
    audiencia: "authenticated",
  };
}

/** Quién entra: id de la persona y correo en minúsculas. */
export interface Cuenta {
  id: string;
  correo: string;
  /** Dirección que entregó Pollar, si ya tiene una. */
  billetera?: string;
}

/** Comprueba un token y dice la cuenta, o `null` si no vale. */
export type VerificarCuenta = (
  token: string,
  ahora: Date,
) => Promise<Cuenta | null>;

/** Pollar o las claves públicas no contestan: la sesión no se cierra. */
export function sesionNoComprobable() {
  return new ErrorApi(
    "no_disponible",
    503,
    "No pudimos comprobar tu sesión. Inténtalo otra vez en un momento.",
  );
}

interface Metadatos {
  provider?: unknown;
  providers?: unknown;
  email_verified?: unknown;
}

/**
 * La cuenta nació con Google. `app_metadata` solo lo escribe Supabase; una
 * cuenta de correo que después vinculó Google no cuenta.
 */
const deGoogle = (app: Metadatos | undefined) => app?.provider === "google";

/** Fallos que son culpa del token, no de las claves ni de la red. */
const ERRORES_DEL_TOKEN = [
  errors.JWTExpired,
  errors.JWTClaimValidationFailed,
  errors.JWTInvalid,
  errors.JWSInvalid,
  errors.JWSSignatureVerificationFailed,
  errors.JWKSNoMatchingKey,
  errors.JWKSMultipleMatchingKeys,
  errors.JOSEAlgNotAllowed,
  errors.JOSENotSupported,
];
const esDelToken = (error: unknown) =>
  ERRORES_DEL_TOKEN.some((tipo) => error instanceof tipo);

/**
 * Comprueba firma, emisor, audiencia y vencimiento, y que el correo venga
 * verificado por Google. Devuelve `null` si el token no vale: la ruta
 * responde 401. Si no se pueden leer las claves públicas, lanza 503.
 */
export async function verificarToken(
  token: string,
  verificador: Verificador,
  ahora: Date,
): Promise<Cuenta | null> {
  let datos: JWTPayload;
  try {
    ({ payload: datos } = await jwtVerify(token, verificador.claves, {
      issuer: verificador.emisor,
      audience: verificador.audiencia,
      algorithms: ALGORITMOS,
      currentDate: ahora,
      requiredClaims: ["sub", "exp"],
    }));
  } catch (error) {
    if (esDelToken(error)) return null;
    // Sin acceso a las claves públicas: no es culpa de la persona y su
    // sesión no se cierra. Se puede reintentar.
    throw sesionNoComprobable();
  }
  const correo = datos.email;
  const app = datos.app_metadata as Metadatos | undefined;
  const usuario = datos.user_metadata as Metadatos | undefined;
  if (
    typeof datos.sub !== "string" ||
    typeof correo !== "string" ||
    correo === "" ||
    !deGoogle(app) ||
    usuario?.email_verified !== true
  ) {
    return null;
  }
  return { id: datos.sub, correo: correo.trim().toLowerCase() };
}

/** Lee `Authorization: Bearer …`. */
export function tokenDe(solicitud: Request): string | null {
  const cabecera = solicitud.headers.get("authorization");
  const [tipo, token] = cabecera?.split(" ") ?? [];
  return tipo?.toLowerCase() === "bearer" && token ? token : null;
}

/**
 * El rol de una cuenta según la base: administración, profesional `invitada`
 * o `activa`, o builder. Una profesional de `baja` entra solo como builder.
 * La primera vez que entra una profesional, se vincula su cuenta.
 */
export async function rolDe(db: Db, cuenta: Cuenta): Promise<Identidad> {
  const [fila] = await db.consultar<{
    admin: boolean;
    profesional_id: string | null;
    estado: string | null;
    persona_id: string | null;
  }>(
    `select exists (select 1 from administradores where correo = $1) as admin,
            p.id as profesional_id, p.estado, p.persona_id
     from (select 1) as uno
     left join profesionales p on p.correo = $1`,
    [cuenta.correo],
  );
  const base = { id: cuenta.id, correo: cuenta.correo };
  if (fila.admin) return { ...base, rol: "administracion" };

  const { profesional_id: profesionalId, estado } = fila;
  if (profesionalId && (estado === "invitada" || estado === "activa")) {
    const vinculada =
      fila.persona_id === cuenta.id ||
      (fila.persona_id === null && (await vincular(db, cuenta, profesionalId)));
    if (vinculada) return { ...base, rol: "profesional", profesionalId };
  }
  return { ...base, rol: "builder" };
}

/** Une la profesional con su cuenta. `false` si el correo ya es de otra cuenta. */
async function vincular(db: Db, cuenta: Cuenta, profesionalId: string) {
  return db.transaccion(async (tx) => {
    await tx.consultar(
      `insert into personas (id, correo) values ($1, $2) on conflict do nothing`,
      [cuenta.id, cuenta.correo],
    );
    const filas = await tx.consultar(
      `update profesionales set persona_id = $1
       where id = $2 and (persona_id is null or persona_id = $1)
         and exists (select 1 from personas where id = $1)
       returning id`,
      [cuenta.id, profesionalId],
    );
    return filas.length === 1;
  });
}

/**
 * Quién pide, para el contexto de cada petición. Sin token, con uno que no
 * vale o sin verificador: nadie. La app pasa el de Pollar; el sitio de
 * pacientes sigue llamando a `verificarToken` por su cuenta.
 */
export async function identificar(
  db: Db,
  solicitud: Request,
  verificador: VerificarCuenta | null,
  ahora: Date,
): Promise<Identidad | null> {
  const token = tokenDe(solicitud);
  if (!token || !verificador) return null;
  const cuenta = await verificador(token, ahora);
  return cuenta && rolDe(db, cuenta);
}
