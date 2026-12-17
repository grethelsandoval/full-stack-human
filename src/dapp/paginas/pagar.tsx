import { moduleProgress } from "../bookings";
import type { TrainingModule } from "../catalog";
import { SESSIONS_PER_MODULE } from "../config";
import type { Horario } from "../datos/agenda";
import { useDatos } from "../datos/contexto";
import Payment, { TopUp } from "../screens/Payment";
import PaginaAgendar from "./agendar";
import type { PropsPagina } from "./navegacion";

export default function PaginaPagar({
  route,
  navigate,
  now,
}: PropsPagina<"pagar" | "recarga">) {
  const { agenda, catalogo, pagos, sesiones } = useDatos();
  const { id } = route;
  const modulo = catalogo.buscar(id);

  if (route.name === "recarga") {
    return (
      <TopUp
        wallet={pagos.wallet}
        sessions={modulo?.sessions ?? SESSIONS_PER_MODULE}
        onBack={() => navigate({ name: "pagar", id })}
      />
    );
  }

  const avance = moduleProgress(sesiones.reservas, id);
  const { horario } = agenda;
  // Sin horario elegido, o si el módulo no admite otra sesión, decide «agendar».
  if (
    !modulo ||
    horario?.moduleId !== id ||
    avance.active ||
    avance.completed ||
    avance.disputed ||
    avance.abandoned
  ) {
    return (
      <PaginaAgendar
        route={{ name: "agendar", id }}
        navigate={navigate}
        now={now}
      />
    );
  }

  async function pagar(elegido: TrainingModule, cuando: Horario) {
    const reserva = await pagos.pagar(elegido, cuando);
    if (!reserva) return;
    await agenda.soltar();
    navigate({ name: "sesion", id: reserva.id });
  }

  return (
    <Payment
      module={modulo}
      sessionNumber={avance.nextSessionNumber}
      sessionAt={horario.sessionAt}
      timezone={horario.timezone}
      wallet={pagos.wallet}
      pay={pagos.estado}
      escrowConfigured={pagos.configurado}
      onBack={() => navigate({ name: "agendar", id })}
      onPay={() => void pagar(modulo, horario)}
      onTopUp={() => navigate({ name: "recarga", id })}
    />
  );
}
