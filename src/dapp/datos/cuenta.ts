import { useState } from "react";
import { loadName, saveName } from "../profile";
import { type BaseLocal, useLectura } from "./base";

/**
 * Versión de los términos y la política de privacidad que se acepta en el
 * primer acceso. Cambia cuando cambie su texto.
 */
export const VERSION_TERMINOS = "2026-12-17";

/** Edad que se acepta en el primer acceso, en años cumplidos. */
export const EDAD = { minima: 14, maxima: 100 } as const;

/** Lo que la persona escribe en su primer acceso. */
export interface PrimerAcceso {
  nombre: string;
  profesion: string | null;
  edad: number | null;
  versionTerminos: string;
}

/** Lo que queda guardado además del nombre. */
export interface PrimerAccesoGuardado {
  profesion: string | null;
  edad: number | null;
  terminos: { version: string; aceptadosEn: string };
}

/** Entrar, salir y completar los datos del primer acceso. */
export interface DatosCuenta {
  autenticada: boolean;
  /** null mientras falta el primer acceso. */
  nombre: string | null;
  /** El que entrega Google, para proponerlo. */
  nombreSugerido: string;
  /** La persona acaba de cerrar sesión en esta pestaña. */
  cerroSesion: boolean;
  /**
   * Primer acceso guardado en este navegador. null con servidor: ahí la
   * versión aceptada vive en la cuenta, no en una dirección de billetera.
   */
  primerAcceso: PrimerAccesoGuardado | null;
  /** Falla con ErrorIngreso si la persona cancela o se corta la conexión. */
  entrar(): Promise<void>;
  salir(): Promise<void>;
  completarPrimerAcceso(datos: PrimerAcceso): Promise<void>;
}

// ---------- reglas del formulario ----------

/** Mínimo 2 letras: los números y espacios no cuentan. */
export function nombreValido(nombre: string) {
  return (nombre.match(/\p{L}/gu) ?? []).length >= 2;
}

/** Vacía es válida (es opcional). Si no, años enteros dentro de EDAD. */
export function leerEdad(
  texto: string,
): { valida: true; edad: number | null } | { valida: false } {
  const limpio = texto.trim();
  if (limpio === "") return { valida: true, edad: null };
  if (!/^\d{1,3}$/.test(limpio)) return { valida: false };
  const edad = Number(limpio);
  return edad >= EDAD.minima && edad <= EDAD.maxima
    ? { valida: true, edad }
    : { valida: false };
}

// ---------- errores al entrar ----------

export type MotivoIngreso = "cancelado" | "sin-conexion";

/** Error conocido del ingreso con Google. */
export class ErrorIngreso extends Error {
  constructor(readonly motivo: MotivoIngreso) {
    super(
      motivo === "cancelado" ? "Ingreso cancelado." : "Se cortó la conexión.",
    );
    this.name = "ErrorIngreso";
  }
}

export type ResultadoIngreso =
  | { tipo: MotivoIngreso }
  | { tipo: "error"; mensaje: string };

/** Qué le pasó a la persona al intentar entrar, para decírselo. */
export function clasificarErrorIngreso(causa: unknown): ResultadoIngreso {
  if (causa instanceof ErrorIngreso) return { tipo: causa.motivo };
  // DOMException no siempre hereda de Error: se mira solo su nombre.
  if (
    typeof causa === "object" &&
    causa !== null &&
    (causa as { name?: unknown }).name === "AbortError"
  )
    return { tipo: "cancelado" };
  if (causa instanceof TypeError && /fetch|network/i.test(causa.message))
    return { tipo: "sin-conexion" };
  if (typeof navigator !== "undefined" && navigator.onLine === false)
    return { tipo: "sin-conexion" };
  return {
    tipo: "error",
    mensaje:
      causa instanceof Error && causa.message
        ? causa.message
        : "No se pudo entrar. Vuelve a intentarlo.",
  };
}

// ---------- versión local ----------

const CLAVE_PRIMER_ACCESO = "fsh-hub:primer-acceso";

export function cargarPrimerAcceso(
  direccion: string,
): PrimerAccesoGuardado | null {
  if (!direccion) return null;
  try {
    const crudo = window.localStorage.getItem(
      `${CLAVE_PRIMER_ACCESO}:${direccion}`,
    );
    return crudo ? (JSON.parse(crudo) as PrimerAccesoGuardado) : null;
  } catch {
    return null;
  }
}

function guardarPrimerAcceso(direccion: string, datos: PrimerAccesoGuardado) {
  try {
    window.localStorage.setItem(
      `${CLAVE_PRIMER_ACCESO}:${direccion}`,
      JSON.stringify(datos),
    );
  } catch {
    /* sin almacenamiento: vale solo para esta visita */
  }
}

export function useCuentaLocal(base: BaseLocal): DatosCuenta {
  const { direccion, wallet, alCambiar } = base;
  const [cerroSesion, setCerroSesion] = useState(false);
  const nombre = useLectura(base, loadName);
  const guardado = direccion ? cargarPrimerAcceso(direccion) : null;
  return {
    autenticada: wallet.isAuthenticated && direccion !== "",
    nombre,
    nombreSugerido: wallet.profileName ?? "",
    cerroSesion,
    primerAcceso: guardado,
    async entrar() {
      setCerroSesion(false);
      wallet.login();
    },
    async salir() {
      wallet.logout();
      setCerroSesion(true);
    },
    async completarPrimerAcceso({ nombre, profesion, edad, versionTerminos }) {
      if (!direccion) throw new Error("Primero entra con Google.");
      if (!nombreValido(nombre)) throw new Error("Escribe al menos 2 letras.");
      if (edad !== null && !leerEdad(String(edad)).valida)
        throw new Error("Revisa tu edad.");
      guardarPrimerAcceso(direccion, {
        profesion: profesion?.trim() || null,
        edad,
        terminos: {
          version: versionTerminos,
          aceptadosEn: new Date().toISOString(),
        },
      });
      saveName(direccion, nombre);
      alCambiar();
    },
  };
}
