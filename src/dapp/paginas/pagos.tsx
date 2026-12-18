import type { EstadoPago } from "../../dominio/pagos";
import type { Booking, BookingStatus } from "../bookings";
import { useDatos } from "../datos/contexto";
import { browserTimezone } from "../scheduling";
import Payments, { type PagoVista } from "../screens/Payments";
import type { PropsPagina } from "./navegacion";

/** El estado del pago de cada reserva del navegador. */
const ESTADO: Record<BookingStatus, EstadoPago> = {
  created: "creado",
  funded: "protegido",
  approved: "protegido",
  released: "liberado",
  disputed: "congelado",
};

export default function PaginaPagos({ navigate }: PropsPagina<"pagos">) {
  const { catalogo, sesiones } = useDatos();
  const pagos = [...sesiones.reservas]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .flatMap((reserva: Booking): PagoVista[] => {
      const modulo = catalogo.buscar(reserva.moduleId);
      if (!modulo) return [];
      // Sin moneda guardada, es un pago viejo de la prueba, en dólares.
      const moneda: "BOB" | "ARS" | "USD" =
        reserva.moneda === "BOB" || reserva.moneda === "ARS" ? reserva.moneda : "USD";
      const total = {
        centavos: Math.round(reserva.amount * 100),
        moneda,
      };
      const estado = ESTADO[reserva.status];
      return [
        {
          id: reserva.id,
          titulo: `Sesión ${reserva.sessionNumber} de ${modulo.sessions} · ${modulo.skill}`,
          alcance: reserva.alcance ?? "sesion",
          estado,
          total,
          pagadoEn: new Date(reserva.createdAt),
          iniciaEn: new Date(reserva.sessionAt),
          profesional: modulo.psychologist.name,
          medio: null,
          partes: [
            {
              sesion: reserva.sessionNumber,
              estado: estado === "liberado" ? "liberada" : "protegida",
              monto: total,
            },
          ],
          sesionId: reserva.id,
          moduloId: modulo.id,
        },
      ];
    });
  return (
    <Payments
      pagos={pagos}
      zona={browserTimezone()}
      onVolver={() => navigate({ name: "perfil" })}
      onModulos={() => navigate({ name: "modulos" })}
      onAbrir={(pago, destino) => {
        if (destino === "caso" && pago.sesionId)
          navigate({ name: "problema", id: pago.sesionId });
        else if (destino === "agendar" && pago.moduloId)
          navigate({ name: "agendar", id: pago.moduloId });
        else if (destino === "modulo" && pago.moduloId)
          navigate({ name: "mi-modulo", id: pago.moduloId });
        else if (pago.sesionId) navigate({ name: "sesion", id: pago.sesionId });
      }}
    />
  );
}
