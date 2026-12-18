// Quién entra al sitio de pacientes. El token dice qué cuenta de Google es;
// esta base, si esa cuenta está vinculada a una profesional activa. El pase
// de uso `vincular` solo hace falta la primera vez.

import { decodeJwt } from "jose";
import type { CryptoKey } from "jose";
import { esUuid } from "../../compartido/contrato.ts";
import {
  VARIABLE_PUBLICA,
  clavesPublicasDePase,
  comprobarPase,
} from "../../compartido/pase.ts";
import type { Db } from "../../servidor/comun/db.ts";
import {
  ErrorApi,
  sinPermiso,
  sinSesion,
} from "../../servidor/comun/errores.ts";
import {
  verificarToken,
  type Verificador,
} from "../../servidor/comun/identidad.ts";
import type { Identidad } from "./comun/contexto.ts";

export const MENSAJE_SIN_ACCESO = "Esta cuenta no tiene acceso";
export const MENSAJE_SESION_CERRADA = "Tu sesión se cerró";
const MENSAJE_CONFIRMA = "Confirma que eres tú para continuar.";

const noDisponible = () =>
  new ErrorApi("no_disponible", 503, "Disponible pronto");

export interface CuentaGoogle {
  id: string;
  correo: string;
  /** `aal2` cuando ya pasó el segundo paso. */
  aal: "aal1" | "aal2";
}

interface FilaProfesional {
  id: string;
  estado: string;
  cuenta_id: string | null;
  correo: string | null;
}

export type Decision =
  | { tipo: "anonima" }
  | { tipo: "vincular"; cuenta: CuentaGoogle }
  | { tipo: "entra"; identidad: Identidad; cuenta: CuentaGoogle }
  | { tipo: "denegada"; mensaje: string };

let verificadorActivo: Verificador | null = null;

/** Claves con las que este proceso comprueba el token de Supabase Auth. */
export function activarVerificador(verificador: Verificador | null) {
  verificadorActivo = verificador;
}

function tokenDe(cabeceras: Headers): string | null {
  const cabecera = cabeceras.get("authorization");
  const [tipo, token] = cabecera?.split(" ") ?? [];
  return tipo?.toLowerCase() === "bearer" && token ? token : null;
}

function esClaveRepetida(error: unknown): boolean {
  const actual = error as { code?: unknown; cause?: { code?: unknown } };
  return actual.code === "23505" || actual.cause?.code === "23505";
}

async function leerCuenta(
  cabeceras: Headers,
  ahora: Date,
): Promise<CuentaGoogle | null> {
  const token = tokenDe(cabeceras);
  if (!token || !verificadorActivo) return null;
  const cuenta = await verificarToken(token, verificadorActivo, ahora);
  if (!cuenta || !esUuid(cuenta.id)) return null;
  let aal: CuentaGoogle["aal"] = "aal1";
  try {
    if (decodeJwt(token).aal === "aal2") aal = "aal2";
  } catch {
    return null;
  }
  return { id: cuenta.id, correo: cuenta.correo, aal };
}

async function profesionalDe(
  db: Db,
  cuenta: CuentaGoogle,
): Promise<FilaProfesional | undefined> {
  const [porCuenta] = await db.consultar<FilaProfesional>(
    `select id, estado, cuenta_id, correo from profesionales where cuenta_id = $1`,
    [cuenta.id],
  );
  if (porCuenta) return porCuenta;
  const [porCorreo] = await db.consultar<FilaProfesional>(
    `select id, estado, cuenta_id, correo from profesionales where correo = $1`,
    [cuenta.correo],
  );
  return porCorreo;
}

function identidadDe(fila: FilaProfesional, cuenta: CuentaGoogle): Identidad {
  return {
    rol: "profesional",
    profesionalId: fila.id,
    correo: cuenta.correo,
    segundoFactor: true,
  };
}

/**
 * Qué puede hacer esta petición. Una profesional de baja que ya había
 * vinculado su correo pierde la sesión. Sin segundo paso no hay datos.
 * Una cuenta de Google aún no vinculada puede presentar el pase.
 */
export async function decidir(
  db: Db,
  cabeceras: Headers,
  ahora: Date,
): Promise<Decision> {
  const cuenta = await leerCuenta(cabeceras, ahora);
  if (!cuenta) return { tipo: "anonima" };

  const fila = await profesionalDe(db, cuenta);
  const eraSuya =
    fila?.cuenta_id === cuenta.id || fila?.correo === cuenta.correo;
  if (fila?.estado === "baja" && eraSuya) {
    return { tipo: "denegada", mensaje: MENSAJE_SESION_CERRADA };
  }
  if (cuenta.aal !== "aal2") {
    return { tipo: "denegada", mensaje: MENSAJE_CONFIRMA };
  }
  if (fila?.estado === "activa" && fila.cuenta_id === cuenta.id) {
    return { tipo: "entra", identidad: identidadDe(fila, cuenta), cuenta };
  }
  if (fila?.estado === "activa" && fila.cuenta_id && fila.cuenta_id !== cuenta.id) {
    return { tipo: "denegada", mensaje: MENSAJE_SIN_ACCESO };
  }
  return { tipo: "vincular", cuenta };
}

/** Para el contexto de cada petición. Sin vínculo todavía, nadie. */
export async function identificar(
  db: Db,
  solicitud: Request,
  ahora: Date,
): Promise<Identidad | null> {
  const decision = await decidir(db, solicitud.headers, ahora);
  if (decision.tipo === "denegada") throw sinPermiso(decision.mensaje);
  if (decision.tipo === "entra") return decision.identidad;
  return null;
}

export async function listarAlumnos(
  db: Db,
  profesionalId: string,
): Promise<string[]> {
  const filas = await db.consultar<{ codigo: string }>(
    `select codigo from asignaciones
     where profesional_id = $1
     order by desde, codigo`,
    [profesionalId],
  );
  return filas.map((fila) => fila.codigo);
}

/** Lista de sus alumnos. Exige cuenta vinculada, activa y con segundo paso. */
export async function verAlumnos(
  db: Db,
  cabeceras: Headers,
  ahora: Date,
): Promise<{ alumnos: string[] }> {
  const decision = await decidir(db, cabeceras, ahora);
  if (decision.tipo === "anonima") throw sinSesion();
  if (decision.tipo === "denegada") throw sinPermiso(decision.mensaje);
  if (decision.tipo !== "entra") throw sinPermiso(MENSAJE_SIN_ACCESO);
  return { alumnos: await listarAlumnos(db, decision.identidad.profesionalId) };
}

let clavesGuardadas: { valor: string; claves: Promise<CryptoKey[]> } | undefined;

function clavesDePase(): Promise<CryptoKey[]> {
  const entorno = {
    [VARIABLE_PUBLICA]: process.env[VARIABLE_PUBLICA],
    [`${VARIABLE_PUBLICA}_ANTERIOR`]: process.env[`${VARIABLE_PUBLICA}_ANTERIOR`],
  };
  if (!entorno[VARIABLE_PUBLICA]) throw noDisponible();
  const valor = JSON.stringify(entorno);
  if (clavesGuardadas?.valor !== valor) {
    clavesGuardadas = { valor, claves: clavesPublicasDePase(entorno) };
  }
  return clavesGuardadas.claves;
}

function leerPase(cuerpo: unknown): string {
  const pase =
    typeof cuerpo === "object" && cuerpo !== null && "pase" in cuerpo
      ? (cuerpo as { pase: unknown }).pase
      : undefined;
  if (typeof pase !== "string" || pase.trim() === "") {
    throw sinPermiso(MENSAJE_SIN_ACCESO);
  }
  return pase.trim();
}

/**
 * Vincula la cuenta de Google con la profesional del pase. La escritura es
 * una sola sentencia con `cuenta_id is null`: de dos peticiones a la vez,
 * una sola gana. La misma cuenta puede repetir el pase sin cambiar nada.
 */
export async function vincular(
  db: Db,
  cabeceras: Headers,
  cuerpo: unknown,
  ahora: Date,
): Promise<{ alumnos: string[] }> {
  const decision = await decidir(db, cabeceras, ahora);
  if (decision.tipo === "anonima") throw sinSesion();
  if (decision.tipo === "denegada") throw sinPermiso(decision.mensaje);
  const cuenta = decision.cuenta;
  const pase = leerPase(cuerpo);
  const comprobado = await comprobarPase(pase, await clavesDePase(), {
    uso: "vincular",
    ahora: ahora.getTime(),
  });
  if (!comprobado.ok) throw sinPermiso(MENSAJE_SIN_ACCESO);

  const profesionalId = comprobado.codigo;
  try {
    const filas = await db.consultar<{ id: string }>(
      `update profesionales
       set cuenta_id = $2, correo = $3, actualizada_en = $4
       where id = $1 and estado = 'activa' and cuenta_id is null
       returning id`,
      [profesionalId, cuenta.id, cuenta.correo, ahora],
    );
    if (filas.length === 1) {
      return { alumnos: await listarAlumnos(db, profesionalId) };
    }
  } catch (error) {
    if (esClaveRepetida(error)) throw sinPermiso(MENSAJE_SIN_ACCESO);
    throw error;
  }

  const [fila] = await db.consultar<{
    cuenta_id: string | null;
    estado: string;
  }>("select cuenta_id, estado from profesionales where id = $1", [
    profesionalId,
  ]);
  if (fila?.estado === "activa" && fila.cuenta_id === cuenta.id) {
    return { alumnos: await listarAlumnos(db, profesionalId) };
  }
  throw sinPermiso(MENSAJE_SIN_ACCESO);
}
