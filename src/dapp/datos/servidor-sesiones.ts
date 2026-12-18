/**
 * Agenda, pagos, sesiones y casos contra el servidor. Esta tarea solo deja
 * la lectura de las sesiones: el resto entra en la tarea siguiente y no toca
 * el modo de prueba.
 */
import { useState } from "react";
import type { Booking, BookingStatus } from "../bookings";
import type { ConfirmState } from "../screens/Session";
import type { DatosAgenda } from "./agenda";
import type { DatosCasos } from "./casos";
import type { DatosPagos } from "./pagos";
import type { DatosSesiones } from "./sesiones";

const PRONTO = "Disponible pronto.";
const ZONA = "America/La_Paz";
const OCIOSO: ConfirmState = { step: "idle", error: null };

/** Una sesión tal como la devuelve `GET /api/mis-sesiones`. */
export interface SesionApi {
  id: string;
  moduloId: string;
  iniciaEn: string;
  numero: number;
  estado: string;
  puedeConfirmar: boolean;
}

function estadoDe(sesion: SesionApi): BookingStatus {
  if (sesion.estado === "retenida") return "created";
  if (
    sesion.estado === "confirmada" ||
    sesion.estado === "sin_respuesta" ||
    sesion.estado === "falta" ||
    sesion.estado === "perdida"
  ) {
    return "released";
  }
  return "funded";
}

/** Lo mínimo para mostrar la sesión. El pago y la agenda llegan después. */
export function reservasDe(cuenta: string, sesiones: SesionApi[]): Booking[] {
  return sesiones.map((sesion) => ({
    id: sesion.id,
    moduleId: sesion.moduloId,
    sessionNumber: sesion.numero,
    wallet: cuenta,
    contractId: sesion.id,
    engagementId: sesion.id,
    amount: 0,
    sessionAt: sesion.iniciaEn,
    timezone: ZONA,
    status: estadoDe(sesion),
    txHashes: {},
    createdAt: sesion.iniciaEn,
    psychologistMarkedAt: sesion.puedeConfirmar ? sesion.iniciaEn : undefined,
    absences: sesion.estado === "falta" ? 1 : undefined,
    studentAbsentAt: sesion.estado === "falta" ? sesion.iniciaEn : undefined,
  }));
}

export function useSesionesServidor(
  reservas: Booking[],
  cuenta = "",
): DatosSesiones {
  // El error queda marcado con la cuenta: al salir o cambiar, no se ve.
  const [guardado, setGuardado] = useState<{
    cuenta: string;
    valor: ConfirmState;
  }>({ cuenta, valor: OCIOSO });
  const estado = guardado.cuenta === cuenta ? guardado.valor : OCIOSO;
  const fijar = (valor: ConfirmState) => setGuardado({ cuenta, valor });
  return {
    reservas,
    buscar: (id) => reservas.find((reserva) => reserva.id === id) ?? null,
    estado,
    limpiar: () => fijar(OCIOSO),
    async confirmar() {
      fijar({ step: "idle", error: PRONTO });
      return false;
    },
  };
}

export function useAgendaServidor(): DatosAgenda {
  return {
    horario: null,
    disponibles: () => ({ horarios: [], zonaProfesional: ZONA }),
    async elegir() {
      throw new Error(PRONTO);
    },
    async soltar() {},
    async reprogramar() {
      throw new Error(PRONTO);
    },
  };
}

const PAGO_QUIETO = { step: "idle" as const, error: null };

export function usePagosServidor(): DatosPagos {
  return {
    precios: [],
    saldo: null,
    medios: [],
    credito: null,
    venceEn: null,
    estado: PAGO_QUIETO,
    recienPagada: null,
    limpiar() {},
    async pagar() {
      return "nada";
    },
    async completar() {
      return "nada";
    },
    async usarHorario() {
      return false;
    },
    async recargar() {
      throw new Error(PRONTO);
    },
  };
}

export function useCasosServidor(): DatosCasos {
  return {
    async abrir() {
      return false;
    },
    buscar: () => null,
    async reportar() {
      throw new Error(PRONTO);
    },
  };
}
