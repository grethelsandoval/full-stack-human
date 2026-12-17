import { Pronto } from "./comun";
import type { PropsPagina } from "./navegacion";

const TITULOS = { datos: "Mis datos", pruebas: "Mis pruebas" };

export default function PaginaDatos({
  route,
  navigate,
}: PropsPagina<"datos" | "pruebas">) {
  return (
    <Pronto
      titulo={TITULOS[route.name]}
      onVolver={() => navigate({ name: "perfil" })}
    />
  );
}
