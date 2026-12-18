import type { CryptoKey } from "jose";
import { DURACION_PASE_MS, emitirPase } from "../compartido/pase.ts";
import { ErrorApi, sinPermiso } from "./comun/errores.ts";
import type { Contexto, Identidad } from "./comun/tipos.ts";

type ConIdentidad = Contexto & { identidad: Identidad };

export const URL_PACIENTES = "URL_PACIENTES";

/** Lo que el panel abre: el pase, cuándo vence y la dirección del sitio. */
export interface PasePacientes {
  pase: string;
  vence_en: string;
  url: string;
}

const noDisponible = () =>
  new ErrorApi("no_disponible", 503, "Disponible pronto");

/**
 * Pase de un solo uso para vincular la cuenta de Google de la profesional
 * con el sitio de pacientes. El sujeto es su id: no viaja ningún correo.
 * Sin la dirección del sitio o sin la clave, no se emite.
 */
export async function pasePacientes(
  { db, identidad, reloj }: ConIdentidad,
  clavePrivada: CryptoKey | null,
): Promise<PasePacientes> {
  if (!identidad.profesionalId) throw sinPermiso();
  const [fila] = await db.consultar<{ estado: string }>(
    "select estado from profesionales where id = $1",
    [identidad.profesionalId],
  );
  if (fila?.estado !== "activa") throw sinPermiso();

  const url = process.env[URL_PACIENTES]?.trim();
  if (!url || !clavePrivada) throw noDisponible();

  const ahora = reloj().getTime();
  const pase = await emitirPase(
    { codigo: identidad.profesionalId, uso: "vincular" },
    clavePrivada,
    ahora,
  );
  return {
    pase,
    vence_en: new Date(
      Math.floor(ahora / 1000) * 1000 + DURACION_PASE_MS,
    ).toISOString(),
    url,
  };
}
