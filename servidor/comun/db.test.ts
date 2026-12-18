import { createServer, type Server } from "node:net";
import type { AddressInfo } from "node:net";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { dbPglite, dbPostgres, type Db } from "./db.ts";

const TABLA = `create table nota (
  id int primary key, texto text, total bigint, datos jsonb,
  cuando timestamptz, marcas text[]
)`;

/** Expone PGlite por la red local, para probar el cliente real sin otra base. */
async function servirPorRed(base: PGlite): Promise<Server> {
  const servidor = createServer((conexion) => {
    let turno = Promise.resolve();
    conexion.on("data", (datos) => {
      turno = turno.then(async () => {
        const respuesta = await base.execProtocolRaw(new Uint8Array(datos));
        if (conexion.writable) conexion.write(respuesta);
      });
    });
    conexion.on("error", () => {});
  });
  await new Promise<void>((listo) => servidor.listen(0, "127.0.0.1", listo));
  return servidor;
}

describe.each(["pglite", "postgres"] as const)("base %s", (version) => {
  let pglite: PGlite;
  let db: Db;
  let cerrar = async () => {};

  beforeAll(async () => {
    pglite = await PGlite.create();
    await pglite.exec(TABLA);
    if (version === "pglite") {
      db = dbPglite(pglite);
      return;
    }
    const servidor = await servirPorRed(pglite);
    const { port } = servidor.address() as AddressInfo;
    const real = dbPostgres(
      `postgres://postgres@127.0.0.1:${port}/postgres`,
      1,
    );
    db = real;
    cerrar = async () => {
      await real.cerrar();
      await new Promise((listo) => servidor.close(listo));
    };
  });
  afterAll(async () => {
    await cerrar();
    await pglite.close();
  });
  beforeEach(async () => {
    await db.consultar("delete from nota");
  });

  const guardar = (tx: Db, id: number, texto = "x") =>
    tx.consultar("insert into nota (id, texto) values ($1, $2)", [id, texto]);
  const ids = async () =>
    (await db.consultar<{ id: number }>("select id from nota order by id")).map(
      (n) => n.id,
    );

  it("una transacción que falla no deja nada guardado", async () => {
    const error = new Error("falla");
    await expect(
      db.transaccion(async (tx) => {
        await guardar(tx, 1);
        await guardar(tx, 2);
        throw error;
      }),
    ).rejects.toBe(error);
    expect(await ids()).toEqual([]);
  });

  it("si falla una consulta también se deshace todo, con el código de Postgres", async () => {
    await expect(
      db.transaccion(async (tx) => {
        await guardar(tx, 1);
        await guardar(tx, 1);
      }),
    ).rejects.toMatchObject({ code: "23505" });
    expect(await ids()).toEqual([]);
  });

  it("una transacción que termina queda guardada y devuelve su resultado", async () => {
    const resultado = await db.transaccion(async (tx) => {
      await guardar(tx, 1);
      return "listo";
    });
    expect(resultado).toBe("listo");
    expect(await ids()).toEqual([1]);
  });

  it("una transacción dentro de otra se deshace por separado", async () => {
    await db.transaccion(async (tx) => {
      await guardar(tx, 1);
      await tx
        .transaccion(async (interna) => {
          await guardar(interna, 2);
          await guardar(interna, 1);
        })
        .catch(() => {});
      await guardar(tx, 3);
    });
    expect(await ids()).toEqual([1, 3]);
  });

  it("los valores van como parámetros: las comillas se guardan tal cual", async () => {
    const texto = `O'Higgins "dijo"'); drop table nota; --`;
    await guardar(db, 1, texto);
    expect(
      await db.consultar("select texto from nota where texto = $1", [texto]),
    ).toEqual([{ texto }]);
  });

  it("los tipos llegan igual en las dos versiones", async () => {
    const cuando = new Date("2026-12-17T12:00:00.123Z");
    await db.consultar("insert into nota values ($1, $2, $3, $4, $5, $6)", [
      1,
      null,
      9_000_000_000,
      { a: [1, "dos"] },
      cuando,
      ["uno", "dos, tres"],
    ]);
    const [fila] = await db.consultar("select * from nota");
    expect(fila).toEqual({
      id: 1,
      texto: null,
      total: 9_000_000_000,
      datos: { a: [1, "dos"] },
      cuando,
      marcas: ["uno", "dos, tres"],
    });
    expect(await db.consultar("select count(*) as n from nota")).toEqual([
      { n: 1 },
    ]);
  });

  it("un valor sin definir se guarda como nulo", async () => {
    expect(await db.consultar("select $1::text as valor", [undefined])).toEqual(
      [{ valor: null }],
    );
  });

  it("un JSON ya escrito no se vuelve a escribir", async () => {
    await db.consultar("insert into nota (id, datos) values (1, $1)", [
      '{"a":1}',
    ]);
    expect(await db.consultar("select datos from nota")).toEqual([
      { datos: { a: 1 } },
    ]);
  });
});

/** Cuenta las consultas de un envío: simples (`Q`) o cerradas con `Sync` (`S`). */
function consultasEn(datos: Buffer): number {
  let total = 0;
  for (let i = 0; i + 5 <= datos.length; i += 1 + datos.readInt32BE(i + 1)) {
    const tipo = String.fromCharCode(datos[i]);
    if (tipo === "Q" || tipo === "S") total += 1;
  }
  return total;
}

// El repartidor de Supabase (modo transacción) se queda sin responder si una
// conexión recibe otra consulta antes de contestar la anterior.
it("una conexión no envía otra consulta hasta recibir la respuesta anterior", async () => {
  const pglite = await PGlite.create();
  let maximo = 0;
  const servidor = createServer((conexion) => {
    let turno = Promise.resolve();
    let sinResponder = 0;
    let saludo = true;
    conexion.on("data", (datos: Buffer) => {
      // El primer envío es el saludo y no lleva tipo de mensaje.
      const consultas = saludo ? 0 : consultasEn(datos);
      saludo = false;
      sinResponder += consultas;
      maximo = Math.max(maximo, sinResponder);
      turno = turno.then(async () => {
        const respuesta = await pglite.execProtocolRaw(new Uint8Array(datos));
        sinResponder -= consultas;
        if (conexion.writable) conexion.write(respuesta);
      });
    });
    conexion.on("error", () => {});
  });
  await new Promise<void>((listo) => servidor.listen(0, "127.0.0.1", listo));
  const { port } = servidor.address() as AddressInfo;
  const db = dbPostgres(`postgres://postgres@127.0.0.1:${port}/postgres`, 1);
  try {
    // Con la conexión ya abierta, como en un sitio en uso.
    await db.consultar("select 1");
    const filas = await Promise.all(
      [1, 2, 3, 4, 5, 6].map((n) =>
        db.consultar<{ n: number }>(`select ${n} as n`),
      ),
    );
    expect(filas.map(([fila]) => fila.n)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(maximo).toBe(1);
  } finally {
    await db.cerrar();
    await new Promise((listo) => servidor.close(listo));
    await pglite.close();
  }
});
