import { isAbsence, moduleProgress } from "../bookings";
import { useDatos } from "../datos/contexto";
import { ConfirmSession, Released, Ticket } from "../screens/Session";
import { SesionNoEncontrada } from "./comun";
import { type PropsPagina, useDestinos } from "./navegacion";

export default function PaginaSesion({
  route,
  navigate,
  now,
}: PropsPagina<"sesion" | "confirmar" | "liberada">) {
  const { casos, catalogo, pagos, sesiones } = useDatos();
  const { aAgendar, aInicio, aModulo, aSesion } = useDestinos(navigate);
  const reserva = sesiones.buscar(route.id);
  const modulo = reserva && catalogo.buscar(reserva.moduleId);
  if (!reserva || !modulo) return <SesionNoEncontrada onVolver={aInicio} />;
  const { id } = reserva;
  const { simularInicio } = sesiones;

  // Las direcciones de confirmar y de «liberada» solo valen en su estado: si no,
  // se muestra el ticket, que dice en qué está la sesión.
  // Con un reporte abierto también se ve, para explicar por qué no se confirma.
  const confirmable =
    (reserva.status === "funded" ||
      reserva.status === "approved" ||
      reserva.status === "disputed") &&
    !isAbsence(reserva);
  const liberada = reserva.status === "released" && !isAbsence(reserva);

  if (route.name === "confirmar" && confirmable) {
    return (
      <ConfirmSession
        booking={reserva}
        module={modulo}
        state={sesiones.estado}
        onClose={() => aSesion(reserva)}
        onConfirm={async () => {
          if (await sesiones.confirmar(reserva))
            navigate({ name: "liberada", id });
        }}
        onDispute={async () => {
          if (await casos.abrir(reserva)) navigate({ name: "sesion", id });
        }}
      />
    );
  }

  if (route.name === "liberada" && liberada) {
    return (
      <Released
        booking={reserva}
        progress={moduleProgress(sesiones.reservas, modulo.id, modulo)}
        onNext={() => aAgendar(modulo)}
        onHome={aInicio}
        onClaim={() => navigate({ name: "reclamar", id: modulo.id })}
      />
    );
  }

  return (
    <Ticket
      booking={reserva}
      module={modulo}
      now={now}
      fresh={pagos.recienPagada === id}
      busy={sesiones.estado.step !== "idle"}
      error={pagos.estado.error ?? sesiones.estado.error}
      onBack={() => navigate({ name: "sesiones" })}
      onFund={() => void pagos.completar(reserva)}
      onReschedule={() => navigate({ name: "reprogramar", id })}
      onConfirm={() => {
        sesiones.limpiar();
        navigate({ name: "confirmar", id });
      }}
      onProblem={() => navigate({ name: "problema", id })}
      onNewSession={() => aAgendar(modulo)}
      onModule={() => aModulo(modulo)}
      onSimulateStart={
        simularInicio ? () => void simularInicio(reserva) : undefined
      }
    />
  );
}
