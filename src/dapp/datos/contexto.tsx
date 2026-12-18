import { createContext, useContext } from "react";
import type { DatosAgenda } from "./agenda";
import type { DatosAvisos } from "./avisos";
import type { DatosCasos } from "./casos";
import type { DatosCatalogo } from "./catalogo";
import type { DatosCertificados } from "./certificados";
import type { DatosCheck } from "./check";
import type { DatosCuenta } from "./cuenta";
import type { DatosPagos } from "./pagos";
import type { DatosPerfil } from "./perfil";
import type { DatosSesiones } from "./sesiones";

/** Una cuenta que tiene su propio panel. */
export interface OtroRol {
  rol: "administracion" | "profesional";
  correo: string;
}

/**
 * De dónde salen los datos de la app. Cada sección tiene su interfaz: las
 * lecturas son inmediatas sobre lo ya cargado y las escrituras devuelven una
 * promesa. Con servidor o sin él, las pantallas usan esto y no se mezclan.
 */
export interface Datos {
  cuenta: DatosCuenta;
  check: DatosCheck;
  catalogo: DatosCatalogo;
  agenda: DatosAgenda;
  pagos: DatosPagos;
  sesiones: DatosSesiones;
  casos: DatosCasos;
  certificados: DatosCertificados;
  perfil: DatosPerfil;
  avisos: DatosAvisos;
  /**
   * Versión de servidor: verdadero mientras llega la primera lectura de esta
   * cuenta. El modo local no lo usa.
   */
  cargando?: boolean;
  /** La lectura del servidor falló. No se vuelve al modo local. */
  error?: string | null;
  /** La cuenta es del equipo, no de builder: la app no le pide más datos. */
  otroRol?: OtroRol | null;
  reintentar?: () => void;
}

export const ContextoDatos = createContext<Datos | null>(null);

export function useDatos(): Datos {
  const datos = useContext(ContextoDatos);
  if (!datos) throw new Error("Falta ContextoDatos alrededor de la pantalla.");
  return datos;
}
