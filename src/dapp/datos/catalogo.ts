import { catalog, findModule, type TrainingModule } from "../catalog";

/** Módulos que se pueden ver y elegir. */
export interface DatosCatalogo {
  modulos: TrainingModule[];
  buscar(id: string): TrainingModule | null;
}

export function useCatalogoLocal(): DatosCatalogo {
  return { modulos: catalog, buscar: findModule };
}
