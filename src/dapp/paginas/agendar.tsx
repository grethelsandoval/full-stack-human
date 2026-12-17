import { canReschedule, moduleProgress } from "../bookings";
import { useDatos } from "../datos/contexto";
import Schedule from "../screens/Schedule";
import { Reschedule } from "../screens/Session";
import { ModuloNoEncontrado, NoEncontrado, SesionNoEncontrada } from "./comun";
import { FichaModulo } from "./modulos";
import { type PropsPagina, useDestinos } from "./navegacion";

export default function PaginaAgendar({
  route,
  navigate,
  now,
}: PropsPagina<"agendar" | "reprogramar">) {
  return route.name === "agendar" ? (
    <Agendar route={route} navigate={navigate} now={now} />
  ) : (
    <Reprogramar route={route} navigate={navigate} now={now} />
  );
}

function Agendar({ route, navigate, now }: PropsPagina<"agendar">) {
  const { agenda, catalogo, sesiones } = useDatos();
  const { aInicio, aModulo } = useDestinos(navigate);
  const modulo = catalogo.buscar(route.id);
  if (!modulo) return <ModuloNoEncontrado onVolver={aInicio} />;

  const avance = moduleProgress(sesiones.reservas, modulo.id);
  // Un «próximamente» no se agenda, salvo para quien ya lo empezó (D-37).
  const cerrado = modulo.upcoming && avance.sessions.length === 0;
  if (
    cerrado ||
    avance.active ||
    avance.completed ||
    avance.disputed ||
    avance.abandoned
  )
    return <FichaModulo modulo={modulo} navigate={navigate} />;

  return (
    <Schedule
      title={`Agenda tu sesión ${avance.nextSessionNumber}`}
      step="1 / 2"
      psychologist={modulo.psychologist}
      minutes={modulo.sessionMinutes}
      ctaLabel="Continuar al pago"
      now={now}
      onBack={() => aModulo(modulo)}
      onConfirm={async (sessionAt, timezone) => {
        await agenda.elegir({ moduleId: modulo.id, sessionAt, timezone });
        navigate({ name: "pagar", id: modulo.id });
      }}
    />
  );
}

function Reprogramar({ route, navigate, now }: PropsPagina<"reprogramar">) {
  const { agenda, catalogo, sesiones } = useDatos();
  const { aInicio, aSesion } = useDestinos(navigate);
  const reserva = sesiones.buscar(route.id);
  const modulo = reserva && catalogo.buscar(reserva.moduleId);
  if (!reserva || !modulo) return <SesionNoEncontrada onVolver={aInicio} />;

  if (!canReschedule(reserva, now)) {
    return (
      <NoEncontrado
        texto="Ya no es posible reprogramar esta sesión: faltan menos de 24 h o ya fue confirmada."
        onVolver={() => aSesion(reserva)}
      />
    );
  }
  return (
    <Reschedule booking={reserva}>
      {(notice) => (
        <Schedule
          title={`Reprogramar sesión ${reserva.sessionNumber}`}
          psychologist={modulo.psychologist}
          minutes={modulo.sessionMinutes}
          ctaLabel="Confirmar nuevo horario"
          notice={notice}
          now={now}
          onBack={() => aSesion(reserva)}
          onConfirm={async (sessionAt, timezone) => {
            await agenda.reprogramar(reserva, sessionAt, timezone);
            aSesion(reserva);
          }}
        />
      )}
    </Reschedule>
  );
}
