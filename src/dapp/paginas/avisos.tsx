import { Pronto } from "./comun";
import type { PropsPagina } from "./navegacion";

export default function PaginaAvisos({ navigate }: PropsPagina<"avisos">) {
  return (
    <Pronto titulo="Avisos" onVolver={() => navigate({ name: "inicio" })} />
  );
}
