import type { Db } from "../../../servidor/comun/db.ts";

/** Qué hizo la profesional en una carpeta. Nunca lleva el contenido. */
export type AccionAcceso =
  | "abrir_carpeta"
  | "escribir_nota"
  | "corregir_nota"
  | "crear_enlace";

export interface Acceso {
  profesionalId: string;
  /** Código del builder dueño de la carpeta. */
  codigo: string;
  accion: AccionAcceso;
  en: Date;
}

/**
 * Deja el acceso en la cola de salida hacia la app. Se llama con la misma
 * transacción que lee o escribe la carpeta: si no se puede registrar, la
 * operación entera se deshace.
 */
export async function registrarAcceso(tx: Db, acceso: Acceso): Promise<void> {
  await tx.consultar(
    "insert into mensajes_salida (tipo, datos) values ('acceso', $1)",
    [
      {
        profesional_id: acceso.profesionalId,
        codigo: acceso.codigo,
        accion: acceso.accion,
        en: acceso.en.toISOString(),
      },
    ],
  );
}
