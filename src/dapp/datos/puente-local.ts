import type { Datos } from "./contexto";

type HookLocal = (escrowConfigured: boolean) => Datos;

let hook: HookLocal | null = null;

/**
 * La registra el paquete local (billetera y escrow) antes de pintar.
 * Con servidor ese paquete no se importa, así que no entra al arranque.
 */
export function registrarDatosLocales(usar: HookLocal) {
  hook = usar;
}

export function useDatosLocalesPuente(escrowConfigured: boolean): Datos {
  const usar = hook;
  if (!usar) {
    throw new Error("El modo local no está cargado.");
  }
  return usar(escrowConfigured);
}
