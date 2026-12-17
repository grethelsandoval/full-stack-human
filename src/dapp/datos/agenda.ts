import { useState } from "react";
import { type Booking, rescheduleBooking } from "../bookings";
import type { BaseLocal } from "./base";

export interface Horario {
  moduleId: string;
  sessionAt: Date;
  timezone: string;
}

/** Elegir y cambiar el horario de una sesión. */
export interface DatosAgenda {
  /** Elegido y todavía sin pagar. Dura lo que dura la visita. */
  horario: Horario | null;
  elegir(horario: Horario): Promise<void>;
  soltar(): Promise<void>;
  reprogramar(
    reserva: Booking,
    sessionAt: Date,
    timezone: string,
  ): Promise<void>;
}

export function useAgendaLocal(base: BaseLocal): DatosAgenda {
  const [horario, setHorario] = useState<Horario | null>(null);
  return {
    horario,
    async elegir(nuevo) {
      setHorario(nuevo);
    },
    async soltar() {
      setHorario(null);
    },
    async reprogramar(reserva, sessionAt, timezone) {
      base.guardarReserva({
        ...rescheduleBooking(reserva, sessionAt),
        timezone,
      });
    },
  };
}
