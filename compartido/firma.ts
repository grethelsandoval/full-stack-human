// Firma HMAC-SHA-256 de los mensajes entre los dos sitios, con Web Crypto.
// Cubre método, ruta, fecha, id del mensaje y cuerpo. La fecha limita la
// ventana en la que un mensaje vale; dentro de ella, quien recibe descarta
// los ids que ya vio, así nadie puede repetirlo.

import { esFechaUtc, type Direccion } from "./contrato.ts";

export const VENTANA_MS = 5 * 60_000;
export const LARGO_MINIMO_CLAVE = 32;

export const ENCABEZADO_FECHA = "x-fsh-fecha";
export const ENCABEZADO_ID = "x-fsh-id";
export const ENCABEZADO_FIRMA = "x-fsh-firma";

export interface Firmable {
  metodo: string;
  ruta: string;
  fecha: string;
  id: string;
  cuerpo: string;
}

export type MotivoFirma = "sin_firma" | "fuera_de_plazo" | "firma_no_valida";
export type Verificacion = { ok: true } | { ok: false; motivo: MotivoFirma };

/** Nombre de la variable de entorno de cada dirección. */
export const VARIABLE_DE_CLAVE: Record<Direccion, string> = {
  a_pacientes: "FSH_FIRMA_APP_A_PACIENTES",
  a_app: "FSH_FIRMA_PACIENTES_A_APP",
};

type Entorno = Record<string, string | undefined>;

export interface ClavesDeFirma {
  /** Con la que se firma. */
  actual: string;
  /** Con las que se verifica: la actual y, durante un cambio, la anterior. */
  validas: string[];
}

/**
 * Lee del entorno las claves de una dirección: `<VARIABLE>` y, mientras se
 * cambia, `<VARIABLE>_ANTERIOR`. Los errores nombran la variable, nunca el valor.
 */
export function clavesDeFirma(direccion: Direccion, entorno: Entorno): ClavesDeFirma {
  const variable = VARIABLE_DE_CLAVE[direccion];
  const actual = entorno[variable];
  const anterior = entorno[`${variable}_ANTERIOR`] || undefined;
  if (!actual) throw new Error(`Falta la variable ${variable}.`);
  for (const [nombre, valor] of [
    [variable, actual],
    [`${variable}_ANTERIOR`, anterior],
  ] as const) {
    if (valor !== undefined && valor.length < LARGO_MINIMO_CLAVE) {
      throw new Error(`${nombre} debe tener al menos ${LARGO_MINIMO_CLAVE} caracteres.`);
    }
  }
  const otra = VARIABLE_DE_CLAVE[direccion === "a_app" ? "a_pacientes" : "a_app"];
  const otras = [entorno[otra], entorno[`${otra}_ANTERIOR`]].filter(Boolean);
  if (otras.includes(actual) || (anterior !== undefined && otras.includes(anterior))) {
    throw new Error(`${variable} y ${otra} no pueden usar la misma clave.`);
  }
  return { actual, validas: anterior && anterior !== actual ? [actual, anterior] : [actual] };
}

const codificador = new TextEncoder();
const SIN_FIRMA = new Uint8Array(32);

function texto(f: Firmable) {
  // Una lista JSON separa los campos sin ambigüedad: no se puede correr texto
  // de la ruta al id ni del id al cuerpo.
  return codificador.encode(JSON.stringify(["fsh-firma-1", f.metodo, f.ruta, f.fecha, f.id, f.cuerpo]));
}

async function hmac(f: Firmable, clave: string): Promise<Uint8Array> {
  const llave = await crypto.subtle.importKey(
    "raw",
    codificador.encode(clave),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return new Uint8Array(await crypto.subtle.sign("HMAC", llave, texto(f)));
}

function aBase64Url(bytes: Uint8Array) {
  let binario = "";
  for (const b of bytes) binario += String.fromCharCode(b);
  return btoa(binario).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function deBase64Url(valor: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]{43}$/.test(valor)) return null; // 32 bytes exactos
  const binario = atob(valor.replaceAll("-", "+").replaceAll("_", "/") + "=");
  return Uint8Array.from(binario, (c) => c.charCodeAt(0));
}

/** Compara sin cortar en la primera diferencia, para no dar pistas por el tiempo. */
function iguales(a: Uint8Array, b: Uint8Array) {
  let diferencia = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) diferencia |= a[i] ^ (b[i] ?? 0);
  return diferencia === 0;
}

export async function firmar(f: Firmable, clave: string): Promise<string> {
  return aBase64Url(await hmac(f, clave));
}

export async function verificar(
  f: Firmable & { firma: string },
  claves: string[],
  ahora: number,
): Promise<Verificacion> {
  if (!esFechaUtc(f.fecha) || Math.abs(ahora - Date.parse(f.fecha)) > VENTANA_MS) {
    return { ok: false, motivo: "fuera_de_plazo" };
  }
  const recibida = /^[A-Za-z0-9_-]{1,64}$/.test(f.id) ? deBase64Url(f.firma) : null;
  let coincide = false;
  // Se prueban todas las claves, coincida o no la primera.
  for (const clave of claves) {
    if (iguales(await hmac(f, clave), recibida ?? SIN_FIRMA)) coincide = true;
  }
  const valida = recibida !== null && coincide;
  return valida ? { ok: true } : { ok: false, motivo: "firma_no_valida" };
}

function rutaDe(url: string) {
  const u = new URL(url);
  return u.pathname + u.search;
}

/** Encabezados que acompañan a una petición firmada. */
export async function firmarPeticion(
  p: { metodo: string; ruta: string; cuerpo: string; id?: string },
  clave: string,
  ahora: number,
): Promise<Record<string, string>> {
  const fecha = new Date(ahora).toISOString();
  const id = p.id ?? crypto.randomUUID();
  const firma = await firmar({ metodo: p.metodo.toUpperCase(), ruta: p.ruta, fecha, id, cuerpo: p.cuerpo }, clave);
  return { [ENCABEZADO_FECHA]: fecha, [ENCABEZADO_ID]: id, [ENCABEZADO_FIRMA]: firma };
}

export type PeticionVerificada = { ok: true; id: string; cuerpo: string } | { ok: false; motivo: MotivoFirma };

/**
 * Lee el cuerpo y comprueba la firma de una petición. Quien la recibe debe
 * descartar después un `id` que ya haya visto en los últimos `VENTANA_MS`.
 */
export async function verificarPeticion(
  peticion: Request,
  claves: string[],
  ahora: number,
): Promise<PeticionVerificada> {
  const fecha = peticion.headers.get(ENCABEZADO_FECHA);
  const id = peticion.headers.get(ENCABEZADO_ID);
  const firma = peticion.headers.get(ENCABEZADO_FIRMA);
  if (!fecha || !id || !firma) return { ok: false, motivo: "sin_firma" };
  const cuerpo = await peticion.text();
  const resultado = await verificar(
    { metodo: peticion.method.toUpperCase(), ruta: rutaDe(peticion.url), fecha, id, cuerpo, firma },
    claves,
    ahora,
  );
  return resultado.ok ? { ok: true, id, cuerpo } : resultado;
}
