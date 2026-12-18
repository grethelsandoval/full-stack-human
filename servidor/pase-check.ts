import type { CryptoKey } from "jose";
import { DURACION_PASE_MS, emitirPase } from "../compartido/pase.ts";
import { sinPermiso } from "./comun/errores.ts";
import type { Contexto, Identidad } from "./comun/tipos.ts";

type ConIdentidad = Contexto & { identidad: Identidad };

/** Lo único que recibe el navegador: el pase y cuándo vence. */
export interface PaseCheck {
  pase: string;
  vence_en: string;
}

/**
 * Pase para que el navegador del builder guarde y lea su check directo en el
 * sitio de pacientes. Solo lleva su código; nada de nombre, correo ni cuenta.
 */
export async function paseCheck(
  { db, identidad, reloj }: ConIdentidad,
  clavePrivada: CryptoKey,
): Promise<PaseCheck> {
  const [persona] = await db.consultar<{ codigo_paciente: string }>(
    "select codigo_paciente from personas where id = $1 and borrada_en is null",
    [identidad.id],
  );
  if (!persona) {
    throw sinPermiso("Completa tus datos para hacer el check.");
  }
  const ahora = reloj().getTime();
  const pase = await emitirPase(
    { codigo: persona.codigo_paciente, uso: "check" },
    clavePrivada,
    ahora,
  );
  return {
    pase,
    vence_en: new Date(
      Math.floor(ahora / 1000) * 1000 + DURACION_PASE_MS,
    ).toISOString(),
  };
}
