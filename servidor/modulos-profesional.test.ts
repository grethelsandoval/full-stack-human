// La profesional crea sus módulos y sus versiones. Cada builder sigue
// con la versión en la que se inscribió.
import { beforeEach, describe, expect, it } from "vitest";
import { crearEntorno, type Entorno } from "../pruebas/entorno.ts";
import {
  crearInscripcion,
  crearModuloPublicado,
  crearPersona,
  crearProfesional,
  crearSesion,
} from "../pruebas/semillas.ts";
import type { Db } from "./comun/db.ts";
import type { Identidad } from "./comun/tipos.ts";
import type { Profesional, VersionModulo } from "./comun/tablas.ts";

const ADMIN: Identidad = {
  id: "00000000-0000-4000-8000-0000000000a1",
  correo: "admin@ejemplo.com",
  rol: "administracion",
};

const COMPLETO = {
  nombre: "Regulación de metas",
  sesiones: 5,
  minutos: 45,
  capa: "runtime" as const,
  descripcion: "Ponerte metas claras y cumplirlas paso a paso.",
  pautas: "Sesión 1. Autodiagnóstico",
};

let entorno: Entorno;
let db: Db;
let profesional: Profesional;
let yo: Entorno;

beforeEach(async () => {
  entorno = await crearEntorno();
  db = entorno.contexto.db;
  profesional = await crearProfesional(db, {
    nombre: "Profesional 1",
    foto: "profesionales/ejemplo.jpg",
    biografia: "Acompaña en sesiones individuales.",
    idiomas: ["Español", "Inglés"],
  });
  yo = entorno.como({
    id: profesional.persona_id ?? "",
    correo: profesional.correo,
    rol: "profesional",
    profesionalId: profesional.id,
  });
});

const contarVersiones = async () =>
  (
    await db.consultar<{ n: number }>(
      "select count(*)::int as n from versiones_modulo",
    )
  )[0].n;

describe("CP-M-11: los alumnos inscritos conservan su versión", () => {
  it("al publicarse otra con otras sesiones, sigue con la que eligió y no pierde su avance", async () => {
    const version = await crearModuloPublicado(db, profesional.id, COMPLETO);
    const builder = await crearPersona(db);
    const inscripcion = await crearInscripcion(db, builder.id, version.id);
    // A la mitad de las 5 sesiones: dos confirmadas, el módulo sigue en curso.
    await crearSesion(db, inscripcion, profesional.id, {
      numero: 1,
      estado: "confirmada",
      minutos: 45,
      inicia_en: new Date("2026-12-21T14:00:00Z"),
    });
    await crearSesion(db, inscripcion, profesional.id, {
      numero: 2,
      estado: "confirmada",
      minutos: 45,
      inicia_en: new Date("2026-12-21T16:00:00Z"),
    });

    const creada = await yo.pedir(
      "POST",
      `/api/profesional/modulos/${version.modulo_id}/versiones`,
    );
    expect(creada.estado).toBe(200);
    expect(creada.cuerpo).toMatchObject({
      numero: 2,
      estado: "borrador",
      sesiones: 5,
      minutos: 45,
    });

    const guardada = await yo.pedir(
      "PATCH",
      `/api/profesional/modulos/versiones/${creada.cuerpo.id}`,
      { ...COMPLETO, sesiones: 8, minutos: 60 },
    );
    expect(guardada.estado).toBe(200);
    const enviada = await yo.pedir(
      "POST",
      `/api/profesional/modulos/versiones/${creada.cuerpo.id}/enviar`,
    );
    expect(enviada.estado).toBe(200);
    expect(enviada.cuerpo).toMatchObject({
      estado: "en_revision",
      sesiones: 8,
      minutos: 60,
    });

    const antes = await entorno.como(null).pedir("GET", "/api/catalogo");
    expect(antes.cuerpo).toMatchObject([
      { versionId: version.id, sesiones: 5, minutos: 45 },
    ]);

    const publicada = await entorno
      .como(ADMIN)
      .pedir(
        "POST",
        `/api/admin/modulos/versiones/${creada.cuerpo.id}/publicar`,
      );
    expect(publicada.estado).toBe(200);

    const catalogo = await entorno.como(null).pedir("GET", "/api/catalogo");
    expect(catalogo.cuerpo).toMatchObject([
      { sesiones: 8, minutos: 60, numero: 2 },
    ]);

    const [inscripcionGuardada] = await db.consultar<{
      version_id: string;
      estado: string;
    }>("select version_id, estado from inscripciones where id = $1", [
      inscripcion.id,
    ]);
    expect(inscripcionGuardada).toEqual({
      version_id: version.id,
      estado: "en_curso",
    });
    const [anterior] = await db.consultar<VersionModulo>(
      "select * from versiones_modulo where id = $1",
      [version.id],
    );
    expect(anterior).toMatchObject({
      estado: "publicada",
      sesiones: 5,
      minutos: 45,
      nombre: COMPLETO.nombre,
    });
    expect(
      await db.consultar(
        `select numero, estado, minutos from sesiones
         where inscripcion_id = $1 order by numero`,
        [inscripcion.id],
      ),
    ).toEqual([
      { numero: 1, estado: "confirmada", minutos: 45 },
      { numero: 2, estado: "confirmada", minutos: 45 },
    ]);
  });

  it("no puede ver ni editar módulos de otra profesional", async () => {
    const version = await crearModuloPublicado(db, profesional.id, COMPLETO);
    const otra = await crearProfesional(db, { nombre: "Profesional 2" });
    const ajena = entorno.como({
      id: otra.persona_id ?? "",
      correo: otra.correo,
      rol: "profesional",
      profesionalId: otra.id,
    });

    expect(
      (await ajena.pedir("GET", "/api/profesional/modulos")).cuerpo.modulos,
    ).toEqual([]);
    expect(
      (
        await ajena.pedir(
          "PATCH",
          `/api/profesional/modulos/versiones/${version.id}`,
          { ...COMPLETO, nombre: "Ajeno" },
        )
      ).estado,
    ).toBe(404);
    expect(
      (
        await ajena.pedir(
          "POST",
          `/api/profesional/modulos/${version.modulo_id}/versiones`,
        )
      ).estado,
    ).toBe(404);
    expect(
      (
        await ajena.pedir(
          "POST",
          `/api/profesional/modulos/versiones/${version.id}/enviar`,
        )
      ).estado,
    ).toBe(404);

    const [intacta] = await db.consultar<VersionModulo>(
      "select * from versiones_modulo where id = $1",
      [version.id],
    );
    expect(intacta.nombre).toBe(COMPLETO.nombre);
    expect(intacta.estado).toBe("publicada");
  });
});

describe("módulos de la profesional", () => {
  it("guardar un borrador acepta campos vacíos y enviar no lo guarda", async () => {
    const vacio = await yo.pedir("POST", "/api/profesional/modulos", {});
    expect(vacio.estado).toBe(200);
    expect(vacio.cuerpo).toMatchObject({
      numero: 1,
      estado: "borrador",
      nombre: "",
      sesiones: null,
      minutos: null,
      capa: null,
      descripcion: "",
      pautas: "",
    });

    const rechazo = await yo.pedir("POST", "/api/profesional/modulos", {
      ...COMPLETO,
      sesiones: 0,
      minutos: 0,
      capa: null,
      enviar: true,
      estado: "publicada",
    });
    expect(rechazo.estado).toBe(422);
    expect(rechazo.cuerpo.error.mensaje).toBe(
      "Corrige los campos marcados.",
    );
    expect(await contarVersiones()).toBe(1);
    expect(
      (await entorno.como(null).pedir("GET", "/api/catalogo")).cuerpo,
    ).toEqual([]);
  });

  it("al editar solo cuenta los seis campos del módulo", async () => {
    const creado = await yo.pedir("POST", "/api/profesional/modulos", COMPLETO);
    const editado = await yo.pedir(
      "PATCH",
      `/api/profesional/modulos/versiones/${creado.cuerpo.id}`,
      {
        ...COMPLETO,
        nombre: "Nombre nuevo",
        estado: "publicada",
        numero: 9,
        comentario: "No es un comentario de administración",
        moduloId: "00000000-0000-4000-8000-000000000099",
        enviar: true,
      },
    );
    expect(editado.estado).toBe(200);
    expect(editado.cuerpo).toMatchObject({
      numero: 1,
      estado: "borrador",
      nombre: "Nombre nuevo",
      comentario: null,
    });
    const [fila] = await db.consultar<VersionModulo>(
      "select * from versiones_modulo where id = $1",
      [creado.cuerpo.id],
    );
    expect(fila).toMatchObject({
      numero: 1,
      estado: "borrador",
      nombre: "Nombre nuevo",
      comentario: null,
      modulo_id: creado.cuerpo.moduloId,
    });
  });

  it("no abre otra versión si ya hay una sin publicar, y la publicada no se edita", async () => {
    const publicada = await crearModuloPublicado(db, profesional.id, COMPLETO);
    const primera = await yo.pedir(
      "POST",
      `/api/profesional/modulos/${publicada.modulo_id}/versiones`,
    );
    expect(primera.estado).toBe(200);
    const segunda = await yo.pedir(
      "POST",
      `/api/profesional/modulos/${publicada.modulo_id}/versiones`,
    );
    expect(segunda.estado).toBe(409);
    expect(await contarVersiones()).toBe(2);

    const tocar = await yo.pedir(
      "PATCH",
      `/api/profesional/modulos/versiones/${publicada.id}`,
      { ...COMPLETO, nombre: "Cambiada" },
    );
    expect(tocar.estado).toBe(409);
    const [fila] = await db.consultar<{ nombre: string; estado: string }>(
      "select nombre, estado from versiones_modulo where id = $1",
      [publicada.id],
    );
    expect(fila).toEqual({ nombre: COMPLETO.nombre, estado: "publicada" });
  });

  it("otra persona no entra a estas rutas", async () => {
    const builder = await crearPersona(db);
    const comoBuilder = entorno.como({
      id: builder.id,
      correo: builder.correo ?? "",
      rol: "builder",
    });
    expect(
      (await comoBuilder.pedir("GET", "/api/profesional/modulos")).estado,
    ).toBe(403);
    expect((await entorno.como(null).pedir("GET", "/api/profesional/modulos")).estado).toBe(
      401,
    );
  });
});
