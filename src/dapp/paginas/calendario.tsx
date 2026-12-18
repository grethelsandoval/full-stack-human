import type { EstadoDeSesion } from "../../ui";
import type { Booking, BookingStatus } from "../bookings";
import { useDatos } from "../datos/contexto";
import { browserTimezone } from "../scheduling";
import Calendar, { type SesionCalendario } from "../screens/Calendar";
import type { PropsPagina } from "./navegacion";

/** Cómo se ve cada reserva del navegador. Las que no se pagaron no aparecen. */
const ESTADO: Record<BookingStatus, EstadoDeSesion | null> = {
  created: null,
  funded: "programada",
  approved: "confirmada",
  released: "confirmada",
  disputed: "sin-confirmar",
};

export default function PaginaCalendario({
  navigate,
  now,
}: PropsPagina<"calendario">) {
  const { catalogo, sesiones } = useDatos();
  const lista = sesiones.reservas.flatMap(
    (reserva: Booking): SesionCalendario[] => {
      const estado = ESTADO[reserva.status];
      const modulo = catalogo.buscar(reserva.moduleId);
      if (!estado || !modulo) return [];
      return [
        {
          id: reserva.id,
          iniciaEn: new Date(reserva.sessionAt),
          minutos: modulo.sessionMinutes,
          titulo: `Sesión ${reserva.sessionNumber} de ${modulo.sessions} · ${modulo.skill}`,
          profesional: modulo.psychologist.name,
          estado,
          pagoLiberado: reserva.status === "released",
        },
      ];
    },
  );
  return (
    <Calendar
      sesiones={lista}
      zona={browserTimezone()}
      ahora={now}
      enlaceSesion={(id) =>
        `${window.location.origin}${window.location.pathname}#/sesion/${id}`
      }
      onVolver={() => navigate({ name: "perfil" })}
      onAbrirSesion={(id) => navigate({ name: "sesion", id })}
      onReprogramar={(id) => navigate({ name: "reprogramar", id })}
      onModulos={() => navigate({ name: "modulos" })}
    />
  );
}
