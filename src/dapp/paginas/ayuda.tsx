import { Pronto } from "./comun";
import type { PropsPagina } from "./navegacion";

export default function PaginaAyuda({ navigate }: PropsPagina<"ayuda">) {
  return (
    <Pronto titulo="Ayuda" onVolver={() => navigate({ name: "inicio" })} />
  );
}
