import type { Booking } from "../bookings";
import type { TrainingModule } from "../catalog";
import { useDatos } from "../datos/contexto";
import type { Route } from "../routes";

export type Navegar = (ruta: Route) => void;

/** Lo que recibe cada página. `R` son las rutas que atiende. */
export interface PropsPagina<R extends Route["name"] = Route["name"]> {
  route: Extract<Route, { name: R }>;
  navigate: Navegar;
  now: Date;
}

/** Destinos que usan varias páginas. Borran el error de la firma anterior. */
export function useDestinos(navigate: Navegar) {
  const { pagos, sesiones } = useDatos();
  return {
    aInicio: () => navigate({ name: "inicio" }),
    aModulos: () => navigate({ name: "modulos" }),
    aModulo: (modulo: TrainingModule) =>
      navigate({ name: "modulo", id: modulo.id }),
    aSesion: (reserva: Booking) => {
      sesiones.limpiar();
      pagos.limpiar();
      navigate({ name: "sesion", id: reserva.id });
    },
    aAgendar: (modulo: TrainingModule) => {
      pagos.limpiar();
      navigate({ name: "agendar", id: modulo.id });
    },
  };
}
