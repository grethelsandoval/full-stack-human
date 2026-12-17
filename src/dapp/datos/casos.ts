import { type Booking, markDisputed } from "../bookings";
import { type BaseLocal, describirError } from "./base";

/** Problemas reportados sobre una sesión. */
export interface DatosCasos {
  /** Devuelve true si quedó abierto. El error queda en `sesiones.estado`. */
  abrir(reserva: Booking): Promise<boolean>;
}

export function useCasosLocal(base: BaseLocal): DatosCasos {
  const { escrow, firmante, guardarReserva, setOperacion } = base;
  return {
    async abrir(reserva) {
      if (!firmante) return false;
      setOperacion({ step: "dispute", error: null });
      try {
        const hash = await escrow.dispute(reserva.contractId, firmante);
        guardarReserva(markDisputed(reserva, hash));
        setOperacion({ step: "idle", error: null });
        return true;
      } catch (causa) {
        setOperacion({ step: "idle", error: describirError(causa) });
        return false;
      }
    },
  };
}
