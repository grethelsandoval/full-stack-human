import { useCallback, useState } from "react";
import { type Booking, loadBookings, saveBooking } from "../bookings";
import { useEscrow } from "../escrow";
import type { ConfirmState } from "../screens/Session";
import { useWallet } from "../useWallet";
import { useAgendaLocal } from "./agenda";
import { useAvisosLocal } from "./avisos";
import { type BaseLocal, useLectura } from "./base";
import { useCasosLocal } from "./casos";
import { useCatalogoLocal } from "./catalogo";
import { useCertificadosLocal } from "./certificados";
import { useCheckLocal } from "./check";
import { useCuentaLocal } from "./cuenta";
import { usePagosLocal } from "./pagos";
import { usePerfilLocal } from "./perfil";
import { useSesionesLocal } from "./sesiones";
import type { Datos } from "./contexto";

/** Versión local: guarda en el navegador y paga con el escrow de prueba. */
export function useDatosLocales(escrowConfigured: boolean): Datos {
  const wallet = useWallet();
  const escrow = useEscrow();
  const direccion = wallet.address ?? "";
  const [version, setVersion] = useState(0);
  const alCambiar = useCallback(() => setVersion((v) => v + 1), []);
  const [operacion, setOperacion] = useState<ConfirmState>({
    step: "idle",
    error: null,
  });

  const base: BaseLocal = {
    direccion,
    version,
    alCambiar,
    wallet,
    escrow,
    escrowConfigured,
    firmante: direccion
      ? { address: direccion, signXdr: wallet.signXdr }
      : null,
    reservas: useLectura({ direccion, version }, loadBookings),
    guardarReserva(reserva: Booking) {
      saveBooking(reserva);
      alCambiar();
    },
    operacion,
    setOperacion,
  };

  return {
    cuenta: useCuentaLocal(base),
    check: useCheckLocal(base),
    catalogo: useCatalogoLocal(base),
    agenda: useAgendaLocal(base),
    pagos: usePagosLocal(base),
    sesiones: useSesionesLocal(base),
    casos: useCasosLocal(base),
    certificados: useCertificadosLocal(base),
    perfil: usePerfilLocal(base),
    avisos: useAvisosLocal(base),
  };
}
