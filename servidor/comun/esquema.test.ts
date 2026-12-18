// Lo que la base de la app impide por sí sola, con las migraciones reales.
import { beforeEach, describe, expect, it } from "vitest";
import {
  crearInscripcion,
  crearModuloPublicado,
  crearPago,
  crearPersona,
  crearProfesional,
  crearSesion,
  sembrar,
} from "../../pruebas/semillas.ts";
import { crearEntorno } from "../../pruebas/entorno.ts";
import { encolarAviso, encolarMensaje } from "./cola.ts";
import type { Db } from "./db.ts";
import { registrarCambio } from "./historial.ts";

let db: Db;
beforeEach(async () => {
  const entorno = await crearEntorno({ base: "app" });
  db = entorno.contexto.db;
  return () => entorno.cerrar();
});

/** Código de error de Postgres con que falla la promesa. */
async function codigoDeError(promesa: Promise<unknown>) {
  try {
    await promesa;
  } catch (error) {
    return (error as { code?: string }).code;
  }
  throw new Error("Se esperaba que la base lo rechazara.");
}

const EXCLUSION = "23P01";
const UNICO = "23505";
const CHECK = "23514";
const SIN_PERMISO = "42501";
const DISPARADOR = "P0001";
const LLAVE_FORANEA = "23503";

const LUNES_10 = new Date("2026-12-21T14:00:00Z");
const minutosDespues = (fecha: Date, minutos: number) =>
  new Date(fecha.getTime() + minutos * 60_000);

describe("CP-F-01 · dos builders y el mismo horario", () => {
  it("si los dos reservan a la vez, solo uno lo consigue", async () => {
    const { profesional, version, inscripcion } = await sembrar(db);
    const otroBuilder = await crearPersona(db);
    const otra = await crearInscripcion(db, otroBuilder.id, version.id);

    const reservar = (inscrita: typeof inscripcion) =>
      db.transaccion((tx) =>
        crearSesion(tx, inscrita, profesional.id, {
          inicia_en: LUNES_10,
          estado: "retenida",
          retenida_hasta: new Date("2026-12-17T12:15:00Z"),
        }),
      );
    const resultados = await Promise.allSettled([
      reservar(inscripcion),
      reservar(otra),
    ]);

    expect(resultados.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const [rechazo] = resultados.filter((r) => r.status === "rejected");
    expect((rechazo as PromiseRejectedResult).reason.code).toBe(EXCLUSION);
    const [{ cuantas }] = await db.consultar<{ cuantas: number }>(
      "select count(*) as cuantas from sesiones",
    );
    expect(cuantas).toBe(1);
  });

  it("tampoco si la sesión del otro dura distinto y solo se cruza en parte", async () => {
    const { profesional, version, inscripcion } = await sembrar(db);
    const otra = await crearInscripcion(
      db,
      (await crearPersona(db)).id,
      version.id,
    );
    await crearSesion(db, inscripcion, profesional.id, { inicia_en: LUNES_10 });

    expect(
      await codigoDeError(
        crearSesion(db, otra, profesional.id, {
          inicia_en: minutosDespues(LUNES_10, 49),
          minutos: 30,
        }),
      ),
    ).toBe(EXCLUSION);
    // Justo al terminar la anterior, sí.
    await crearSesion(db, otra, profesional.id, {
      inicia_en: minutosDespues(LUNES_10, 50),
    });
  });

  it("una sesión cancelada o perdida ya no ocupa la hora", async () => {
    const { profesional, version, inscripcion } = await sembrar(db);
    const otra = await crearInscripcion(
      db,
      (await crearPersona(db)).id,
      version.id,
    );
    await crearSesion(db, inscripcion, profesional.id, {
      inicia_en: LUNES_10,
      estado: "cancelada",
    });
    await crearSesion(db, otra, profesional.id, { inicia_en: LUNES_10 });
  });

  it("una sesión retenida necesita su vencimiento", async () => {
    const { profesional, inscripcion } = await sembrar(db);
    expect(
      await codigoDeError(
        crearSesion(db, inscripcion, profesional.id, { estado: "retenida" }),
      ),
    ).toBe(CHECK);
  });
});

describe("CP-F-09 · dos módulos a la misma hora", () => {
  async function builderConDosModulos() {
    const { profesional, builder, inscripcion } = await sembrar(db);
    const otraProfesional = await crearProfesional(db);
    const otroModulo = await crearModuloPublicado(db, otraProfesional.id);
    const segunda = await crearInscripcion(db, builder.id, otroModulo.id);
    await crearSesion(db, inscripcion, profesional.id, { inicia_en: LUNES_10 });
    return { otraProfesional, segunda };
  }

  it("no deja agendar otro módulo que se cruce, aunque dure distinto", async () => {
    const { otraProfesional, segunda } = await builderConDosModulos();
    expect(
      await codigoDeError(
        crearSesion(db, segunda, otraProfesional.id, {
          inicia_en: minutosDespues(LUNES_10, 30),
          minutos: 90,
        }),
      ),
    ).toBe(EXCLUSION);
  });

  it("el mismo día a otra hora, sí", async () => {
    const { otraProfesional, segunda } = await builderConDosModulos();
    await crearSesion(db, segunda, otraProfesional.id, {
      inicia_en: minutosDespues(LUNES_10, 180),
    });
  });

  it("no deja reprogramar a una hora que se cruza", async () => {
    const { otraProfesional, segunda } = await builderConDosModulos();
    const sesion = await crearSesion(db, segunda, otraProfesional.id, {
      inicia_en: minutosDespues(LUNES_10, 180),
    });
    expect(
      await codigoDeError(
        db.consultar("update sesiones set inicia_en = $1 where id = $2", [
          minutosDespues(LUNES_10, 10),
          sesion.id,
        ]),
      ),
    ).toBe(EXCLUSION);
  });
});

describe("CP-M-36 · sin resultados de pruebas", () => {
  it("ninguna tabla tiene columnas de respuestas, puntajes, informes ni notas", async () => {
    const columnas = await db.consultar<{ tabla: string; columna: string }>(
      `select table_name as tabla, column_name as columna
       from information_schema.columns where table_schema = 'public'`,
    );
    expect(columnas.length).toBeGreaterThan(50);
    const prohibidas =
      /respuesta|puntaje|puntuacion|score|resultado|informe|reporte_prueba|nota/i;
    expect(columnas.filter(({ columna }) => prohibidas.test(columna))).toEqual(
      [],
    );
  });
});

describe("la clave pública no lee ni escribe nada", () => {
  async function tablas() {
    const filas = await db.consultar<{ tabla: string; rls: boolean }>(
      `select c.relname as tabla, c.relrowsecurity as rls
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind in ('r', 'p')
       order by 1`,
    );
    expect(filas.length).toBeGreaterThanOrEqual(22);
    return filas;
  }

  /** Ejecuta la consulta con el rol dado y deshace todo después. */
  const como = (rol: string, sql: string) =>
    codigoDeError(
      db.transaccion(async (tx) => {
        await tx.consultar(`set local role ${rol}`);
        await tx.consultar(sql);
      }),
    );

  it("RLS activado en todas las tablas y sin políticas", async () => {
    for (const { tabla, rls } of await tablas()) {
      expect(rls, tabla).toBe(true);
    }
    expect(await db.consultar("select * from pg_policies")).toEqual([]);
  });

  it.each(["anon", "authenticated"])(
    "con %s falla leer y escribir en todas las tablas",
    async (rol) => {
      for (const { tabla } of await tablas()) {
        expect(await como(rol, `select * from "${tabla}"`), tabla).toBe(
          SIN_PERMISO,
        );
        expect(
          await como(rol, `insert into "${tabla}" default values`),
          tabla,
        ).toBe(SIN_PERMISO);
        expect(await como(rol, `delete from "${tabla}"`), tabla).toBe(
          SIN_PERMISO,
        );
      }
    },
  );

  it("una tabla creada después tampoco queda abierta", async () => {
    await db.consultar("create table tabla_nueva (id int)");
    expect(await como("anon", "select * from tabla_nueva")).toBe(SIN_PERMISO);
  });
});

describe("registros que no se tocan", () => {
  it("un cambio registrado no se puede editar ni borrar", async () => {
    const id = await db.transaccion((tx) =>
      registrarCambio(tx, {
        quien: "admin-1",
        rol: "administracion",
        accion: "precio.cambiar",
        objeto: "precios/BOB",
        antes: { monto: 10000 },
        despues: { monto: 12000 },
        en: new Date("2026-12-17T12:00:00Z"),
      }),
    );
    const [fila] = await db.consultar("select * from cambios where id = $1", [
      id,
    ]);
    expect(fila).toMatchObject({
      accion: "precio.cambiar",
      antes: { monto: 10000 },
      despues: { monto: 12000 },
    });
    expect(
      await codigoDeError(
        db.consultar("update cambios set accion = 'otra' where id = $1", [id]),
      ),
    ).toBe(DISPARADOR);
    expect(
      await codigoDeError(
        db.consultar("delete from cambios where id = $1", [id]),
      ),
    ).toBe(DISPARADOR);
    expect(await codigoDeError(db.consultar("truncate cambios"))).toBe(
      DISPARADOR,
    );
  });

  it("un acceso al sitio de pacientes no se puede editar ni borrar", async () => {
    const profesional = await crearProfesional(db);
    const [{ id }] = await db.consultar<{ id: string }>(
      `insert into accesos_pacientes (profesional_id, codigo_paciente, accion, en)
       values ($1, gen_random_uuid(), 'ver_carpeta', $2) returning id`,
      [profesional.id, new Date("2026-12-17T12:00:00Z")],
    );
    expect(
      await codigoDeError(
        db.consultar(
          "update accesos_pacientes set accion = 'x' where id = $1",
          [id],
        ),
      ),
    ).toBe(DISPARADOR);
    expect(
      await codigoDeError(
        db.consultar("delete from accesos_pacientes where id = $1", [id]),
      ),
    ).toBe(DISPARADOR);
  });

  it("una versión publicada no cambia ni se borra; un borrador, sí", async () => {
    const profesional = await crearProfesional(db);
    const version = await crearModuloPublicado(db, profesional.id);
    expect(
      await codigoDeError(
        db.consultar(
          "update versiones_modulo set nombre = 'Otro' where id = $1",
          [version.id],
        ),
      ),
    ).toBe(DISPARADOR);
    expect(
      await codigoDeError(
        db.consultar("delete from versiones_modulo where id = $1", [
          version.id,
        ]),
      ),
    ).toBe(DISPARADOR);

    const [borrador] = await db.consultar<{ id: string }>(
      `insert into versiones_modulo (modulo_id, numero) values ($1, 2) returning id`,
      [version.modulo_id],
    );
    await db.consultar(
      "update versiones_modulo set nombre = 'Corregido' where id = $1",
      [borrador.id],
    );
  });
});

describe("dinero", () => {
  async function sesionPagada() {
    const { profesional, inscripcion } = await sembrar(db);
    const sesion = await crearSesion(db, inscripcion, profesional.id);
    const pago = await crearPago(db, sesion);
    return { sesion, pago };
  }
  const liberar = (pagoId: string, sesionId: string, moneda = "BOB") =>
    db.consultar(
      `insert into liberaciones
         (pago_id, sesion_id, monto, moneda, pago_profesional_bs, motivo, creada_en)
       values ($1, $2, 15000, $3, 10000, 'confirmada', $4)`,
      [pagoId, sesionId, moneda, new Date("2026-12-21T15:00:00Z")],
    );

  it("dos liberaciones del mismo pago y sesión fallan", async () => {
    const { sesion, pago } = await sesionPagada();
    await liberar(pago.id, sesion.id);
    expect(await codigoDeError(liberar(pago.id, sesion.id))).toBe(UNICO);
  });

  it("dos a la vez: solo una queda", async () => {
    const { sesion, pago } = await sesionPagada();
    const resultados = await Promise.allSettled([
      db.transaccion((tx) =>
        tx.consultar(
          `insert into liberaciones (pago_id, sesion_id, monto, moneda, pago_profesional_bs, motivo, creada_en)
           values ($1, $2, 1, 'BOB', 1, 'a', $3)`,
          [pago.id, sesion.id, new Date()],
        ),
      ),
      liberar(pago.id, sesion.id),
    ]);
    expect(resultados.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });

  it("una liberación no puede ir en otra moneda que su pago", async () => {
    const { sesion, pago } = await sesionPagada();
    expect(await codigoDeError(liberar(pago.id, sesion.id, "ARS"))).toBe(
      LLAVE_FORANEA,
    );
  });

  it("no cobra dos veces la misma sesión, ni con la misma clave", async () => {
    const { sesion, pago } = await sesionPagada();
    expect(await codigoDeError(crearPago(db, sesion))).toBe(UNICO);
    await db.consultar("update pagos set estado = 'devuelto' where id = $1", [
      pago.id,
    ]);
    await crearPago(db, sesion, { clave: "otra-clave" });
    expect(
      await codigoDeError(crearPago(db, sesion, { clave: "otra-clave" })),
    ).toBe(UNICO);
  });

  it("un módulo pagado completo no admite además un pago por sesión", async () => {
    const { profesional, inscripcion } = await sembrar(db);
    const sesion = await crearSesion(db, inscripcion, profesional.id);
    const completo = await crearPago(db, sesion, {
      alcance: "completo",
      sesion_id: null,
      monto: 75000,
    });
    expect(await codigoDeError(crearPago(db, sesion))).toBe(UNICO);
    await db.consultar("update pagos set estado = 'devuelto' where id = $1", [
      completo.id,
    ]);
    await crearPago(db, sesion);
  });

  it("un pago y su liberación son de la misma inscripción que la sesión", async () => {
    const { profesional, version, inscripcion } = await sembrar(db);
    const sesion = await crearSesion(db, inscripcion, profesional.id);
    const otra = await crearInscripcion(
      db,
      (await crearPersona(db)).id,
      version.id,
    );
    const ajena = await crearSesion(db, otra, profesional.id, {
      inicia_en: minutosDespues(LUNES_10, 120),
    });
    expect(
      await codigoDeError(
        crearPago(db, { ...sesion, inscripcion_id: otra.id }),
      ),
    ).toBe(LLAVE_FORANEA);
    const pago = await crearPago(db, sesion);
    expect(await codigoDeError(liberar(pago.id, ajena.id))).toBe(LLAVE_FORANEA);
  });

  it("rechaza montos negativos y monedas fuera de BOB y ARS", async () => {
    const { profesional, inscripcion } = await sembrar(db);
    const sesion = await crearSesion(db, inscripcion, profesional.id);
    expect(await codigoDeError(crearPago(db, sesion, { monto: -1 }))).toBe(
      CHECK,
    );
    expect(
      await codigoDeError(crearPago(db, sesion, { pago_profesional_bs: -1 })),
    ).toBe(CHECK);
    expect(
      await codigoDeError(crearPago(db, sesion, { moneda: "USD" as never })),
    ).toBe(CHECK);
    expect(
      await codigoDeError(
        db.consultar("insert into precios (moneda, monto) values ('USD', 100)"),
      ),
    ).toBe(CHECK);
    expect(
      await codigoDeError(
        db.consultar("insert into precios (moneda, monto) values ('BOB', -5)"),
      ),
    ).toBe(CHECK);
    expect(
      await codigoDeError(
        db.consultar("insert into ajustes (pago_profesional_bs) values (-1)"),
      ),
    ).toBe(CHECK);
  });

  it("una moneda activa necesita precio", async () => {
    expect(
      await codigoDeError(
        db.consultar(
          "insert into precios (moneda, activa) values ('BOB', true)",
        ),
      ),
    ).toBe(CHECK);
    await db.consultar("insert into precios (moneda) values ('ARS')");
    await db.consultar(
      "update precios set monto = 900000, activa = true where moneda = 'ARS'",
    );
  });
});

describe("reglas de cuentas y casos", () => {
  it("un correo tiene un solo rol", async () => {
    await db.consultar(
      "insert into administradores (correo, agregado_en) values ('admin@ejemplo.com', $1)",
      [new Date()],
    );
    expect(
      await codigoDeError(
        crearProfesional(db, { correo: "admin@ejemplo.com" }),
      ),
    ).toBe(UNICO);
  });

  it("el builder de una sesión es el de su inscripción", async () => {
    const { profesional, inscripcion } = await sembrar(db);
    const otro = await crearPersona(db);
    expect(
      await codigoDeError(
        crearSesion(
          db,
          { id: inscripcion.id, persona_id: otro.id },
          profesional.id,
        ),
      ),
    ).toBe(LLAVE_FORANEA);
  });

  it("solo un caso abierto por sesión", async () => {
    const { profesional, inscripcion } = await sembrar(db);
    const sesion = await crearSesion(db, inscripcion, profesional.id);
    const abrir = () =>
      db.consultar(
        "insert into casos (sesion_id, motivo, abierto_en) values ($1, 'no_se_dio', $2)",
        [sesion.id, new Date()],
      );
    await abrir();
    expect(await codigoDeError(abrir())).toBe(UNICO);
  });
});

describe("cola de avisos y mensajes", () => {
  it("encolar dos veces con la misma clave deja uno", async () => {
    const builder = await crearPersona(db);
    const aviso = {
      personaId: builder.id,
      tipo: "sesion_proxima" as const,
      datos: { sesionId: "s-1", antes: "24h" },
      clave: "sesion_proxima:s-1:24h",
      programadoPara: new Date("2026-12-20T14:00:00Z"),
      ahora: new Date("2026-12-17T12:00:00Z"),
    };
    expect(await db.transaccion((tx) => encolarAviso(tx, aviso))).toBe(true);
    expect(await db.transaccion((tx) => encolarAviso(tx, aviso))).toBe(false);

    const mensaje = {
      destino: "pacientes" as const,
      tipo: "alta",
      datos: { codigoPaciente: builder.codigo_paciente },
      clave: "alta:1",
      ahora: new Date("2026-12-17T12:00:00Z"),
    };
    expect(await db.transaccion((tx) => encolarMensaje(tx, mensaje))).toBe(
      true,
    );
    expect(await db.transaccion((tx) => encolarMensaje(tx, mensaje))).toBe(
      false,
    );
    const [{ avisos, mensajes }] = await db.consultar<{
      avisos: number;
      mensajes: number;
    }>(
      `select (select count(*) from avisos) as avisos,
              (select count(*) from mensajes_salida) as mensajes`,
    );
    expect({ avisos, mensajes }).toEqual({ avisos: 1, mensajes: 1 });
  });

  it("si la transacción se deshace, el aviso tampoco queda", async () => {
    const builder = await crearPersona(db);
    await expect(
      db.transaccion(async (tx) => {
        await encolarAviso(tx, {
          personaId: builder.id,
          tipo: "check_incompleto",
          clave: "check:1",
          programadoPara: new Date(),
          ahora: new Date(),
        });
        throw new Error("falla después");
      }),
    ).rejects.toThrow("falla después");
    expect(await db.consultar("select * from avisos")).toEqual([]);
  });
});
