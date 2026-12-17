import { Pronto } from "./comun";
import type { PropsPagina } from "./navegacion";

export default function PaginaPagos({ navigate }: PropsPagina<"pagos">) {
  return (
    <Pronto titulo="Mis pagos" onVolver={() => navigate({ name: "perfil" })} />
  );
}
