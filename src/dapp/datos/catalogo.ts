import type { Monto } from "../../dominio/pagos";
import type { EstadoVersion } from "../../dominio/modulos";
import type { Booking } from "../bookings";
import { catalog, type TrainingModule } from "../catalog";
import { type BaseLocal, useLectura } from "./base";

/** Módulos que se pueden ver y elegir, y el precio por sesión. */
export interface DatosCatalogo {
  /** Disponibles, más los «próximamente» que este builder ya empezó. */
  modulos: TrainingModule[];
  /** «Próximamente»: se ven, pero no se agendan. */
  proximos: TrainingModule[];
  /** Precio por sesión en cada moneda activa. Vacío: «En evaluación». */
  precios: Monto[];
  /** Ids de los «próximamente» que pidió que le avisen. */
  pedidos: string[];
  /**
   * Cualquier módulo, también uno «próximamente», para abrir lo ya reservado.
   * Siempre en su última versión publicada.
   */
  buscar(id: string): TrainingModule | null;
  /** «Avísame cuando abra». */
  avisame(id: string): Promise<void>;
}

/** Una versión de un módulo, con su número y su estado de revisión. */
export type VersionDeModulo = TrainingModule & {
  numero: number;
  estado: EstadoVersion;
};

/** Los módulos de la app de prueba: una sola versión, ya publicada. */
function versionesLocales(): VersionDeModulo[] {
  return catalog.map((modulo) => ({
    ...modulo,
    numero: 1,
    estado: "publicada",
  }));
}

/**
 * Sin conector de precios, la app de prueba no muestra ninguno. Nunca un
 * precio en dólares (CP-G-09).
 */
const PRECIOS_LOCALES: Monto[] = [];

function sinVersion(version: VersionDeModulo): TrainingModule {
  const modulo: Partial<VersionDeModulo> = { ...version };
  delete modulo.numero;
  delete modulo.estado;
  return modulo as TrainingModule;
}

/** Arma el catálogo que ve un builder a partir de todas las versiones. */
export function armarCatalogo({
  versiones,
  reservas,
  precios,
  pedidos,
  avisame,
}: {
  versiones: readonly VersionDeModulo[];
  reservas: readonly Booking[];
  precios: readonly Monto[];
  pedidos: readonly string[];
  avisame: (id: string) => Promise<void>;
}): DatosCatalogo {
  const ids = [...new Set(versiones.map((version) => version.id))];
  // La misma regla que `versionDelCatalogo`: la publicada de número mayor.
  const publicados = ids.flatMap((id) => {
    const ultima = versiones
      .filter((v) => v.id === id && v.estado === "publicada")
      .reduce<VersionDeModulo | null>(
        (mayor, v) => (mayor && mayor.numero > v.numero ? mayor : v),
        null,
      );
    return ultima ? [sinVersion(ultima)] : [];
  });
  const empezado = (modulo: TrainingModule) =>
    reservas.some((reserva) => reserva.moduleId === modulo.id);

  return {
    modulos: publicados.filter((m) => !m.upcoming || empezado(m)),
    proximos: publicados.filter((m) => m.upcoming && !empezado(m)),
    precios: [...precios],
    pedidos: [...pedidos],
    buscar: (id) => publicados.find((modulo) => modulo.id === id) ?? null,
    avisame,
  };
}

const CLAVE_PEDIDOS = "fsh-avisame";

export function cargarPedidos(direccion: string): string[] {
  if (!direccion) return [];
  try {
    const crudo = window.localStorage.getItem(`${CLAVE_PEDIDOS}:${direccion}`);
    const leido: unknown = crudo ? JSON.parse(crudo) : [];
    return Array.isArray(leido)
      ? leido.filter((id): id is string => typeof id === "string")
      : [];
  } catch {
    return [];
  }
}

export function useCatalogoLocal(base: BaseLocal): DatosCatalogo {
  const { direccion, alCambiar } = base;
  const pedidos = useLectura(base, cargarPedidos);
  return armarCatalogo({
    versiones: versionesLocales(),
    reservas: base.reservas,
    precios: PRECIOS_LOCALES,
    pedidos,
    async avisame(id) {
      if (!direccion) return;
      const actuales = cargarPedidos(direccion);
      if (actuales.includes(id)) return;
      window.localStorage.setItem(
        `${CLAVE_PEDIDOS}:${direccion}`,
        JSON.stringify([...actuales, id]),
      );
      alCambiar();
    },
  });
}
