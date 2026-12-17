import { Pronto } from "./comun";
import type { PropsPagina } from "./navegacion";

export default function PaginaCalendario({
  navigate,
}: PropsPagina<"calendario">) {
  return (
    <Pronto titulo="Calendario" onVolver={() => navigate({ name: "inicio" })} />
  );
}
