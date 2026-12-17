import { render } from "@testing-library/react";
import { vi } from "vitest";
import type { Entorno } from "../../pruebas/entorno.ts";
import type { PropsPagina, Sesion } from "./Marco";
import { crearPedir } from "./usarDatos";

/**
 * Dibuja una página de un panel contra el servidor en memoria. Pide con la
 * identidad del entorno; para otra persona, pasa `entorno.como(...)`.
 */
export async function dibujarPagina(
  Pagina: React.ComponentType<PropsPagina>,
  {
    entorno,
    parametro,
    sesion,
  }: {
    entorno: Entorno;
    parametro?: string;
    /** Por defecto, la del entorno, o una de builder si no tiene. */
    sesion?: Sesion;
  },
) {
  const { identidad } = entorno.contexto;
  const pedir = crearPedir(entorno.atender, "https://app.ejemplo.com");
  const ir = vi.fn<(camino: string) => void>();
  const vista = render(
    <Pagina
      pedir={pedir}
      sesion={
        sesion ??
        (identidad
          ? { correo: identidad.correo, rol: identidad.rol }
          : { correo: "builder@ejemplo.com", rol: "builder" })
      }
      parametro={parametro}
      ir={ir}
    />,
  );
  return { ...vista, ir, pedir };
}
