import { moduleProgress } from "../bookings";
import type { TrainingModule } from "../catalog";
import { useDatos } from "../datos/contexto";
import { lowestLayers } from "../humanStackCheck";
import Catalog from "../screens/Catalog";
import ModuleDetail from "../screens/ModuleDetail";
import { ModuloNoEncontrado } from "./comun";
import { type Navegar, type PropsPagina, useDestinos } from "./navegacion";

export default function PaginaModulos({
  route,
  navigate,
}: PropsPagina<"modulos" | "modulo">) {
  const { catalogo, check, sesiones } = useDatos();
  const { aInicio, aModulo } = useDestinos(navigate);

  if (route.name === "modulo") {
    const modulo = catalogo.buscar(route.id);
    return modulo ? (
      <FichaModulo modulo={modulo} navigate={navigate} />
    ) : (
      <ModuloNoEncontrado onVolver={aInicio} />
    );
  }
  return (
    <Catalog
      modules={catalogo.modulos}
      upcoming={catalogo.proximos}
      requested={catalogo.pedidos}
      recommendedLayers={
        check.resultado ? lowestLayers(check.resultado.scores) : []
      }
      bookings={sesiones.reservas}
      onSelect={aModulo}
      onNotify={(modulo) => void catalogo.avisame(modulo.id)}
    />
  );
}

/** También aparece al agendar o pagar un módulo que no admite otra sesión. */
export function FichaModulo({
  modulo,
  navigate,
}: {
  modulo: TrainingModule;
  navigate: Navegar;
}) {
  const { catalogo, sesiones } = useDatos();
  const { aAgendar, aModulos } = useDestinos(navigate);
  return (
    <ModuleDetail
      module={modulo}
      progress={moduleProgress(sesiones.reservas, modulo.id, modulo)}
      prices={catalogo.precios}
      requested={catalogo.pedidos.includes(modulo.id)}
      onNotify={() => void catalogo.avisame(modulo.id)}
      onBack={aModulos}
      onSchedule={() => aAgendar(modulo)}
      onOpenSession={(id) => navigate({ name: "sesion", id })}
      onClaim={() => navigate({ name: "credencial", id: modulo.id })}
    />
  );
}
