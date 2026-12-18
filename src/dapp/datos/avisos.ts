import type { Aviso, PreferenciasCorreo } from "../../dominio/avisos";
import { type BaseLocal, useLectura } from "./base";

/** Un aviso que ya recibió. */
export interface AvisoRecibido {
  id: string;
  aviso: Aviso;
  /** ISO, en UTC. */
  creadoEn: string;
  leido: boolean;
}

/** Los avisos del builder y lo que eligió recibir por correo. */
export interface DatosAvisos {
  /** Del más nuevo al más antiguo. */
  lista: AvisoRecibido[];
  sinLeer: number;
  /** Correo de la cuenta, al que llegan los avisos. Vacío si no se conoce. */
  correo: string;
  preferencias: PreferenciasCorreo;
  marcarLeido(id: string): Promise<void>;
  marcarTodos(): Promise<void>;
  guardarPreferencias(preferencias: PreferenciasCorreo): Promise<void>;
}

const CLAVE_AVISOS = "fsh-avisos";
const CLAVE_PREFERENCIAS = "fsh-avisos-correo";

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;

/** Las fechas del aviso vuelven a ser `Date`. */
function revivir(_clave: string, valor: unknown) {
  return typeof valor === "string" && ISO.test(valor) ? new Date(valor) : valor;
}

function leerJson<T>(clave: string, vacio: T): T {
  try {
    const crudo = window.localStorage.getItem(clave);
    return crudo ? (JSON.parse(crudo, revivir) as T) : vacio;
  } catch {
    return vacio;
  }
}

type Guardado = Omit<AvisoRecibido, "creadoEn"> & { creadoEn: Date | string };

export function cargarAvisos(direccion: string): AvisoRecibido[] {
  if (!direccion) return [];
  return leerJson<Guardado[]>(`${CLAVE_AVISOS}:${direccion}`, [])
    .map((guardado) => ({
      ...guardado,
      creadoEn: new Date(guardado.creadoEn).toISOString(),
    }))
    .sort((a, b) => b.creadoEn.localeCompare(a.creadoEn));
}

/** Guarda los avisos de una cuenta. En modo de prueba solo lo usan las pruebas. */
export function guardarAvisos(direccion: string, avisos: AvisoRecibido[]) {
  window.localStorage.setItem(
    `${CLAVE_AVISOS}:${direccion}`,
    JSON.stringify(avisos),
  );
}

export function cargarPreferencias(direccion: string): PreferenciasCorreo {
  if (!direccion) return {};
  return leerJson(`${CLAVE_PREFERENCIAS}:${direccion}`, {});
}

/**
 * En modo de prueba nadie envía avisos: la lista empieza vacía. Lo que marca y
 * elige se guarda en el navegador.
 */
export function useAvisosLocal(base: BaseLocal): DatosAvisos {
  const { direccion, alCambiar } = base;
  const lista = useLectura(base, cargarAvisos);
  const preferencias = useLectura(base, cargarPreferencias);
  const marcar = (cuales: (aviso: AvisoRecibido) => boolean) => {
    guardarAvisos(
      direccion,
      cargarAvisos(direccion).map((aviso) =>
        cuales(aviso) ? { ...aviso, leido: true } : aviso,
      ),
    );
    alCambiar();
  };
  return {
    lista,
    sinLeer: lista.filter((aviso) => !aviso.leido).length,
    correo: base.wallet.email ?? "",
    preferencias,
    async marcarLeido(id) {
      marcar((aviso) => aviso.id === id);
    },
    async marcarTodos() {
      marcar(() => true);
    },
    async guardarPreferencias(nuevas) {
      window.localStorage.setItem(
        `${CLAVE_PREFERENCIAS}:${direccion}`,
        JSON.stringify(nuevas),
      );
      alCambiar();
    },
  };
}
