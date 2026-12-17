export interface Aviso {
  id: string;
  texto: string;
  creadoEn: string;
  leido: boolean;
}

export interface DatosAvisos {
  lista: Aviso[];
}

/** En modo de prueba nadie envía avisos: la lista está vacía. */
export function useAvisosLocal(): DatosAvisos {
  return { lista: [] };
}
