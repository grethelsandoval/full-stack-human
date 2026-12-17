import { useDatos } from "../datos/contexto";
import Profile from "../screens/Profile";
import Sessions from "../screens/Sessions";
import { type PropsPagina, useDestinos } from "./navegacion";

export default function PaginaPerfil({
  route,
  navigate,
}: PropsPagina<"perfil" | "sesiones">) {
  const { catalogo, cuenta, perfil, sesiones } = useDatos();
  const { aAgendar, aInicio, aModulos, aSesion } = useDestinos(navigate);

  if (route.name === "sesiones") {
    return (
      <Sessions
        modules={catalogo.modulos}
        bookings={sesiones.reservas}
        onOpenBooking={aSesion}
        onSchedule={aAgendar}
        onCatalog={aModulos}
      />
    );
  }
  return (
    <Profile
      name={perfil.nombre}
      wallet={perfil.wallet}
      onBack={aInicio}
      onRename={(nombre) => void perfil.cambiarNombre(nombre)}
      onCheck={() => navigate({ name: "check" })}
      onLogout={() => void cuenta.salir()}
    />
  );
}
