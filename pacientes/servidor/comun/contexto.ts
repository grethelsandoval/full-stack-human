import type { Db } from "../../../servidor/comun/db.ts";
import type { Reloj } from "../../../servidor/comun/tipos.ts";

/**
 * Quién pide en el sitio de pacientes. Solo entran profesionales: `rol` es
 * fijo y sirve al enrutador común para exigir sesión.
 */
export interface Identidad {
  rol: "profesional";
  /** El id de la profesional en la app, el mismo en las dos bases. */
  profesionalId: string;
  correo: string;
  /** Pasó el segundo paso (nivel `aal2`). Sin él no se entrega ningún dato. */
  segundoFactor: boolean;
}

/** Todo lo que un caso de uso del sitio de pacientes necesita del exterior. */
export interface Contexto {
  db: Db;
  reloj: Reloj;
  /** `null` en rutas públicas, de sistema y sin sesión. */
  identidad: Identidad | null;
}
