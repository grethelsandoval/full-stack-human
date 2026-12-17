import { imagenes } from "../data";
import { Figura } from "./Secciones";

/** Invitación a empresas. El formulario se agrega como segunda columna. */
export default function Empresas() {
  return (
    <section className="card emp" id="empresas">
      <div>
        <Figura imagen={imagenes.equipo} />
        <h2 className="h2 m">
          ¿Tu empresa o comunidad quiere entrenar a su equipo?
        </h2>
        <p>Cuéntanos qué necesitan y conversemos.</p>
      </div>
    </section>
  );
}
