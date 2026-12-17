import { useDatos } from "../datos/contexto";
import { firstName } from "../profile";
import Home from "../screens/Home";
import { type PropsPagina, useDestinos } from "./navegacion";

export default function PaginaPanel({ navigate, now }: PropsPagina<"inicio">) {
  const { catalogo, check, perfil, sesiones } = useDatos();
  const { aModulo, aModulos, aSesion } = useDestinos(navigate);
  const { resultado } = check;
  return (
    <Home
      name={firstName(perfil.nombre)}
      modules={catalogo.modulos}
      bookings={sesiones.reservas}
      check={resultado}
      now={now}
      onOpenBooking={aSesion}
      onOpenModule={aModulo}
      onCheck={() =>
        navigate({ name: resultado ? "check-resultado" : "check" })
      }
      onCatalog={aModulos}
      onProfile={() => navigate({ name: "perfil" })}
    />
  );
}
