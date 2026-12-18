import type { PGliteInterface, Transaction } from "@electric-sql/pglite";
import postgres from "postgres";

/**
 * Acceso a la base. Los valores van siempre en `valores` ($1, $2…), nunca
 * pegados en el SQL; `undefined` se envía como nulo. Una sola sentencia por
 * consulta. `bigint` y `count(*)` llegan como número y las fechas con
 * hora, como `Date`.
 */
export interface Db {
  consultar<T = Record<string, unknown>>(
    sql: string,
    valores?: readonly unknown[],
  ): Promise<T[]>;
  /**
   * Guarda todo o nada: si `fn` falla, se deshace y el error sigue su camino.
   * Dentro de `fn` usa solo `tx`; la base de fuera esperaría a que termine.
   * Una transacción dentro de otra se deshace por separado.
   */
  transaccion<T>(fn: (tx: Db) => Promise<T>): Promise<T>;
}

// Sin esto, un campo opcional ausente funcionaría en PGlite y fallaría en la base real.
const sinIndefinidos = (valores: readonly unknown[]) =>
  valores.map((valor) => (valor === undefined ? null : valor));

const BIGINT = 20;
const JSON_OID = 114;
const JSONB_OID = 3802;

function aNumero(texto: string): number {
  const numero = Number(texto);
  if (!Number.isSafeInteger(numero)) {
    throw new RangeError("Un entero de la base no cabe en un número.");
  }
  return numero;
}

// Un texto se toma como JSON ya escrito, igual que hace PGlite.
const aJson = (valor: unknown) =>
  typeof valor === "string" ? valor : JSON.stringify(valor);

/** Base real. No abre la conexión hasta la primera consulta. */
export function dbPostgres(
  url: string,
  conexiones = 5,
): Db & { cerrar(): Promise<void> } {
  const sql = postgres(url, {
    // El repartidor de conexiones de Supabase no admite consultas preparadas.
    prepare: false,
    max: conexiones,
    // Tampoco admite varias consultas seguidas por una conexión: se queda sin
    // responder. Las que no caben esperan su turno.
    max_pipeline: 1,
    idle_timeout: 20,
    connect_timeout: 10,
    onnotice: () => {},
    types: {
      bigint: {
        to: BIGINT,
        from: [BIGINT],
        serialize: String,
        parse: aNumero,
      },
      json: {
        to: JSON_OID,
        from: [JSON_OID, JSONB_OID],
        serialize: aJson,
        parse: (texto: string) => JSON.parse(texto),
      },
      jsonb: {
        to: JSONB_OID,
        from: [],
        serialize: aJson,
        parse: (texto: string) => JSON.parse(texto),
      },
    },
  });

  const consultarCon =
    (cliente: postgres.ISql): Db["consultar"] =>
    async <T>(texto: string, valores: readonly unknown[] = []) => [
      ...(await cliente.unsafe<(T & postgres.Row)[]>(
        texto,
        sinIndefinidos(valores) as postgres.ParameterOrJSON<never>[],
      )),
    ];

  const enTransaccion = (tx: postgres.TransactionSql): Db => ({
    consultar: consultarCon(tx),
    transaccion: async <T>(fn: (tx: Db) => Promise<T>) =>
      (await tx.savepoint((interno) => fn(enTransaccion(interno)))) as T,
  });

  return {
    consultar: consultarCon(sql),
    transaccion: async <T>(fn: (tx: Db) => Promise<T>) =>
      (await sql.begin((tx) => fn(enTransaccion(tx)))) as T,
    cerrar: () => sql.end({ timeout: 5 }),
  };
}

/** Postgres en memoria, para las pruebas. */
export function dbPglite(base: PGliteInterface): Db {
  const opciones = { parsers: { [BIGINT]: aNumero } };

  const consultarCon =
    (cliente: PGliteInterface | Transaction): Db["consultar"] =>
    async <T>(texto: string, valores: readonly unknown[] = []) =>
      (await cliente.query<T>(texto, sinIndefinidos(valores), opciones)).rows;

  const enTransaccion = (tx: Transaction, nivel = 1): Db => ({
    consultar: consultarCon(tx),
    transaccion: async (fn) => {
      const punto = `anidada_${nivel}`;
      await tx.exec(`savepoint ${punto}`);
      try {
        const resultado = await fn(enTransaccion(tx, nivel + 1));
        await tx.exec(`release savepoint ${punto}`);
        return resultado;
      } catch (error) {
        await tx.exec(`rollback to savepoint ${punto}`);
        throw error;
      }
    },
  });

  return {
    consultar: consultarCon(base),
    transaccion: (fn) => base.transaction((tx) => fn(enTransaccion(tx))),
  };
}
