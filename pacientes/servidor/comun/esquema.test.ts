import { beforeAll, describe, expect, it } from "vitest";
import { crearEntorno } from "../../../pruebas/entorno.ts";
import type { Db } from "../../../servidor/comun/db.ts";
import { sembrar, type Semillas } from "../../pruebas/semillas.ts";
import { TABLAS } from "./tablas.ts";

let db: Db;
let semillas: Semillas;

beforeAll(async () => {
  db = (await crearEntorno({ base: "pacientes", rutas: [] })).contexto.db;
  semillas = await sembrar(db);
});

interface Columna {
  tabla: string;
  columna: string;
}

const columnas = () =>
  db.consultar<Columna>(
    `select table_name as tabla, column_name as columna
       from information_schema.columns
      where table_schema = 'public'
      order by table_name, ordinal_position`,
  );

/** Prueba algo con un rol de Supabase y vuelve siempre al de antes. */
async function como<T>(rol: string, fn: (tx: Db) => Promise<T>) {
  return db.transaccion(async (tx) => {
    await tx.consultar(`set local role ${rol}`);
    return fn(tx);
  });
}

describe("base de pacientes", () => {
  it("tiene las tablas acordadas", async () => {
    const tablas = await db.consultar<{ tabla: string }>(
      `select table_name as tabla from information_schema.tables
        where table_schema = 'public' order by 1`,
    );
    expect(tablas.map((t) => t.tabla)).toEqual([...TABLAS].sort());
  });

  // CP-Q-12
  it("CP-Q-12 · Solo información del paciente", async () => {
    const todas = await columnas();
    expect(todas.length).toBeGreaterThan(0);

    // Lo que identifica a una persona, el dinero (`bs$`: montos en bolivianos),
    // la agenda y los certificados.
    const prohibido =
      /nombre|apellido|correo|mail|telefono|edad|direccion|pago|precio|monto|moneda|cobro|bs$|agenda|horario|reserva|inicia_en|minutos|casilla|certificado|inscripcion|modulo/;
    const encontradas = todas.filter(
      ({ tabla, columna }) =>
        prohibido.test(tabla) ||
        // La profesional sí: con su correo entra al sitio.
        (prohibido.test(columna) &&
          !(tabla === "profesionales" && columna === "correo")),
    );
    expect(encontradas).toEqual([]);

    // Del builder se guarda solo su código, nunca su id de cuenta.
    const sobreElBuilder = todas.filter(({ columna }) =>
      /persona|builder|alumno|usuario/.test(columna),
    );
    expect(sobreElBuilder).toEqual([]);

    // Una nota sí sabe quién la escribió y de qué sesión es.
    expect(todas).toEqual(
      expect.arrayContaining([
        { tabla: "notas", columna: "profesional_id" },
        { tabla: "notas", columna: "sesion_id" },
        { tabla: "notas", columna: "codigo" },
      ]),
    );
  });

  describe.each(["anon", "authenticated"])("con el rol %s", (rol) => {
    it.each([...TABLAS])("no lee ni escribe en %s", async (tabla) => {
      // La última: la primera puede ser una identidad, que no se actualiza.
      const { columna } = (await columnas())
        .filter((c) => c.tabla === tabla)
        .at(-1)!;
      for (const sql of [
        `select * from ${tabla}`,
        `insert into ${tabla} default values`,
        `update ${tabla} set ${columna} = ${columna}`,
        `delete from ${tabla}`,
      ]) {
        await expect(
          como(rol, (tx) => tx.consultar(sql)),
          sql,
        ).rejects.toMatchObject({ code: "42501" });
      }
    });

    it("no ejecuta ninguna función de la base", async () => {
      await expect(
        como(rol, (tx) =>
          tx.consultar("select borrar_carpeta($1)", [semillas.codigo]),
        ),
      ).rejects.toMatchObject({ code: "42501" });
    });
  });

  it("tampoco ejecuta funciones que agregue una migración posterior", async () => {
    const entorno = await crearEntorno({ base: "pacientes", rutas: [] });
    const base = entorno.contexto.db;
    await base.consultar(
      "create function contar_notas() returns bigint language sql security definer as 'select count(*) from notas'",
    );
    for (const rol of ["anon", "authenticated"]) {
      await expect(
        base.transaccion(async (tx) => {
          await tx.consultar(`set local role ${rol}`);
          return tx.consultar("select contar_notas()");
        }),
        rol,
      ).rejects.toMatchObject({ code: "42501" });
    }
    await entorno.cerrar();
  });

  it("tiene RLS activado y sin políticas en todas las tablas", async () => {
    const tablas = await db.consultar<{ tabla: string; rls: boolean }>(
      `select relname as tabla, relrowsecurity as rls from pg_class
        where relnamespace = 'public'::regnamespace and relkind = 'r'`,
    );
    expect(tablas.length).toBe(TABLAS.length);
    expect(tablas.filter((t) => !t.rls)).toEqual([]);
    const politicas = await db.consultar(
      "select * from pg_policies where schemaname = 'public'",
    );
    expect(politicas).toEqual([]);
  });

  describe("versiones de una nota", () => {
    it("una versión no se puede editar", async () => {
      await expect(
        db.consultar(
          "update versiones_nota set texto = 'Otro texto' where nota_id = $1",
          [semillas.notaId],
        ),
      ).rejects.toMatchObject({ code: "55000" });
      const [version] = await db.consultar<{ texto: string }>(
        "select texto from versiones_nota where nota_id = $1 and numero = 1",
        [semillas.notaId],
      );
      expect(version.texto).toBe("Primera nota de prueba.");
    });

    it("ni una versión ni una nota se borran sueltas", async () => {
      await expect(
        db.consultar("delete from versiones_nota where nota_id = $1", [
          semillas.notaId,
        ]),
      ).rejects.toMatchObject({ code: "55000" });
      await expect(
        db.consultar("delete from notas where id = $1", [semillas.notaId]),
      ).rejects.toMatchObject({ code: "55000" });
      for (const sql of ["truncate versiones_nota", "truncate notas cascade"]) {
        await expect(db.consultar(sql), sql).rejects.toMatchObject({
          code: "55000",
        });
      }
    });

    it("corregir una nota agrega una versión y conserva la anterior", async () => {
      await db.consultar(
        `insert into versiones_nota (nota_id, numero, texto, creada_en)
         values ($1, 2, 'Nota corregida.', '2026-12-17T13:00:00Z')`,
        [semillas.notaId],
      );
      const versiones = await db.consultar<{ numero: number; texto: string }>(
        "select numero, texto from versiones_nota where nota_id = $1 order by numero",
        [semillas.notaId],
      );
      expect(versiones).toEqual([
        { numero: 1, texto: "Primera nota de prueba." },
        { numero: 2, texto: "Nota corregida." },
      ]);
      await expect(
        db.consultar(
          `insert into versiones_nota (nota_id, numero, texto)
           values ($1, 2, 'Otra con el mismo número.')`,
          [semillas.notaId],
        ),
      ).rejects.toMatchObject({ code: "23505" });
    });
  });

  it("repetir el check reemplaza el anterior", async () => {
    await db.consultar(
      `insert into checks (codigo, version, respuestas, resultado, completado_en)
       values ($1, 'v1', $2, $3, '2026-12-18T10:00:00Z')
       on conflict (codigo) do update set version = excluded.version,
         respuestas = excluded.respuestas, resultado = excluded.resultado,
         completado_en = excluded.completado_en`,
      [semillas.codigo, [5, 5, 5, 5, 5, 5, 5, 5, 5, 5], { capa: "fork" }],
    );
    const checks = await db.consultar<{ respuestas: number[] }>(
      "select respuestas from checks where codigo = $1",
      [semillas.codigo],
    );
    expect(checks).toEqual([{ respuestas: [5, 5, 5, 5, 5, 5, 5, 5, 5, 5] }]);
  });

  it("borrar la carpeta borra todo lo del builder y nada de otro", async () => {
    const entorno = await crearEntorno({ base: "pacientes", rutas: [] });
    const base = entorno.contexto.db;
    const propias = await sembrar(base);
    const otro = "00000000-0000-4000-8000-0000000000b2";
    await base.consultar(
      "insert into checks (codigo, version, respuestas, resultado, completado_en) values ($1, 'v1', '[]', '{}', now())",
      [otro],
    );

    await base.consultar("select borrar_carpeta($1)", [propias.codigo]);

    for (const tabla of [
      "asignaciones",
      "checks",
      "enlaces",
      "pruebas",
      "notas",
    ]) {
      const filas = await base.consultar(
        `select 1 from ${tabla} where codigo = $1`,
        [propias.codigo],
      );
      expect(filas, tabla).toEqual([]);
    }
    expect(await base.consultar("select 1 from versiones_nota")).toEqual([]);
    expect(
      await base.consultar("select 1 from checks where codigo = $1", [otro]),
    ).toHaveLength(1);
    // Después, las notas vuelven a estar protegidas.
    await base.consultar(
      `insert into notas (id, codigo, profesional_id, sesion_id)
       values ('00000000-0000-4000-8000-0000000000c1', $1, $2, $3)`,
      [otro, propias.profesionalId, propias.sesionId],
    );
    await expect(
      base.consultar("delete from notas where codigo = $1", [otro]),
    ).rejects.toMatchObject({ code: "55000" });
    await entorno.cerrar();
  });

  it("una profesional se da de alta solo con su id, como llega de la app", async () => {
    const id = "00000000-0000-4000-8000-0000000000a9";
    await db.consultar(
      "insert into profesionales (id, estado) values ($1, 'activa')",
      [id],
    );
    const [fila] = await db.consultar(
      "select correo, cuenta_id from profesionales where id = $1",
      [id],
    );
    expect(fila).toEqual({ correo: null, cuenta_id: null });
  });

  it("los valores fuera de lo acordado se rechazan", async () => {
    await expect(
      db.consultar(
        "insert into pruebas (codigo, prueba, estado) values ($1, 'mbti', 'pendiente')",
        [semillas.codigo],
      ),
    ).rejects.toMatchObject({ code: "23514" });
    await expect(
      db.consultar(
        "insert into pruebas (codigo, prueba, estado) values ($1, 'bessi', 'a medias')",
        [semillas.codigo],
      ),
    ).rejects.toMatchObject({ code: "23514" });
    await expect(
      db.consultar(
        "update profesionales set estado = 'invitada' where id = $1",
        [semillas.profesionalId],
      ),
    ).rejects.toMatchObject({ code: "23514" });
  });
});
