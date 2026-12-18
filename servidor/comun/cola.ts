import type { TipoAviso } from "../../src/dominio/avisos.ts";
import type { Db } from "./db.ts";

export interface AvisoNuevo {
  personaId: string;
  tipo: TipoAviso;
  /** Lo que necesita el texto del aviso. Sin resultados ni notas. */
  datos?: Record<string, unknown>;
  /**
   * Identifica el aviso: si ya existe uno con la misma clave, no se crea otro.
   * Por ejemplo, `sesion_proxima:<sesión>:24h`.
   */
  clave: string;
  /** Cuándo debe llegar. */
  programadoPara: Date;
  /** Hora del `contexto.reloj`. */
  ahora: Date;
}

/**
 * Deja un aviso en la cola, dentro de la transacción que lo causa. Devuelve
 * `false` si ya estaba: repetir la operación no lo duplica.
 */
export async function encolarAviso(
  tx: Db,
  { personaId, tipo, datos = {}, clave, programadoPara, ahora }: AvisoNuevo,
): Promise<boolean> {
  const filas = await tx.consultar(
    `insert into avisos (persona_id, tipo, datos, clave, creado_en, programado_para)
     values ($1, $2, $3::jsonb, $4, $5, $6)
     on conflict (clave) do nothing
     returning id`,
    [personaId, tipo, JSON.stringify(datos), clave, ahora, programadoPara],
  );
  return filas.length === 1;
}

export interface MensajeNuevo {
  destino: "pacientes";
  /** Qué ocurrió, como `alta` o `baja`. */
  tipo: string;
  /** Solo lo que puede viajar entre los dos sitios (ver el plan, sección 2). */
  datos: unknown;
  /** Si se da, repetir la operación no duplica el mensaje. */
  clave?: string;
  /** Hora del `contexto.reloj`. */
  ahora: Date;
}

/**
 * Deja un mensaje para el otro sitio, dentro de la transacción que lo causa:
 * se entrega después, con reintentos. Devuelve `false` si la clave ya estaba.
 */
export async function encolarMensaje(
  tx: Db,
  { destino, tipo, datos, clave, ahora }: MensajeNuevo,
): Promise<boolean> {
  const filas = await tx.consultar(
    `insert into mensajes_salida (destino, tipo, datos, clave, creado_en)
     values ($1, $2, $3::jsonb, $4, $5)
     on conflict (clave) do nothing
     returning id`,
    [destino, tipo, JSON.stringify(datos), clave, ahora],
  );
  return filas.length === 1;
}
