import { useDatos } from "../datos/contexto";
import { MyData, MyTests } from "../screens/Profile";
import { browserTimezone } from "../scheduling";
import type { PropsPagina } from "./navegacion";

export default function PaginaDatos({
  route,
  navigate,
}: PropsPagina<"datos" | "pruebas">) {
  const { check, perfil, sesiones } = useDatos();
  const aPerfil = () => navigate({ name: "perfil" });

  if (route.name === "pruebas") {
    return (
      <MyTests
        tests={perfil.pruebas}
        timeZone={browserTimezone()}
        onBack={aPerfil}
      />
    );
  }
  return (
    <MyData
      name={perfil.nombre}
      email={perfil.correo}
      balance={perfil.saldo}
      about={perfil.sobreTi}
      check={check.resultado}
      bookings={sesiones.reservas}
      timeZone={browserTimezone()}
      onBack={aPerfil}
      onRename={perfil.cambiarNombre}
      onSaveAbout={perfil.guardarSobreTi}
      onCheck={() => navigate({ name: "check" })}
      onDownload={perfil.descargar}
      onDelete={perfil.borrarCuenta}
      onPrivacy={() => navigate({ name: "privacidad" })}
      onTerms={() => navigate({ name: "terminos" })}
    />
  );
}
