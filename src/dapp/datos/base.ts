import { useMemo } from "react";
import type { Booking } from "../bookings";
import type { EscrowActions, EscrowSigner } from "../escrow";
import type { ConfirmState } from "../screens/Session";
import type { WalletState } from "../useWallet";

/** Lo que comparten las versiones locales de cada sección. */
export interface BaseLocal {
  /** Cuenta en uso. Vacía si nadie entró: entonces las lecturas no dan nada. */
  direccion: string;
  /** Aumenta con cada escritura, para volver a leer. */
  version: number;
  alCambiar: () => void;
  wallet: WalletState;
  escrow: EscrowActions;
  escrowConfigured: boolean;
  firmante: EscrowSigner | null;
  reservas: Booking[];
  guardarReserva: (reserva: Booking) => void;
  /** Firma en curso sobre una sesión. La comparten pagos, sesiones y casos. */
  operacion: ConfirmState;
  setOperacion: (operacion: ConfirmState) => void;
}

/** Lee del navegador y conserva el resultado hasta la siguiente escritura. */
export function useLectura<T>(
  { direccion, version }: Pick<BaseLocal, "direccion" | "version">,
  leer: (direccion: string) => T,
): T {
  return useMemo(() => {
    void version;
    return leer(direccion);
  }, [direccion, version, leer]);
}

export function describirError(error: unknown) {
  return error instanceof Error
    ? error.message
    : "Ocurrió un error inesperado.";
}
