import { useDatos } from "../datos/contexto";
import { MiModulo } from "../screens/Home";
import { ModuloNoEncontrado } from "./comun";
import { type PropsPagina, useDestinos } from "./navegacion";

export default function PaginaMiModulo({
  route,
  navigate,
}: PropsPagina<"mi-modulo">) {
  const { catalogo, sesiones } = useDatos();
  const { aAgendar, aInicio, aModulos, aSesion } = useDestinos(navigate);
  const modulo = catalogo.buscar(route.id);
  if (!modulo) return <ModuloNoEncontrado onVolver={aInicio} />;
  return (
    <MiModulo
      module={modulo}
      bookings={sesiones.reservas}
      onBack={aInicio}
      onOpenBooking={aSesion}
      onConfirm={(reserva) => {
        sesiones.limpiar();
        navigate({ name: "confirmar", id: reserva.id });
      }}
      onReport={(reserva) => navigate({ name: "problema", id: reserva.id })}
      onSchedule={() => aAgendar(modulo)}
      onCertificate={() => navigate({ name: "credencial", id: modulo.id })}
      onCatalog={aModulos}
    />
  );
}
