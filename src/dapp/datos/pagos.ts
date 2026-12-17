import { useState } from "react";
import { advanceBooking, type Booking, moduleProgress } from "../bookings";
import type { TrainingModule } from "../catalog";
import { SESSION_PRICE_USD } from "../config";
import { formatDay } from "../scheduling";
import type { PayState } from "../screens/Payment";
import type { WalletState } from "../useWallet";
import type { Horario } from "./agenda";
import { type BaseLocal, describirError } from "./base";

/** Pagar una sesión. Los errores quedan en el estado, para mostrarlos. */
export interface DatosPagos {
  /** Saldo y recarga actuales, hasta que exista el conector de pagos (P2). */
  wallet: WalletState;
  configurado: boolean;
  estado: PayState;
  /** Última sesión pagada en esta visita. */
  recienPagada: string | null;
  limpiar(): void;
  /** Devuelve la reserva si llegó a crearse, aunque falte completar el pago. */
  pagar(modulo: TrainingModule, horario: Horario): Promise<Booking | null>;
  /** Termina el pago de una reserva que quedó a medias. */
  completar(reserva: Booking): Promise<void>;
}

export function usePagosLocal(base: BaseLocal): DatosPagos {
  const { escrow, firmante, guardarReserva, reservas, setOperacion, wallet } =
    base;
  const [estado, setEstado] = useState<PayState>({ step: "idle", error: null });
  const [recienPagada, setRecienPagada] = useState<string | null>(null);

  return {
    wallet,
    configurado: base.escrowConfigured,
    estado,
    recienPagada,
    limpiar: () => setEstado({ step: "idle", error: null }),
    async pagar(modulo, horario) {
      if (!firmante) return null;
      const sessionNumber = moduleProgress(
        reservas,
        modulo.id,
      ).nextSessionNumber;
      setEstado({ step: "deploy", error: null });
      let reserva: Booking | null = null;
      try {
        const creada = await escrow.deploy(
          modulo,
          sessionNumber,
          firmante,
          `${formatDay(horario.sessionAt, horario.timezone)} ${horario.sessionAt.toISOString()}`,
        );
        reserva = {
          id: creada.contractId,
          moduleId: modulo.id,
          sessionNumber,
          wallet: firmante.address,
          contractId: creada.contractId,
          engagementId: creada.engagementId,
          amount: SESSION_PRICE_USD,
          sessionAt: horario.sessionAt.toISOString(),
          timezone: horario.timezone,
          status: "created",
          txHashes: creada.hash ? { deploy: creada.hash } : {},
          createdAt: new Date().toISOString(),
        };
        guardarReserva(reserva);
        setEstado({ step: "fund", error: null });
        const hash = await escrow.fund(reserva.contractId, firmante);
        reserva = advanceBooking(reserva, hash);
        guardarReserva(reserva);
        setEstado({ step: "idle", error: null });
        setRecienPagada(reserva.id);
        void wallet.refresh();
      } catch (causa) {
        setEstado({ step: "idle", error: describirError(causa) });
      }
      return reserva;
    },
    async completar(reserva) {
      if (!firmante) return;
      setOperacion({ step: "fund", error: null });
      try {
        const hash = await escrow.fund(reserva.contractId, firmante);
        guardarReserva(advanceBooking(reserva, hash));
        void wallet.refresh();
        setOperacion({ step: "idle", error: null });
      } catch (causa) {
        setOperacion({ step: "idle", error: describirError(causa) });
      }
    },
  };
}
