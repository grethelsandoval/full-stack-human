import type { ReactNode } from "react";

/**
 * Página pública del enlace de pruebas: se abre sin cuenta. El enlace no se
 * muestra ni se escribe en registros.
 */
export const PaginaPruebas: (props: { enlace: string }) => ReactNode = () => {
  return (
    <section className="pa-aviso">
      <h1>Pruebas</h1>
      <p className="pa-tenue">Disponible pronto.</p>
    </section>
  );
};
