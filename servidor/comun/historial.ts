import type { Db } from "./db.ts";
import type { Rol } from "./tipos.ts";

export interface CambioNuevo {
  /** Id de quien hizo el cambio, o `null` si fue un trabajo del sistema. */
  quien: string | null;
  rol: Rol | "sistema";
  /** Qué hizo, como `precio.cambiar`. */
  accion: string;
  /** Sobre qué, como `precios/BOB`. */
  objeto: string;
  antes?: unknown;
  despues?: unknown;
  /** Hora del `contexto.reloj`. */
  en: Date;
}

/**
 * Deja constancia de un cambio en el historial, dentro de la transacción del
 * cambio: si este se deshace, el registro también. El historial no se edita
 * ni se borra. No guardes datos personales en `antes` ni en `despues`.
 */
export async function registrarCambio(
  tx: Db,
  { quien, rol, accion, objeto, antes = null, despues = null, en }: CambioNuevo,
): Promise<string> {
  const [fila] = await tx.consultar<{ id: string }>(
    `insert into cambios (quien, rol, accion, objeto, antes, despues, en)
     values ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7)
     returning id`,
    [
      quien,
      rol,
      accion,
      objeto,
      JSON.stringify(antes),
      JSON.stringify(despues),
      en,
    ],
  );
  return fila.id;
}
