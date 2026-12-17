import { useDatos } from "../datos/contexto";
import Profile from "../screens/Profile";
import Sessions from "../screens/Sessions";
import { browserTimezone } from "../scheduling";
import { type PropsPagina, useDestinos } from "./navegacion";

export default function PaginaPerfil({
  route,
  navigate,
  now,
}: PropsPagina<"perfil" | "sesiones">) {
  const { catalogo, certificados, cuenta, perfil, sesiones } = useDatos();
  const { aAgendar, aModulos, aSesion } = useDestinos(navigate);
  const aPerfil = () => navigate({ name: "perfil" });
  const aCalendario = () => navigate({ name: "calendario" });

  if (route.name === "sesiones") {
    return (
      <Sessions
        modules={catalogo.modulos}
        bookings={sesiones.reservas}
        timeZone={browserTimezone()}
        onBack={aPerfil}
        onOpenBooking={aSesion}
        onSchedule={aAgendar}
        onCatalog={aModulos}
        onCalendar={aCalendario}
      />
    );
  }
  return (
    <Profile
      name={perfil.nombre}
      email={perfil.correo}
      bookings={sesiones.reservas}
      certificates={certificados.emitidos.length}
      tests={perfil.pruebas}
      hasBalance={perfil.saldo !== null}
      now={now}
      timeZone={browserTimezone()}
      onOpenBooking={aSesion}
      onCalendar={aCalendario}
      onCatalog={aModulos}
      onSessions={() => navigate({ name: "sesiones" })}
      onCertificates={() => navigate({ name: "credenciales" })}
      onTests={() => navigate({ name: "pruebas" })}
      onData={() => navigate({ name: "datos" })}
      onPayments={() => navigate({ name: "pagos" })}
      onLogout={() => void cuenta.salir()}
    />
  );
}
