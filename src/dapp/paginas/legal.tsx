import { Pronto } from "./comun";
import type { PropsPagina } from "./navegacion";

const TITULOS = { privacidad: "Privacidad", terminos: "Términos" };

export default function PaginaLegal({
  route,
  navigate,
}: PropsPagina<"privacidad" | "terminos">) {
  return (
    <Pronto
      titulo={TITULOS[route.name]}
      onVolver={() => navigate({ name: "inicio" })}
    />
  );
}
