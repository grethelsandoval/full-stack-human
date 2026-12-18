import { useEffect, useRef } from "react";
import {
  advanceBooking,
  type Booking,
  canConfirm,
  markedAt,
  loadBookings,
  saveBooking,
} from "../bookings";
import { bookingFromEscrow, bookingsToRestore } from "../recovery";
import { browserTimezone } from "../scheduling";
import type { ConfirmState } from "../screens/Session";
import { type BaseLocal, describirError } from "./base";

/** Sesiones reservadas y su confirmación. */
export interface DatosSesiones {
  reservas: Booking[];
  buscar(id: string): Booking | null;
  /** Firma en curso sobre una sesión: pagarla, confirmarla o reportarla. */
  estado: ConfirmState;
  limpiar(): void;
  /**
   * Devuelve true si el pago quedó liberado. No hace nada si la profesional no
   * la inició o si no está pagada. Si ya estaba confirmada, solo libera.
   */
  confirmar(reserva: Booking): Promise<boolean>;
  /**
   * Solo en modo de prueba, sin servidor ni panel de la profesional: marca la
   * sesión como iniciada ahora. La versión del servidor no la tiene.
   */
  simularInicio?: (reserva: Booking) => Promise<void>;
}

export function useSesionesLocal(base: BaseLocal): DatosSesiones {
  const { escrow, firmante, guardarReserva, reservas, setOperacion } = base;
  useRecuperacion(base);

  return {
    reservas,
    buscar: (id) => reservas.find((reserva) => reserva.id === id) ?? null,
    estado: base.operacion,
    limpiar: () => setOperacion({ step: "idle", error: null }),
    async simularInicio(reserva) {
      if (reserva.status !== "funded" || markedAt(reserva)) return;
      guardarReserva({
        ...reserva,
        psychologistMarkedAt: new Date().toISOString(),
      });
    },
    async confirmar(reserva) {
      if (reserva.status === "disputed") {
        setOperacion({
          step: "idle",
          error:
            "Esta sesión tiene un reporte abierto: no se puede confirmar hasta que el equipo lo resuelva.",
        });
        return false;
      }
      if (!firmante || !canConfirm(reserva)) return false;
      let actual = reserva;
      try {
        if (actual.status === "funded") {
          setOperacion({ step: "approve", error: null });
          const hash = await escrow.approve(actual.contractId, firmante);
          actual = advanceBooking(actual, hash);
          guardarReserva(actual);
        }
        setOperacion({ step: "release", error: null });
        const hash = await escrow.release(actual.contractId, firmante);
        guardarReserva(advanceBooking(actual, hash));
        setOperacion({ step: "idle", error: null });
        return true;
      } catch (causa) {
        setOperacion({ step: "idle", error: describirError(causa) });
        return false;
      }
    },
  };
}

/**
 * Una vez por cuenta: trae sus escrows del indexador y completa o actualiza
 * las reservas del navegador (otro dispositivo, datos borrados, etc.).
 */
function useRecuperacion({
  direccion,
  escrow,
  escrowConfigured,
  alCambiar,
}: BaseLocal) {
  const escrowRef = useRef(escrow);
  useEffect(() => {
    escrowRef.current = escrow;
  }, [escrow]);
  const hechaPara = useRef<string | null>(null);
  useEffect(() => {
    if (!direccion || !escrowConfigured || hechaPara.current === direccion)
      return;
    hechaPara.current = direccion;
    let cancelada = false;
    (async () => {
      try {
        const escrows = await escrowRef.current.listMine(direccion);
        const recuperadas = escrows
          .map((item) => bookingFromEscrow(item, direccion, browserTimezone()))
          .filter((item): item is Booking => item !== null);
        const cambios = bookingsToRestore(loadBookings(direccion), recuperadas);
        if (cancelada || cambios.length === 0) return;
        cambios.forEach(saveBooking);
        alCambiar();
      } catch {
        /* indexer unavailable: keep the local copy */
      }
    })();
    return () => {
      cancelada = true;
    };
  }, [direccion, escrowConfigured, alCambiar]);
}
