import { useDatos } from "../datos/contexto";
import { ModuloNoEncontrado, Pronto } from "./comun";
import { type PropsPagina, useDestinos } from "./navegacion";

export default function PaginaMiModulo({
  route,
  navigate,
}: PropsPagina<"mi-modulo">) {
  const { catalogo } = useDatos();
  const { aInicio } = useDestinos(navigate);
  const modulo = catalogo.buscar(route.id);
  if (!modulo) return <ModuloNoEncontrado onVolver={aInicio} />;
  return <Pronto titulo={modulo.skill} onVolver={aInicio} />;
}
