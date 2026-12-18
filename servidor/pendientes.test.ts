// Lista de «Por resolver»: pagos fallidos, sin retiros, y el resto del panel.
import { describe, expect, it } from "vitest";
import { crearEntorno, type Entorno } from "../pruebas/entorno.ts";
import {
  crearInscripcion,
  crearModuloPublicado,
  crearPago,
  crearPersona,
  crearProfesional,
  crearSesion,
} from "../pruebas/semillas.ts";
import type { Identidad } from "./comun/tipos.ts";

const ADMIN: Identidad = {
  id: "00000000-0000-4000-8000-0000000000a1",
  correo: "admin@ejemplo.com",
  rol: "administracion",
};

const MOTIVO_PAGO = "El banco no aceptó la tarjeta.";
const MARCA_RETIRO = "retiro-no-es-esto";
const CODIGO_SECRETO = "codigo-secreto-de-prueba";

async function admin() {
  return crearEntorno({
    identidad: ADMIN,
    ahora: "2026-12-17T15:00:00.000Z",
  });
}

async function semilla(entorno: Entorno) {
  const db = entorno.contexto.db;
  const profesional = await crearProfesional(db);
  const version = await crearModuloPublicado(db, profesional.id);
  const builder = await crearPersona(db, { nombre: "Builder Ejemplo" });
  const inscripcion = await crearInscripcion(db, builder.id, version.id);
  return { db, profesional, version, builder, inscripcion };
}

describe("CP-N-23 · pagos fallidos", () => {
  it("muestra de quién es, el monto, la moneda y el motivo, y no los retiros", async () => {
    const entorno = await admin();
    const { db, profesional, inscripcion, builder } = await semilla(entorno);
    const fallida = await crearSesion(db, inscripcion, profesional.id, {
      numero: 1,
    });
    const sana = await crearSesion(db, inscripcion, profesional.id, {
      numero: 2,
      inicia_en: new Date("2026-12-22T14:00:00.000Z"),
    });
    const pago = await crearPago(db, fallida, {
      moneda: "ARS",
      monto: 25_000,
      estado: "creado",
      error: MOTIVO_PAGO,
    });
    const enCurso = await crearSesion(db, inscripcion, profesional.id, {
      numero: 3,
      inicia_en: new Date("2026-12-23T14:00:00.000Z"),
    });
    await crearPago(db, sana, { estado: "protegido", error: null });
    await crearPago(db, enCurso, {
      estado: "creado",
      error: null,
      monto: 50_000,
    });
    const devuelto = await crearPago(db, sana, {
      estado: "devuelto",
      monto: 1000,
      clave: "pago-devuelto-prueba",
    });
    await db.consultar(
      `insert into liberaciones
         (pago_id, sesion_id, monto, moneda, pago_profesional_bs, motivo, estado, creada_en)
       values ($1, $2, 1000, 'BOB', 0, $3, 'fallida', $4)`,
      [devuelto.id, sana.id, MARCA_RETIRO, new Date("2026-12-17T15:00:00.000Z")],
    );

    const lista = await entorno.pedir("GET", "/api/admin/pendientes?tipo=pago");
    expect(lista.estado).toBe(200);
    expect(lista.cuerpo.pendientes).toEqual([
      {
        tipo: "pago",
        id: pago.id,
        de: "Builder Ejemplo",
        monto: 25_000,
        moneda: "ARS",
        motivo: MOTIVO_PAGO,
      },
    ]);
    const texto = JSON.stringify(lista.cuerpo);
    expect(texto).not.toContain("retiro");
    expect(texto).not.toContain(MARCA_RETIRO);
    expect(texto).not.toContain(builder.correo);
    expect(lista.cuerpo).not.toHaveProperty("retiros");

    const todo = await entorno.pedir("GET", "/api/admin/pendientes");
    expect(
      todo.cuerpo.pendientes.filter(
        (item: { tipo: string }) => item.tipo === "pago",
      ),
    ).toEqual(lista.cuerpo.pendientes);
    expect(
      todo.cuerpo.pendientes.some(
        (item: { tipo: string }) => item.tipo === "retiro",
      ),
    ).toBe(false);
  });

  it("un pago sin nombre, de una cuenta borrada, no inventa la persona", async () => {
    const entorno = await admin();
    const { db, profesional, inscripcion } = await semilla(entorno);
    const sesion = await crearSesion(db, inscripcion, profesional.id);
    const pago = await crearPago(db, sesion, {
      persona_id: null,
      estado: "creado",
      error: MOTIVO_PAGO,
      moneda: "BOB",
      monto: 15_000,
    });

    const lista = await entorno.pedir("GET", "/api/admin/pendientes?tipo=pago");
    expect(lista.estado).toBe(200);
    expect(lista.cuerpo.pendientes).toEqual([
      expect.objectContaining({
        id: pago.id,
        de: "Sin nombre",
        monto: 15_000,
        moneda: "BOB",
        motivo: MOTIVO_PAGO,
      }),
    ]);
  });
});

describe("lo demás por resolver", () => {
  it("filtra reportes, sesiones sin iniciar, módulos y mensajes, y omite el check", async () => {
    const entorno = await admin();
    const { db, profesional, builder, inscripcion } = await semilla(entorno);
    const sesion = await crearSesion(db, inscripcion, profesional.id, {
      estado: "no_iniciada",
      inicia_en: new Date("2026-12-14T14:00:00.000Z"),
    });
    await crearSesion(db, inscripcion, profesional.id, {
      numero: 2,
      estado: "reservada",
      inicia_en: new Date("2026-12-21T14:00:00.000Z"),
    });
    await crearPago(db, sesion);
    const abierto = await entorno.como({
      id: builder.id,
      correo: builder.correo!,
      rol: "builder",
    }).pedir("POST", "/api/casos", {
      sesionId: sesion.id,
      motivo: "falla_tecnica",
      comentario: "Nota privada del builder",
    });
    expect(abierto.estado).toBe(200);

    const [modulo] = await db.consultar<{ id: string }>(
      "insert into modulos (profesional_id, creado_en) values ($1, $2) returning id",
      [profesional.id, new Date("2026-12-16T12:00:00.000Z")],
    );
    const [revision] = await db.consultar<{ id: string }>(
      `insert into versiones_modulo
         (modulo_id, numero, nombre, sesiones, minutos, descripcion, capa, estado, enviada_en)
       values ($1, 2, 'Módulo por mirar', 3, 50, 'Texto de ejemplo.', 'api', 'en_revision', $2)
       returning id`,
      [modulo.id, new Date("2026-12-16T15:00:00.000Z")],
    );
    const [empresa] = await db.consultar<{ id: string }>(
      `insert into empresas
         (nombre, organizacion, correo, tamano, necesidad, creado_en)
       values ('Ana Ejemplo', 'Empresa Ejemplo', 'ana@ejemplo.com', '11 a 50',
               'Quiere acompañar a su equipo', $1)
       returning id`,
      [new Date("2026-12-16T16:00:00.000Z")],
    );
    await db.consultar(
      `insert into estado_pruebas (persona_id, prueba, estado, completada_en)
       values ($1, 'bessi', 'completada', $2), ($1, 'check', 'completada', $2)`,
      [builder.id, new Date("2026-12-16T12:00:00.000Z")],
    );

    const todo = await entorno.pedir("GET", "/api/admin/pendientes");
    expect(todo.estado).toBe(200);
    const tipos = todo.cuerpo.pendientes.map(
      (item: { tipo: string }) => item.tipo,
    );
    expect(tipos).toEqual(
      expect.arrayContaining(["reporte", "sesion", "modulo", "empresa"]),
    );
    expect(tipos).not.toContain("retiro");
    const texto = JSON.stringify(todo.cuerpo);
    expect(texto).not.toMatch(/bessi|bigfive|puntaje|informe/i);
    expect(texto).not.toContain(builder.codigo_paciente);

    const sesiones = await entorno.pedir(
      "GET",
      "/api/admin/pendientes?tipo=sesion",
    );
    expect(sesiones.cuerpo.pendientes).toEqual([
      expect.objectContaining({
        tipo: "sesion",
        id: sesion.id,
        builder: "Builder Ejemplo",
        profesional: "Profesional 1",
        modulo: "Módulo de ejemplo",
        numero: 1,
        total: 5,
        iniciaEn: "2026-12-14T14:00:00.000Z",
      }),
    ]);

    const reportes = await entorno.pedir(
      "GET",
      "/api/admin/pendientes?tipo=reporte",
    );
    expect(reportes.cuerpo.pendientes).toEqual([
      expect.objectContaining({
        tipo: "reporte",
        id: abierto.cuerpo.id,
        motivo: "falla_tecnica",
        sesionId: sesion.id,
      }),
    ]);

    const modulos = await entorno.pedir(
      "GET",
      "/api/admin/pendientes?tipo=modulo",
    );
    expect(modulos.cuerpo.pendientes).toEqual([
      expect.objectContaining({
        tipo: "modulo",
        id: revision.id,
        nombre: "Módulo por mirar",
        profesional: "Profesional 1",
      }),
    ]);

    const empresas = await entorno.pedir(
      "GET",
      "/api/admin/pendientes?tipo=empresa",
    );
    expect(empresas.cuerpo.pendientes).toEqual([
      expect.objectContaining({
        tipo: "empresa",
        id: empresa.id,
        organizacion: "Empresa Ejemplo",
        necesidad: "Quiere acompañar a su equipo",
      }),
    ]);

    const raro = await entorno.pedir(
      "GET",
      "/api/admin/pendientes?tipo=retiro",
    );
    expect(raro.estado).toBe(422);

    const detalle = await entorno.pedir(
      "GET",
      `/api/admin/pendientes/reportes/${abierto.cuerpo.id}`,
    );
    expect(detalle.estado).toBe(200);
    expect(detalle.cuerpo).toMatchObject({
      id: abierto.cuerpo.id,
      motivo: "falla_tecnica",
      comentario: "Nota privada del builder",
      sesion: {
        id: sesion.id,
        numero: 1,
        total: 5,
        modulo: "Módulo de ejemplo",
        estado: "no_iniciada",
        builder: "Builder Ejemplo",
        profesional: "Profesional 1",
      },
      pago: {
        estado: "congelado",
        monto: 15_000,
        moneda: "BOB",
      },
    });
    expect(JSON.stringify(detalle.cuerpo)).not.toMatch(/bessi|puntaje/i);
  });

  it("busca un certificado por su ID y no devuelve el código secreto", async () => {
    const entorno = await admin();
    const { db, builder, inscripcion } = await semilla(entorno);
    await db.consultar(
      `insert into certificados
         (numero, anio, codigo, persona_id, inscripcion_id, nombre, habilidad,
          capa, profesional, emitido_en)
       values (1, 2026, $1, $2, $3, 'Builder Ejemplo', 'Módulo de ejemplo',
               'runtime', 'Profesional 1', $4)`,
      [
        CODIGO_SECRETO,
        builder.id,
        inscripcion.id,
        new Date("2026-12-17T15:00:00.000Z"),
      ],
    );

    const hallado = await entorno.pedir(
      "GET",
      "/api/admin/pendientes/certificados/FSH-2026-000001",
    );
    expect(hallado.estado).toBe(200);
    expect(hallado.cuerpo).toEqual({
      id: "FSH-2026-000001",
      habilidad: "Módulo de ejemplo",
      nombre: "Builder Ejemplo",
      profesional: "Profesional 1",
      anulado: false,
    });
    expect(JSON.stringify(hallado.cuerpo)).not.toContain(CODIGO_SECRETO);

    const ajeno = await entorno
      .como({
        id: builder.id,
        correo: builder.correo!,
        rol: "builder",
      })
      .pedir("GET", "/api/admin/pendientes");
    expect(ajeno.estado).toBe(403);
    const nadie = await entorno
      .como(null)
      .pedir("GET", "/api/admin/pendientes");
    expect(nadie.estado).toBe(401);
  });
});
