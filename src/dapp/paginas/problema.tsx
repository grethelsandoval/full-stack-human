import { useDatos } from "../datos/contexto";
import { Pronto, SesionNoEncontrada } from "./comun";
import { type PropsPagina, useDestinos } from "./navegacion";

export default function PaginaProblema({
  route,
  navigate,
}: PropsPagina<"problema">) {
  const { sesiones } = useDatos();
  const { aInicio, aSesion } = useDestinos(navigate);
  const reserva = sesiones.buscar(route.id);
  if (!reserva) return <SesionNoEncontrada onVolver={aInicio} />;
  return (
    <Pronto titulo="Reportar un problema" onVolver={() => aSesion(reserva)} />
  );
}
