import { Enlace } from "../Enlace";
import type { Navegar } from "../rutas";
import { EnlacePruebas } from "./enlace";
import { Notas } from "./notas";

/** Carpeta de un builder. El código nunca va en el título de la página. */
export function PaginaCarpeta({
  codigo,
  navegar,
}: {
  codigo: string;
  navegar: Navegar;
}) {
  return (
    <section className="pa-seccion">
      <Enlace a="/" navegar={navegar}>
        ← Mis builders
      </Enlace>
      <h1>Carpeta</h1>
      <p className="pa-tenue">Disponible pronto.</p>
      <EnlacePruebas codigo={codigo} />
      <Notas codigo={codigo} />
    </section>
  );
}
