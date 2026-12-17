import type { ReactNode } from "react";
import type { Navegar } from "../rutas";

/** «Mis builders». La lista llega con su propia tarea. */
export const PaginaBuilders: (props: {
  navegar: Navegar;
}) => ReactNode = () => {
  return (
    <section className="pa-seccion">
      <h1>Mis builders</h1>
      <p>Solo ves a quienes reservaron contigo.</p>
      <p className="pa-tenue">Disponible pronto.</p>
    </section>
  );
};
