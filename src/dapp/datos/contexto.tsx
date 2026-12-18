import { createContext, useCallback, useContext, useState } from "react";
import { type Booking, loadBookings, saveBooking } from "../bookings";
import { useEscrow } from "../escrow";
import type { ConfirmState } from "../screens/Session";
import { useWallet } from "../useWallet";
import { type DatosAgenda, useAgendaLocal } from "./agenda";
import { type DatosAvisos, useAvisosLocal } from "./avisos";
import { type BaseLocal, useLectura } from "./base";
import { type DatosCasos, useCasosLocal } from "./casos";
import { type DatosCatalogo, useCatalogoLocal } from "./catalogo";
import { type DatosCertificados, useCertificadosLocal } from "./certificados";
import { type DatosCheck, useCheckLocal } from "./check";
import { type DatosCuenta, useCuentaLocal } from "./cuenta";
import { type DatosPagos, usePagosLocal } from "./pagos";
import { type DatosPerfil, usePerfilLocal } from "./perfil";
import { type DatosSesiones, useSesionesLocal } from "./sesiones";

/**
 * De dónde salen los datos de la app. Cada sección tiene su interfaz: las
 * lecturas son inmediatas sobre lo ya cargado y las escrituras devuelven una
 * promesa. Hoy todo vive en el navegador.
 */
export interface Datos {
  cuenta: DatosCuenta;
  check: DatosCheck;
  catalogo: DatosCatalogo;
  agenda: DatosAgenda;
  pagos: DatosPagos;
  sesiones: DatosSesiones;
  casos: DatosCasos;
  certificados: DatosCertificados;
  perfil: DatosPerfil;
  avisos: DatosAvisos;
  /**
   * Versión de servidor: verdadero mientras llega la primera lectura de esta
   * cuenta. El modo local no lo usa.
   */
  cargando?: boolean;
  /** La lectura del servidor falló. No se vuelve al modo local. */
  error?: string | null;
  reintentar?: () => void;
}

export const ContextoDatos = createContext<Datos | null>(null);

export function useDatos(): Datos {
  const datos = useContext(ContextoDatos);
  if (!datos) throw new Error("Falta ContextoDatos alrededor de la pantalla.");
  return datos;
}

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
