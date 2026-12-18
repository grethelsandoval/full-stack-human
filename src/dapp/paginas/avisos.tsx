import { useDatos } from "../datos/contexto";
import { parseRoute } from "../routes";
import Notices from "../screens/Notices";
import type { PropsPagina } from "./navegacion";

/** Zona horaria de quien mira. */
const zonaLocal = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

export default function PaginaAvisos({ navigate, now }: PropsPagina<"avisos">) {
  const { avisos } = useDatos();
  return (
    <Notices
      avisos={avisos.lista}
      sinLeer={avisos.sinLeer}
      correo={avisos.correo}
      preferencias={avisos.preferencias}
      ahora={now}
      zona={zonaLocal()}
      onAbrir={async (aviso, destino) => {
        if (!aviso.leido) await avisos.marcarLeido(aviso.id);
        navigate(parseRoute(destino));
      }}
      onMarcarTodos={avisos.marcarTodos}
      onPreferencias={avisos.guardarPreferencias}
      onPanel={() => navigate({ name: "inicio" })}
    />
  );
}
