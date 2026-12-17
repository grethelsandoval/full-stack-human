import { User } from "lucide-react";
import type { PropsPagina } from "../../panel/Marco";
import { useDatos } from "../../panel/usarDatos";
import { Boton, Cargando, ErrorConReintento } from "../../ui";
import "./builder.css";

function inicialDe(nombre: string | null) {
  const letra = nombre?.trim().match(/\p{L}/u)?.[0];
  return (letra ?? "?").toUpperCase();
}

interface BuilderDeSesion {
  id: string;
  nombre: string | null;
}

/**
 * Entrada a la ficha desde el detalle de la sesión. El resto de esa pantalla
 * (hora, estado, pago) lo arma su propia tarea; aquí solo está el builder.
 */
export default function Sesion({ pedir, parametro, ir }: PropsPagina) {
  const datos = useDatos<BuilderDeSesion>(
    pedir,
    parametro ? `/api/profesional/sesiones/${parametro}/builder` : null,
  );

  if (!parametro) {
    return (
      <ErrorConReintento
        mensaje="No encontramos lo que buscas."
        onReintentar={() => ir("calendario")}
      />
    );
  }
  if (datos.estado === "cargando") return <Cargando />;
  if (datos.estado === "error") {
    return (
      <ErrorConReintento
        mensaje={datos.mensaje}
        onReintentar={datos.recargar}
        reintentando={datos.recargando}
      />
    );
  }

  const { id, nombre } = datos.datos;
  return (
    <section className="prof-sesion-builder" aria-label="Tu builder">
      <p className="prof-builder-ceja">Tu builder</p>
      <div className="prof-builder-persona">
        <span className="prof-builder-inicial" aria-hidden="true">
          {inicialDe(nombre)}
        </span>
        <p>
          <strong>{nombre?.trim() || "Sin completar"}</strong>
        </p>
      </div>
      <Boton variante="secundario" onClick={() => ir(`builder/${id}`)}>
        <User aria-hidden="true" size={20} />
        Ver su perfil
      </Boton>
    </section>
  );
}
