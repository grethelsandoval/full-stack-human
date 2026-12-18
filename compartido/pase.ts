// Pase de corta duración para que el navegador hable directo con el sitio de
// pacientes. La app lo firma con su clave privada (ES256); pacientes solo
// tiene la pública: puede comprobarlo, pero no fabricar uno.

import { SignJWT, errors, importPKCS8, importSPKI, jwtVerify, type CryptoKey } from "jose";
import { esUuid } from "./contrato.ts";

export const DURACION_PASE_MS = 10 * 60_000;
/** Diferencia de reloj que se tolera entre la app, que emite, y pacientes, que comprueba. */
export const TOLERANCIA_RELOJ_MS = 30_000;
export const USOS_DE_PASE = ["check", "vincular"] as const;
export type UsoDePase = (typeof USOS_DE_PASE)[number];

const ALGORITMO = "ES256";
const TIPO = "fsh-pase+jwt";
const EMISOR = "fsh-app";
const DESTINO = "fsh-pacientes";

export const VARIABLE_PRIVADA = "FSH_PASE_CLAVE_PRIVADA";
export const VARIABLE_PUBLICA = "FSH_PASE_CLAVE_PUBLICA";

type Entorno = Record<string, string | undefined>;

export type ComprobacionDePase =
  | { ok: true; codigo: string }
  | { ok: false; motivo: "vencido" | "otro_uso" | "no_valido" };

// Las variables pueden venir con los saltos de línea escritos como «\n».
const pem = (valor: string) => valor.replaceAll("\\n", "\n").trim();

/** Clave privada de la app. Solo existe en el entorno de la app. */
export async function clavePrivadaDePase(entorno: Entorno): Promise<CryptoKey> {
  const valor = entorno[VARIABLE_PRIVADA];
  if (!valor) throw new Error(`Falta la variable ${VARIABLE_PRIVADA}.`);
  try {
    return await importPKCS8(pem(valor), ALGORITMO);
  } catch {
    // Sin `cause`: el error original podría repetir parte de la clave.
    throw new Error(`${VARIABLE_PRIVADA} no es una clave privada ${ALGORITMO} en formato PKCS8.`);
  }
}

/** Claves públicas que acepta pacientes: la actual y, durante un cambio, la anterior. */
export async function clavesPublicasDePase(entorno: Entorno): Promise<CryptoKey[]> {
  const nombres = [VARIABLE_PUBLICA, `${VARIABLE_PUBLICA}_ANTERIOR`];
  if (!entorno[VARIABLE_PUBLICA]) throw new Error(`Falta la variable ${VARIABLE_PUBLICA}.`);
  const claves: CryptoKey[] = [];
  for (const nombre of nombres) {
    const valor = entorno[nombre];
    if (!valor) continue;
    try {
      claves.push(await importSPKI(pem(valor), ALGORITMO));
    } catch {
      throw new Error(`${nombre} no es una clave pública ${ALGORITMO} en formato SPKI.`);
    }
  }
  return claves;
}

export async function emitirPase(
  datos: { codigo: string; uso: UsoDePase },
  clavePrivada: CryptoKey,
  ahora: number,
): Promise<string> {
  if (!esUuid(datos.codigo)) throw new Error("El identificador del pase no es válido.");
  if (!USOS_DE_PASE.includes(datos.uso)) throw new Error("Uso de pase desconocido.");
  const emitido = Math.floor(ahora / 1000);
  return new SignJWT({ uso: datos.uso })
    .setProtectedHeader({ alg: ALGORITMO, typ: TIPO })
    .setSubject(datos.codigo)
    .setIssuer(EMISOR)
    .setAudience(DESTINO)
    .setIssuedAt(emitido)
    .setExpirationTime(emitido + DURACION_PASE_MS / 1000)
    .setJti(crypto.randomUUID())
    .sign(clavePrivada);
}

export async function comprobarPase(
  pase: string,
  clavesPublicas: CryptoKey[],
  esperado: { uso: UsoDePase; ahora: number },
): Promise<ComprobacionDePase> {
  let vencido = false;
  for (const clave of clavesPublicas) {
    try {
      const { payload } = await jwtVerify(pase, clave, {
        algorithms: [ALGORITMO],
        typ: TIPO,
        issuer: EMISOR,
        audience: DESTINO,
        currentDate: new Date(esperado.ahora),
        requiredClaims: ["sub", "iat", "exp", "uso"],
      });
      const ahora = esperado.ahora / 1000;
      const { iat = Infinity, exp = 0, sub } = payload;
      // Un pase no puede durar más de lo debido ni venir del futuro.
      if (iat > ahora + TOLERANCIA_RELOJ_MS / 1000 || exp - iat > DURACION_PASE_MS / 1000 || !esUuid(sub)) {
        return { ok: false, motivo: "no_valido" };
      }
      if (payload.uso !== esperado.uso) return { ok: false, motivo: "otro_uso" };
      return { ok: true, codigo: sub as string };
    } catch (e) {
      // La firma es válida pero ya venció: se informa así para que el navegador pida otro.
      if (e instanceof errors.JWTExpired) vencido = true;
    }
  }
  return { ok: false, motivo: vencido ? "vencido" : "no_valido" };
}
