// Editar, descargar y borrar los datos del builder (P7).
import { beforeEach, describe, expect, it } from "vitest";
import { crearEntorno, type Entorno } from "../pruebas/entorno.ts";
import {
  crearInscripcion,
  crearPago,
  crearPersona,
  crearSesion,
  sembrar,
} from "../pruebas/semillas.ts";
import type { Db } from "./comun/db.ts";
import type { Identidad } from "./comun/tipos.ts";
import { EXPLICACION_PRUEBAS } from "./datos-personales.ts";

const AHORA = "2026-12-28T12:00:00Z";
const CORREO = "builder.borrar@ejemplo.com";
const NOMBRE = "Builder Ejemplo Borrable";

let entorno: Entorno;
let db: Db;
let datos: Awaited<ReturnType<typeof preparar>>;
let builder: Entorno;

async function preparar() {
  const base = await sembrar(db);
  const persona = await crearPersona(db, {
    correo: CORREO,
    nombre: NOMBRE,
    profesion: "Diseñadora",
    edad: 31,
  });
  const inscripcion = await crearInscripcion(db, persona.id, base.version.id);
  const identidad: Identidad = {
    id: persona.id,
    correo: CORREO,
    rol: "builder",
  };
  return { ...base, persona, inscripcion, identidad };
}

beforeEach(async () => {
  entorno = await crearEntorno({ ahora: AHORA });
  db = entorno.contexto.db;
  datos = await preparar();
  builder = entorno.como(datos.identidad);
  return () => entorno.cerrar();
});

/** Una sesión ya dada y pagada, con su pago liberado y su certificado. */
async function historiaTerminada() {
  const { profesional, inscripcion, persona } = datos;
  const sesion = await crearSesion(db, inscripcion, profesional.id, {
    inicia_en: new Date("2026-12-21T14:00:00Z"),
    estado: "confirmada",
  });
  const pago = await crearPago(db, sesion, { estado: "liberado" });
  await db.consultar(
    `insert into certificados (numero, anio, codigo, persona_id, inscripcion_id,
       nombre, habilidad, capa, profesional, emitido_en)
     values (1, 2026, 'codigo-ejemplo', $1, $2, $3, 'Runtime', 'runtime', 'Profesional 1', $4)`,
    [persona.id, inscripcion.id, NOMBRE, new Date(AHORA)],
  );
  await db.consultar(
    `insert into casos (sesion_id, motivo, comentario, estado, decision, abierto_en, decidido_en)
     values ($1, 'no_se_dio', $2, 'cerrado', 'liberar', $3, $3)`,
    [sesion.id, `Escribe ${NOMBRE}`, new Date(AHORA)],
  );
  await db.consultar(
    `insert into avisos (persona_id, tipo, datos, clave, creado_en, programado_para)
     values ($1, 'certificado_listo', '{"modulo":"Módulo de ejemplo"}', 'aviso-1', $2, $2),
            ($3, 'nueva_reserva', $4::jsonb, 'aviso-2', $2, $2)`,
    [
      persona.id,
      new Date(AHORA),
      profesional.persona_id,
      JSON.stringify({ builder: NOMBRE, modulo: "Módulo de ejemplo" }),
    ],
  );
  await db.consultar(
    `insert into estado_pruebas (persona_id, prueba, estado, completada_en)
     values ($1, 'check', 'completada', $2)`,
    [persona.id, new Date(AHORA)],
  );
  await db.consultar(
    `insert into preferencias_aviso (persona_id, categoria, correo) values ($1, 'pagos', false)`,
    [persona.id],
  );
  return { sesion, pago };
}

describe("CP-K-02 · cambiar el nombre", () => {
  it("se guarda y se ve en la cuenta", async () => {
    const { estado, cuerpo } = await builder.pedir("PUT", "/api/yo", {
      nombre: "Builder Renombrado",
      profesion: "Diseñadora",
      edad: 31,
    });
    expect(estado).toBe(200);
    expect(cuerpo).toMatchObject({ nombre: "Builder Renombrado" });
    expect((await builder.pedir("GET", "/api/yo")).cuerpo.nombre).toBe(
      "Builder Renombrado",
    );
  });

  it.each(["J", "1 2", "  "])("no acepta «%s»", async (nombre) => {
    const { estado } = await builder.pedir("PUT", "/api/yo", { nombre });
    expect(estado).toBe(422);
    const [{ nombre: guardado }] = await db.consultar<{ nombre: string }>(
      "select nombre from personas where id = $1",
      [datos.persona.id],
    );
    expect(guardado).toBe(NOMBRE);
  });

  it("antes del primer acceso no hay perfil que editar", async () => {
    const nueva = await crearPersona(db, { terminos_en: null });
    const { estado } = await entorno
      .como({ id: nueva.id, correo: nueva.correo!, rol: "builder" })
      .pedir("PUT", "/api/yo", { nombre: "Builder Ejemplo" });
    expect(estado).toBe(409);
  });

  it("queda en el historial que cambió, sin los datos", async () => {
    await builder.pedir("PUT", "/api/yo", { nombre: "Builder Renombrado" });
    const cambios = await db.consultar("select * from cambios");
    expect(cambios).toEqual([
      expect.objectContaining({
        accion: "perfil.editar",
        antes: null,
        despues: null,
      }),
    ]);
  });

  it("solo el builder edita su perfil", async () => {
    const { estado } = await entorno
      .como({ ...datos.identidad, rol: "administracion" })
      .pedir("PUT", "/api/yo", { nombre: "Otro Nombre" });
    expect(estado).toBe(403);
  });
});

describe("CP-K-05 · profesión y edad", () => {
  it("se guardan; son opcionales y la edad va de 14 a 100", async () => {
    await builder.pedir("PUT", "/api/yo", {
      nombre: NOMBRE,
      profesion: "Arquitecta",
      edad: 40,
    });
    const [fila] = await db.consultar(
      "select profesion, edad from personas where id = $1",
      [datos.persona.id],
    );
    expect(fila).toEqual({ profesion: "Arquitecta", edad: 40 });

    expect(
      (await builder.pedir("PUT", "/api/yo", { nombre: NOMBRE, edad: 13 }))
        .estado,
    ).toBe(422);
    const { cuerpo } = await builder.pedir("PUT", "/api/yo", {
      nombre: NOMBRE,
    });
    expect(cuerpo).toMatchObject({ profesion: null, edad: null });
  });

  it("después de borrar, el correo y el nombre no aparecen en ninguna tabla", async () => {
    await historiaTerminada();
    // Un aviso con el nombre que tenía antes de cambiarlo.
    await db.consultar(
      `insert into avisos (persona_id, tipo, datos, clave, creado_en, programado_para)
       values ($1, 'nueva_reserva', $2::jsonb, 'aviso-3', $3, $3)`,
      [
        datos.profesional.persona_id,
        JSON.stringify({
          builder: NOMBRE,
          inscripcionId: datos.inscripcion.id,
          modulo: "Módulo de ejemplo",
        }),
        new Date(AHORA),
      ],
    );
    await builder.pedir("PUT", "/api/yo", { nombre: "Nombre Nuevo Otro" });
    expect((await builder.pedir("POST", "/api/yo/borrar")).estado).toBe(204);

    const columnas = await db.consultar<{ tabla: string; columna: string }>(
      `select table_name as tabla, column_name as columna
       from information_schema.columns
       where table_schema = 'public'
         and data_type in ('text', 'character varying', 'jsonb', 'json', 'ARRAY')`,
    );
    expect(columnas.length).toBeGreaterThan(20);
    const encontradas: string[] = [];
    for (const { tabla, columna } of columnas) {
      for (const buscado of [
        CORREO,
        NOMBRE,
        "Nombre Nuevo Otro",
        "Diseñadora",
      ]) {
        const [{ cuantas }] = await db.consultar<{ cuantas: number }>(
          `select count(*) as cuantas from "${tabla}"
           where strpos(lower("${columna}"::text), lower($1)) > 0`,
          [buscado],
        );
        if (cuantas > 0) encontradas.push(`${tabla}.${columna}: ${buscado}`);
      }
    }
    expect(encontradas).toEqual([]);
  });
});

describe("CP-K-01 · descargar mis datos", () => {
  it("trae cuenta, reservas, pagos, certificados, avisos y estado de las pruebas", async () => {
    const { sesion, pago } = await historiaTerminada();
    const respuesta = await builder.pedir("GET", "/api/yo/copia");
    expect(respuesta.estado).toBe(200);
    expect(respuesta.cabeceras.get("content-disposition")).toContain(
      "attachment",
    );
    const copia = respuesta.cuerpo;
    expect(copia.cuenta).toMatchObject({
      correo: CORREO,
      nombre: NOMBRE,
      profesion: "Diseñadora",
      edad: 31,
    });
    expect(copia.inscripciones).toEqual([
      expect.objectContaining({
        id: datos.inscripcion.id,
        modulo: "Módulo de ejemplo",
        profesional: "Profesional 1",
      }),
    ]);
    expect(copia.sesiones.map((s: { id: string }) => s.id)).toEqual([
      sesion.id,
    ]);
    expect(copia.pagos).toEqual([
      expect.objectContaining({ id: pago.id, centavos: 15000, moneda: "BOB" }),
    ]);
    expect(copia.certificados).toEqual([
      expect.objectContaining({ codigo: "codigo-ejemplo" }),
    ]);
    expect(copia.avisos).toEqual([
      expect.objectContaining({ tipo: "certificado_listo" }),
    ]);
    expect(copia.pruebas).toEqual({
      estados: [
        expect.objectContaining({ prueba: "check", estado: "completada" }),
      ],
      explicacion: EXPLICACION_PRUEBAS,
    });
    expect(copia.pruebas.explicacion).toMatch(/pídesela a tu profesional/);
  });

  it("no trae datos de otras personas, salvo el nombre de su profesional", async () => {
    await historiaTerminada();
    const texto = JSON.stringify(
      (await builder.pedir("GET", "/api/yo/copia")).cuerpo,
    );
    // Otro builder con la misma profesional.
    const otra = await crearPersona(db, { nombre: "Builder Ajeno" });
    await crearInscripcion(db, otra.id, datos.version.id);
    const despues = JSON.stringify(
      (await builder.pedir("GET", "/api/yo/copia")).cuerpo,
    );
    for (const ajeno of [
      datos.profesional.correo,
      datos.builder.correo!,
      otra.correo!,
      "Builder Ajeno",
      datos.profesional.persona_id!,
    ]) {
      expect(despues).not.toContain(ajeno);
    }
    expect(texto).toContain("Profesional 1");
  });

  it("deja registro de la descarga, sin los datos", async () => {
    await builder.pedir("GET", "/api/yo/copia");
    const [cambio] = await db.consultar("select * from cambios");
    expect(cambio).toMatchObject({
      accion: "datos.descargar",
      antes: null,
      despues: null,
      en: new Date(AHORA),
    });
  });
});

describe("CP-K-01 · borrar mis datos (P7)", () => {
  it("no se puede con una sesión pagada pendiente, un pago protegido o un reporte abierto: 409 con la lista", async () => {
    const { profesional, inscripcion } = datos;
    const reservada = await crearSesion(db, inscripcion, profesional.id, {
      numero: 2,
      inicia_en: new Date("2027-01-04T14:00:00Z"),
    });
    const pago = await crearPago(db, reservada);
    const dada = await crearSesion(db, inscripcion, profesional.id, {
      inicia_en: new Date("2026-12-21T14:00:00Z"),
      estado: "confirmada",
    });
    const [caso] = await db.consultar<{ id: string }>(
      `insert into casos (sesion_id, motivo, abierto_en) values ($1, 'no_se_dio', $2) returning id`,
      [dada.id, new Date(AHORA)],
    );

    const { estado, cuerpo } = await builder.pedir("POST", "/api/yo/borrar");
    expect(estado).toBe(409);
    expect(cuerpo.error.codigo).toBe("datos_pendientes");
    expect(cuerpo.error.pendientes).toEqual([
      expect.objectContaining({ tipo: "sesion", id: reservada.id }),
      { tipo: "pago", id: pago.id, estado: "protegido" },
      { tipo: "reporte", id: caso.id, sesionId: dada.id },
    ]);
    const [cuenta] = await db.consultar(
      "select correo, nombre from personas where id = $1",
      [datos.persona.id],
    );
    expect(cuenta).toEqual({ correo: CORREO, nombre: NOMBRE });
    expect(await db.consultar("select * from cambios")).toEqual([]);
  });

  it("borra los datos, anula sus certificados, conserva los pagos sin nombre y avisa al sitio de pacientes", async () => {
    const { sesion, pago } = await historiaTerminada();
    const codigo = datos.persona.codigo_paciente;

    expect(await builder.pedir("POST", "/api/yo/borrar")).toMatchObject({
      estado: 204,
    });

    expect(
      await db.consultar("select 1 from personas where id = $1", [
        datos.persona.id,
      ]),
    ).toEqual([]);
    const [pagoGuardado] = await db.consultar(
      "select persona_id, monto, estado from pagos where id = $1",
      [pago.id],
    );
    expect(pagoGuardado).toEqual({
      persona_id: null,
      monto: 15000,
      estado: "liberado",
    });
    const [certificado] = await db.consultar<{
      persona_id: string | null;
      anulado_en: Date | null;
      motivo: string;
    }>("select persona_id, anulado_en, motivo from certificados");
    expect(certificado).toEqual({
      persona_id: null,
      anulado_en: new Date(AHORA),
      motivo: "cuenta_borrada",
    });
    // La agenda de la profesional se conserva, sin nombre.
    const [sesionGuardada] = await db.consultar<{ persona_id: string }>(
      "select s.persona_id, p.correo, p.nombre, p.borrada_en from sesiones s join personas p on p.id = s.persona_id where s.id = $1",
      [sesion.id],
    );
    expect(sesionGuardada).toEqual({
      persona_id: expect.not.stringMatching(datos.persona.id),
      correo: null,
      nombre: null,
      borrada_en: new Date(AHORA),
    });
    expect(
      await db.consultar("select destino, tipo, datos from mensajes_salida"),
    ).toEqual([
      {
        destino: "pacientes",
        tipo: "borrar_builder",
        datos: { tipo: "borrar_builder", codigo },
      },
    ]);
    const cambios = await db.consultar("select * from cambios");
    expect(cambios).toEqual([
      expect.objectContaining({
        accion: "cuenta.borrar",
        quien: null,
        antes: null,
        despues: null,
        en: new Date(AHORA),
      }),
    ]);
  });

  it("cierra el acceso: volver a entrar con el mismo correo crea una cuenta nueva", async () => {
    await historiaTerminada();
    await builder.pedir("POST", "/api/yo/borrar");

    expect((await builder.pedir("GET", "/api/yo/copia")).estado).toBe(404);
    expect((await builder.pedir("POST", "/api/yo/borrar")).estado).toBe(404);
    const { cuerpo } = await builder.pedir("GET", "/api/yo");
    expect(cuerpo).toMatchObject({ primerAccesoPendiente: true, nombre: null });

    const nueva = await builder.pedir("POST", "/api/yo/primer-acceso", {
      nombre: "Builder Nuevo",
      versionTerminos: "2026-12-17",
    });
    expect(nueva.estado).toBe(200);
    const copia = (await builder.pedir("GET", "/api/yo/copia")).cuerpo;
    expect(copia).toMatchObject({
      inscripciones: [],
      sesiones: [],
      pagos: [],
      certificados: [],
      avisos: [],
    });
    const [persona] = await db.consultar<{ codigo_paciente: string }>(
      "select codigo_paciente from personas where id = $1",
      [datos.persona.id],
    );
    expect(persona.codigo_paciente).not.toBe(datos.persona.codigo_paciente);
  });
});
