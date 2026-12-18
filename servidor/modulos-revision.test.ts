// Administración revisa módulos y la app lee el catálogo.
import { beforeEach, describe, expect, it } from "vitest";
import { crearEntorno, type Entorno } from "../pruebas/entorno.ts";
import {
  crearModuloPublicado,
  crearPersona,
  crearProfesional,
} from "../pruebas/semillas.ts";
import type { Db } from "./comun/db.ts";
import type { Identidad } from "./comun/tipos.ts";
import type { Profesional, VersionModulo } from "./comun/tablas.ts";

const ADMIN: Identidad = {
  id: "00000000-0000-4000-8000-0000000000a1",
  correo: "admin@ejemplo.com",
  rol: "administracion",
};
const OTRA_ADMIN: Identidad = {
  id: "00000000-0000-4000-8000-0000000000a2",
  correo: "admin2@ejemplo.com",
  rol: "administracion",
};
const AHORA = "2026-12-17T12:00:00Z";

/** Otra versión del mismo módulo, sin publicar. */
async function crearVersion(
  db: Db,
  moduloId: string,
  cambios: Partial<VersionModulo> = {},
) {
  const datos: Record<string, unknown> = {
    modulo_id: moduloId,
    numero: 2,
    nombre: "Módulo de ejemplo",
    sesiones: 3,
    minutos: 60,
    descripcion: "Descripción corta de ejemplo para el catálogo.",
    pautas: "Sesión 1. Ejemplo.",
    capa: "merge",
    estado: "en_revision",
    enviada_en: new Date("2026-12-16T15:00:00Z"),
    ...cambios,
  };
  const columnas = Object.keys(datos);
  const [fila] = await db.consultar<VersionModulo>(
    `insert into versiones_modulo (${columnas.join(", ")})
     values (${columnas.map((_, i) => `$${i + 1}`).join(", ")})
     returning *`,
    Object.values(datos),
  );
  return fila;
}

/** Un módulo nuevo, solo con su versión en revisión. */
async function crearModuloEnRevision(
  db: Db,
  profesionalId: string,
  cambios: Partial<VersionModulo> = {},
) {
  const [modulo] = await db.consultar<{ id: string }>(
    "insert into modulos (profesional_id, creado_en) values ($1, $2) returning id",
    [profesionalId, new Date(AHORA)],
  );
  return crearVersion(db, modulo.id, { numero: 1, ...cambios });
}

let entorno: Entorno;
let db: Db;
let profesional: Profesional;

beforeEach(async () => {
  entorno = await crearEntorno({ identidad: ADMIN, ahora: AHORA });
  db = entorno.contexto.db;
  profesional = await crearProfesional(db, {
    nombre: "Profesional 1",
    biografia: "Psicóloga de ejemplo.",
    idiomas: ["Español"],
    foto: "profesionales/foto-1.jpg",
  });
});

describe("módulos por revisar", () => {
  it("lista solo lo que está en revisión, con todo su contenido y la capa elegida", async () => {
    const nuevo = await crearModuloEnRevision(db, profesional.id, {
      nombre: "Manejo del enfado",
      capa: "firewall",
      pautas: "Sesión 1. Reconocer el enfado.",
    });
    const publicada = await crearModuloPublicado(db, profesional.id, {
      nombre: "Regulación de metas",
    });
    const segunda = await crearVersion(db, publicada.modulo_id, {
      nombre: "Regulación de metas",
      enviada_en: new Date("2026-12-15T15:00:00Z"),
    });
    await crearModuloEnRevision(db, profesional.id, { estado: "borrador" });
    await crearModuloEnRevision(db, profesional.id, {
      estado: "devuelta",
      comentario: "Falta la pauta 2.",
    });

    const { estado, cuerpo } = await entorno.pedir(
      "GET",
      "/api/admin/modulos/revision",
    );
    expect(estado).toBe(200);
    expect(cuerpo.map((v: { versionId: string }) => v.versionId)).toEqual([
      segunda.id,
      nuevo.id,
    ]);
    expect(cuerpo[1]).toEqual({
      versionId: nuevo.id,
      moduloId: nuevo.modulo_id,
      numero: 1,
      nombre: "Manejo del enfado",
      sesiones: 3,
      minutos: 60,
      capa: "firewall",
      descripcion: "Descripción corta de ejemplo para el catálogo.",
      pautas: "Sesión 1. Reconocer el enfado.",
      enviadaEn: "2026-12-16T15:00:00.000Z",
      profesional: { id: profesional.id, nombre: "Profesional 1" },
      anterior: null,
    });
    expect(cuerpo[0].anterior).toEqual({ numero: 1 });
    expect(JSON.stringify(cuerpo)).not.toContain("@ejemplo.com");
  });

  it("solo administración entra", async () => {
    const builder = await crearPersona(db);
    const comoBuilder = entorno.como({
      id: builder.id,
      correo: builder.correo!,
      rol: "builder",
    });
    expect(
      (await comoBuilder.pedir("GET", "/api/admin/modulos/revision")).estado,
    ).toBe(403);
    const version = await crearModuloEnRevision(db, profesional.id);
    expect(
      (
        await entorno
          .como({
            id: profesional.persona_id!,
            correo: profesional.correo,
            rol: "profesional",
            profesionalId: profesional.id,
          })
          .pedir("POST", `/api/admin/modulos/versiones/${version.id}/publicar`)
      ).estado,
    ).toBe(403);
    expect(
      (
        await entorno
          .como(null)
          .pedir(
            "POST",
            `/api/admin/modulos/versiones/${version.id}/devolver`,
            {
              comentario: "Algo",
            },
          )
      ).estado,
    ).toBe(401);
    const [fila] = await db.consultar<{ estado: string }>(
      "select estado from versiones_modulo where id = $1",
      [version.id],
    );
    expect(fila.estado).toBe("en_revision");
  });
});

describe("CP-N-13: publicar", () => {
  it("lo pone en el catálogo con la capa que eligió la profesional, aunque se envíe otra", async () => {
    const version = await crearModuloEnRevision(db, profesional.id, {
      capa: "merge",
    });
    const { estado, cuerpo } = await entorno.pedir(
      "POST",
      `/api/admin/modulos/versiones/${version.id}/publicar`,
      { capa: "fork", nombre: "Otro nombre" },
    );
    expect(estado).toBe(200);
    expect(cuerpo).toMatchObject({ estado: "publicada", capa: "merge" });

    const [fila] = await db.consultar<VersionModulo>(
      "select * from versiones_modulo where id = $1",
      [version.id],
    );
    expect(fila).toMatchObject({
      estado: "publicada",
      capa: "merge",
      nombre: "Módulo de ejemplo",
      publicada_en: new Date(AHORA),
    });

    const catalogo = await entorno.como(null).pedir("GET", "/api/catalogo");
    expect(catalogo.cuerpo).toHaveLength(1);
    expect(catalogo.cuerpo[0]).toMatchObject({
      id: version.modulo_id,
      versionId: version.id,
      capa: "merge",
    });
  });

  it("una versión nueva reemplaza a la anterior para quienes empiecen ahora", async () => {
    const primera = await crearModuloPublicado(db, profesional.id, {
      nombre: "Regulación de metas",
      sesiones: 5,
    });
    const segunda = await crearVersion(db, primera.modulo_id, {
      nombre: "Regulación de metas",
      sesiones: 4,
    });
    await entorno.pedir(
      "POST",
      `/api/admin/modulos/versiones/${segunda.id}/publicar`,
    );
    const { cuerpo } = await entorno.pedir(
      "GET",
      `/api/catalogo/${primera.modulo_id}`,
    );
    expect(cuerpo).toMatchObject({ versionId: segunda.id, sesiones: 4 });
  });

  it("deja constancia en el historial", async () => {
    const version = await crearModuloEnRevision(db, profesional.id);
    await entorno.pedir(
      "POST",
      `/api/admin/modulos/versiones/${version.id}/publicar`,
    );
    const cambios = await db.consultar<{
      quien: string;
      rol: string;
      accion: string;
      objeto: string;
      en: Date;
    }>("select quien, rol, accion, objeto, en from cambios");
    expect(cambios).toEqual([
      {
        quien: ADMIN.id,
        rol: "administracion",
        accion: "modulo.publicar",
        objeto: `modulos/${version.modulo_id}/versiones/1`,
        en: new Date(AHORA),
      },
    ]);
  });

  it("si otra persona ya lo decidió, avisa y no cambia nada", async () => {
    const version = await crearModuloEnRevision(db, profesional.id);
    await entorno
      .como(OTRA_ADMIN)
      .pedir("POST", `/api/admin/modulos/versiones/${version.id}/devolver`, {
        comentario: "Falta la pauta 2.",
      });
    const { estado, cuerpo } = await entorno.pedir(
      "POST",
      `/api/admin/modulos/versiones/${version.id}/publicar`,
    );
    expect(estado).toBe(409);
    expect(cuerpo.error).toEqual({
      codigo: "ya_revisado",
      mensaje:
        "Otra persona de administración ya revisó este módulo. Actualiza la lista.",
    });
    const [fila] = await db.consultar<{ estado: string }>(
      "select estado from versiones_modulo where id = $1",
      [version.id],
    );
    expect(fila.estado).toBe("devuelta");
    const cambios = await db.consultar("select * from cambios");
    expect(cambios).toHaveLength(1);
  });

  it("dos decisiones a la vez: solo una se guarda", async () => {
    const version = await crearModuloEnRevision(db, profesional.id);
    const respuestas = await Promise.all([
      entorno.pedir(
        "POST",
        `/api/admin/modulos/versiones/${version.id}/publicar`,
      ),
      entorno
        .como(OTRA_ADMIN)
        .pedir("POST", `/api/admin/modulos/versiones/${version.id}/devolver`, {
          comentario: "Falta la pauta 2.",
        }),
    ]);
    expect(respuestas.map((r) => r.estado).sort()).toEqual([200, 409]);
    const cambios = await db.consultar("select * from cambios");
    expect(cambios).toHaveLength(1);
  });

  it("una versión que no existe responde «no encontrado»", async () => {
    const { estado } = await entorno.pedir(
      "POST",
      "/api/admin/modulos/versiones/00000000-0000-4000-8000-000000000999/publicar",
    );
    expect(estado).toBe(404);
    expect(
      (
        await entorno.pedir(
          "POST",
          "/api/admin/modulos/versiones/no-es-id/publicar",
        )
      ).estado,
    ).toBe(404);
  });
});

describe("CP-N-14: devolver con comentarios", () => {
  it("exige un comentario", async () => {
    const version = await crearModuloEnRevision(db, profesional.id);
    for (const cuerpo of [
      undefined,
      {},
      { comentario: "   " },
      { comentario: 3 },
    ]) {
      const respuesta = await entorno.pedir(
        "POST",
        `/api/admin/modulos/versiones/${version.id}/devolver`,
        cuerpo,
      );
      expect(respuesta.estado).toBe(422);
      expect(respuesta.cuerpo.error.mensaje).toBe("Escribe qué debe corregir.");
    }
    const largo = await entorno.pedir(
      "POST",
      `/api/admin/modulos/versiones/${version.id}/devolver`,
      { comentario: "a".repeat(2001) },
    );
    expect(largo.estado).toBe(422);
  });

  it("no se publica, guarda el comentario, avisa a la profesional y queda en el historial", async () => {
    const version = await crearModuloEnRevision(db, profesional.id, {
      nombre: "Manejo del enfado",
    });
    const { estado, cuerpo } = await entorno.pedir(
      "POST",
      `/api/admin/modulos/versiones/${version.id}/devolver`,
      { comentario: "  Falta la pauta de la sesión 2.  " },
    );
    expect(estado).toBe(200);
    expect(cuerpo).toMatchObject({
      estado: "devuelta",
      comentario: "Falta la pauta de la sesión 2.",
    });

    const [fila] = await db.consultar<VersionModulo>(
      "select * from versiones_modulo where id = $1",
      [version.id],
    );
    expect(fila).toMatchObject({
      estado: "devuelta",
      comentario: "Falta la pauta de la sesión 2.",
      publicada_en: null,
    });
    expect(
      (await entorno.como(null).pedir("GET", "/api/catalogo")).cuerpo,
    ).toEqual([]);

    const avisos = await db.consultar<{
      persona_id: string;
      tipo: string;
      datos: unknown;
    }>("select persona_id, tipo, datos from avisos");
    expect(avisos).toEqual([
      {
        persona_id: profesional.persona_id,
        tipo: "modulo_devuelto",
        datos: { moduloId: version.modulo_id, modulo: "Manejo del enfado" },
      },
    ]);

    const [cambio] = await db.consultar<{ accion: string; despues: unknown }>(
      "select accion, despues from cambios",
    );
    expect(cambio).toEqual({
      accion: "modulo.devolver",
      despues: {
        estado: "devuelta",
        comentario: "Falta la pauta de la sesión 2.",
      },
    });
  });

  it("si la profesional lo corrige y lo envía otra vez, se puede devolver de nuevo y vuelve a avisar", async () => {
    const version = await crearModuloEnRevision(db, profesional.id);
    await entorno.pedir(
      "POST",
      `/api/admin/modulos/versiones/${version.id}/devolver`,
      { comentario: "Primera vez." },
    );
    // La profesional corrige y vuelve a enviar (tarea de su panel).
    await db.consultar(
      "update versiones_modulo set estado = 'en_revision', enviada_en = $2 where id = $1",
      [version.id, new Date("2026-12-17T13:00:00Z")],
    );
    const segunda = await entorno.pedir(
      "POST",
      `/api/admin/modulos/versiones/${version.id}/devolver`,
      { comentario: "Segunda vez." },
    );
    expect(segunda.estado).toBe(200);
    const avisos = await db.consultar("select id from avisos");
    expect(avisos).toHaveLength(2);
  });
});

describe("CP-D-08: el catálogo muestra solo la última versión publicada", () => {
  it("ni versiones sin publicar ni el correo de la profesional", async () => {
    const primera = await crearModuloPublicado(db, profesional.id, {
      nombre: "Regulación de metas",
      sesiones: 5,
    });
    const segunda = await crearVersion(db, primera.modulo_id, {
      numero: 2,
      estado: "publicada",
      publicada_en: new Date("2026-12-16T12:00:00Z"),
      nombre: "Regulación de metas",
      sesiones: 4,
    });
    await crearVersion(db, primera.modulo_id, {
      numero: 3,
      nombre: "Borrador sin publicar",
      sesiones: 9,
    });
    await crearModuloEnRevision(db, profesional.id, { nombre: "En revisión" });

    const { estado, cuerpo } = await entorno
      .como(null)
      .pedir("GET", "/api/catalogo");
    expect(estado).toBe(200);
    expect(cuerpo).toEqual([
      {
        id: primera.modulo_id,
        versionId: segunda.id,
        numero: 2,
        nombre: "Regulación de metas",
        sesiones: 4,
        minutos: 60,
        capa: "merge",
        descripcion: "Descripción corta de ejemplo para el catálogo.",
        pautas: "Sesión 1. Ejemplo.",
        publicadaEn: "2026-12-16T12:00:00.000Z",
        profesional: {
          id: profesional.id,
          nombre: "Profesional 1",
          foto: "profesionales/foto-1.jpg",
          biografia: "Psicóloga de ejemplo.",
          idiomas: ["Español"],
        },
      },
    ]);
    const texto = JSON.stringify(cuerpo);
    expect(texto).not.toContain("@ejemplo.com");
    expect(texto).not.toContain("meet.ejemplo.com");
    expect(texto).not.toContain("Borrador sin publicar");

    const detalle = await entorno
      .como(null)
      .pedir("GET", `/api/catalogo/${primera.modulo_id}`);
    expect(detalle.cuerpo).toEqual(cuerpo[0]);
  });

  it("solo de profesionales activas", async () => {
    const deBaja = await crearProfesional(db, { estado: "baja" });
    const invitada = await crearProfesional(db, { estado: "invitada" });
    const deBajaV = await crearModuloPublicado(db, deBaja.id);
    await crearModuloPublicado(db, invitada.id);
    const activa = await crearModuloPublicado(db, profesional.id);

    const { cuerpo } = await entorno.como(null).pedir("GET", "/api/catalogo");
    expect(cuerpo.map((m: { id: string }) => m.id)).toEqual([activa.modulo_id]);
    expect(
      (
        await entorno
          .como(null)
          .pedir("GET", `/api/catalogo/${deBajaV.modulo_id}`)
      ).estado,
    ).toBe(404);
  });

  it("un módulo sin versión publicada no existe para la app", async () => {
    const version = await crearModuloEnRevision(db, profesional.id);
    for (const id of [version.modulo_id, "no-es-id"]) {
      const { estado, cuerpo } = await entorno
        .como(null)
        .pedir("GET", `/api/catalogo/${id}`);
      expect(estado).toBe(404);
      expect(cuerpo.error.codigo).toBe("no_encontrado");
    }
  });
});
