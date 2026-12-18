import type { Archivos, Correo, Pasarela } from "./conectores.ts";
import type { Db } from "./db.ts";

export type Rol = "builder" | "profesional" | "administracion";

export interface Identidad {
  id: string;
  correo: string;
  rol: Rol;
  /** Solo cuando el rol es «profesional». */
  profesionalId?: string;
}

/** Da la hora actual. Las reglas y las consultas la reciben de aquí, nunca de `Date.now()` ni de `now()` en SQL. */
export type Reloj = () => Date;

/** Todo lo que un caso de uso necesita del exterior. */
export interface Contexto {
  db: Db;
  reloj: Reloj;
  /** `null` en rutas públicas sin sesión, en rutas de sistema y en trabajos. */
  identidad: Identidad | null;
  pasarela: Pasarela;
  correo: Correo;
  archivos: Archivos;
}

/** Tarea programada. Debe poder ejecutarse dos veces sin repetir efectos. */
export interface Trabajo<C = Contexto> {
  nombre: string;
  ejecutar(contexto: C): Promise<void>;
}
