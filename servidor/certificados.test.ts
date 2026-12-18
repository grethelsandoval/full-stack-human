import { beforeEach, describe, expect, it } from "vitest";
import { crearEntorno, type Entorno } from "../pruebas/entorno.ts";
import {
  crearInscripcion,
  crearPersona,
  crearSesion,
  sembrar,
} from "../pruebas/semillas.ts";
import type { Identidad } from "./comun/tipos.ts";
import type { EstadoSesion } from "../src/dominio/certificados.ts";
import type { Db } from "./comun/db.ts";

const ADMIN: Identidad = {
  id: "a-1",
  correo: "admin@ejemplo.com",
  rol: "administracion",
};

const comoBuilder = (persona: { id: string; correo: string | null }) =>
  ({
    id: persona.id,
    correo: persona.correo ?? "",
    rol: "builder",
  }) satisfies Identidad;

/** Sesiones 1..n con su estado, cada una un día distinto para no cruzarse. */
async function sesiones(
  db: Db,
  inscripcion: { id: string; persona_id: string },
  profesionalId: string,
  estados: EstadoSesion[],
  /** Día de noviembre de la primera sesión. */
  desde = 2,
) {
  for (const [i, estado] of estados.entries()) {
    await crearSesion(db, inscripcion, profesionalId, {
      numero: i + 1,
      estado,
      inicia_en: new Date(Date.UTC(2026, 10, desde + i, 14)),
    });
  }
}

const CINCO: EstadoSesion[] = Array(5).fill("confirmada");

let entorno: Entorno;
let datos: Awaited<ReturnType<typeof sembrar>>;
let builder: Entorno;

beforeEach(async () => {
  entorno = await crearEntorno();
  datos = await sembrar(entorno.contexto.db);
  builder = entorno.como(comoBuilder(datos.builder));
});

const db = () => entorno.contexto.db;
const moduloId = () => datos.version.modulo_id;
const emitir = (quien = builder, id = moduloId()) =>
  quien.pedir("POST", "/api/certificados", { moduloId: id });
const verificar = (id: string, codigo?: string) =>
  entorno
    .como(null)
    .pedir(
      "GET",
      `/api/verificar/${encodeURIComponent(id)}${codigo === undefined ? "" : `?c=${encodeURIComponent(codigo)}`}`,
    );
const codigoDe = (enlace: string) =>
  new URL(enlace, "https://app.ejemplo.com").searchParams.get("c")!;

describe("emitir el certificado", () => {
  it("con todas las sesiones cumplidas copia nombre, habilidad, capa y profesional", async () => {
    await sesiones(db(), datos.inscripcion, datos.profesional.id, CINCO);
    const respuesta = await emitir();
    expect(respuesta.estado).toBe(200);
    expect(respuesta.cuerpo).toMatchObject({
      id: "FSH-2026-000001",
      moduloId: moduloId(),
      nombre: "Builder Ejemplo",
      habilidad: "Módulo de ejemplo",
      capa: "runtime",
      profesional: "Profesional 1",
      sesiones: 5,
      emitidoEn: "2026-12-17T12:00:00.000Z",
      anulado: false,
    });
    expect(respuesta.cuerpo.enlace).toMatch(
      /^\/verificar\/FSH-2026-000001\?c=[0-9a-f]{32}$/,
    );
  });

  it("también cuenta la sesión sin respuesta en 48 h; no la perdida", async () => {
    await sesiones(db(), datos.inscripcion, datos.profesional.id, [
      "confirmada",
      "sin_respuesta",
      "confirmada",
      "confirmada",
      "perdida",
    ]);
    const respuesta = await emitir();
    expect(respuesta.estado).toBe(409);
    expect(respuesta.cuerpo.error.mensaje).toBe(
      "Te falta 1 sesión para tu certificado",
    );
    await crearSesion(db(), datos.inscripcion, datos.profesional.id, {
      numero: 5,
      estado: "sin_respuesta",
      inicia_en: new Date("2026-11-20T14:00:00Z"),
    });
    expect((await emitir()).estado).toBe(200);
  });

  it("sin sesiones cumplidas no emite nada", async () => {
    await sesiones(db(), datos.inscripcion, datos.profesional.id, [
      "confirmada",
      "confirmada",
      "reservada",
    ]);
    const respuesta = await emitir();
    expect(respuesta.estado).toBe(409);
    expect(respuesta.cuerpo.error.mensaje).toBe(
      "Te faltan 3 sesiones para tu certificado",
    );
    expect(await db().consultar("select * from certificados")).toEqual([]);
  });

  it("solo su dueño lo emite, y solo un builder", async () => {
    await sesiones(db(), datos.inscripcion, datos.profesional.id, CINCO);
    const otra = await crearPersona(db(), { nombre: "Builder Ejemplo 2" });
    expect((await emitir(entorno.como(comoBuilder(otra)))).estado).toBe(404);
    expect((await emitir(entorno.como(ADMIN))).estado).toBe(403);
    expect((await emitir(entorno.como(null))).estado).toBe(401);
    expect(
      (await builder.pedir("POST", "/api/certificados", { moduloId: 3 }))
        .estado,
    ).toBe(422);
    expect(await db().consultar("select * from certificados")).toEqual([]);
  });

  it("sin nombre en su perfil pide escribirlo antes", async () => {
    await sesiones(db(), datos.inscripcion, datos.profesional.id, CINCO);
    await db().consultar("update personas set nombre = null where id = $1", [
      datos.builder.id,
    ]);
    const respuesta = await emitir();
    expect(respuesta.estado).toBe(422);
    expect(respuesta.cuerpo.error.mensaje).toMatch(/nombre/);
  });

  it("deja constancia en el historial, sin datos personales", async () => {
    await sesiones(db(), datos.inscripcion, datos.profesional.id, CINCO);
    await emitir();
    const cambios = await db().consultar<{ accion: string; despues: unknown }>(
      "select accion, objeto, despues from cambios",
    );
    expect(cambios).toEqual([
      {
        accion: "certificado.emitir",
        objeto: "certificados/FSH-2026-000001",
        despues: { estado: "valido" },
      },
    ]);
  });
});

describe("CP-J-07: certificado en otro dispositivo", () => {
  it("repetir devuelve el mismo y otro dispositivo lo ve igual, sin reclamarlo otra vez", async () => {
    await sesiones(db(), datos.inscripcion, datos.profesional.id, CINCO);
    const primero = (await emitir()).cuerpo;
    entorno.avanzar(3_600_000);
    expect((await emitir()).cuerpo).toEqual(primero);

    // Otro dispositivo: la misma cuenta, sin nada guardado en el navegador.
    const otroDispositivo = entorno.como(comoBuilder(datos.builder));
    const lista = await otroDispositivo.pedir("GET", "/api/certificados");
    expect(lista.estado).toBe(200);
    expect(lista.cuerpo).toEqual([primero]);
    const [{ cuantos }] = await db().consultar<{ cuantos: number }>(
      "select count(*)::int as cuantos from certificados",
    );
    expect(cuantos).toBe(1);
  });

  it("cada uno ve solo los suyos", async () => {
    await sesiones(db(), datos.inscripcion, datos.profesional.id, CINCO);
    await emitir();
    const otra = await crearPersona(db());
    const lista = await entorno
      .como(comoBuilder(otra))
      .pedir("GET", "/api/certificados");
    expect(lista.cuerpo).toEqual([]);
    expect(
      (await entorno.como(ADMIN).pedir("GET", "/api/certificados")).estado,
    ).toBe(403);
  });

  it("dos pedidos a la vez del mismo certificado dan uno solo", async () => {
    await sesiones(db(), datos.inscripcion, datos.profesional.id, CINCO);
    const [a, b] = await Promise.all([emitir(), emitir()]);
    expect(a.cuerpo.id).toBe(b.cuerpo.id);
    const filas = await db().consultar("select id from certificados");
    expect(filas).toHaveLength(1);
  });
});

describe("numeración", () => {
  /** Otro builder con todas sus sesiones, en días que no se cruzan. */
  async function builderCompleto(desde: number) {
    const persona = await crearPersona(db());
    const inscripcion = await crearInscripcion(
      db(),
      persona.id,
      datos.version.id,
    );
    await sesiones(db(), inscripcion, datos.profesional.id, CINCO, desde);
    return entorno.como(comoBuilder(persona));
  }

  it("por año y sin repetidos aunque se emitan a la vez", async () => {
    await sesiones(db(), datos.inscripcion, datos.profesional.id, CINCO);
    const segundo = await builderCompleto(10);
    const ids = (await Promise.all([emitir(), emitir(segundo)])).map(
      (r) => r.cuerpo.id,
    );
    expect(ids.sort()).toEqual(["FSH-2026-000001", "FSH-2026-000002"]);

    // El 1 de enero de 2027 en La Paz vuelve a empezar desde 1.
    const tercero = await builderCompleto(20);
    entorno.avanzar(15 * 24 * 3_600_000);
    expect((await emitir(tercero)).cuerpo.id).toBe("FSH-2027-000001");
  });

  it("el año es el de La Paz: el 31 de diciembre a las 23:00 todavía es 2026", async () => {
    const tarde = await builderCompleto(20);
    // 17 dic 12:00 UTC + 14 días y 15 h = 1 ene 03:00 UTC = 31 dic 23:00 en La Paz.
    entorno.avanzar((14 * 24 + 15) * 3_600_000);
    expect((await emitir(tarde)).cuerpo.id).toBe("FSH-2026-000001");
  });
});

describe("CP-J-01: verificar un certificado", () => {
  it("cualquiera, sin entrar, ve que es válido sin datos privados", async () => {
    await sesiones(db(), datos.inscripcion, datos.profesional.id, CINCO);
    const { enlace } = (await emitir()).cuerpo;
    const respuesta = await verificar("FSH-2026-000001", codigoDe(enlace));
    expect(respuesta.estado).toBe(200);
    expect(respuesta.cuerpo).toEqual({
      estado: "valido",
      id: "FSH-2026-000001",
      nombre: "Builder Ejemplo",
      habilidad: "Módulo de ejemplo",
      capa: "runtime",
      fecha: "2026-12-17",
      emisor: "Full Stack Human",
    });
    expect(respuesta.cabeceras.get("x-robots-tag")).toBe("noindex");
    expect(respuesta.cabeceras.get("cache-control")).toBe("no-store");
  });
});

describe("CP-J-02: certificado falso", () => {
  it("un ID inventado, un código cambiado o sin código responden igual: no existe", async () => {
    await sesiones(db(), datos.inscripcion, datos.profesional.id, CINCO);
    const { enlace } = (await emitir()).cuerpo;
    const codigo = codigoDe(enlace);
    const otroCodigo = `${codigo.slice(0, -1)}${codigo.endsWith("0") ? "1" : "0"}`;
    const respuestas = await Promise.all([
      verificar("FSH-2026-000002", codigo),
      verificar("FSH-2026-000001", otroCodigo),
      verificar("FSH-2026-000001"),
      verificar("FSH-2026-000001", ""),
      verificar("no-es-un-id", codigo),
      verificar("FSH-2026-000000", codigo),
      // Más grande que lo que cabe en la columna.
      verificar("FSH-2026-9999999999", codigo),
    ]);
    for (const respuesta of respuestas) {
      expect(respuesta.estado).toBe(404);
      expect(respuesta.cuerpo).toEqual(respuestas[0].cuerpo);
    }
    expect(respuestas[0].cuerpo.error.mensaje).toBe(
      "No existe un certificado con este ID.",
    );
  });

  it("una cuenta borrada deja sus certificados sin validez", async () => {
    await sesiones(db(), datos.inscripcion, datos.profesional.id, CINCO);
    const { enlace } = (await emitir()).cuerpo;
    await db().consultar("update personas set borrada_en = $2 where id = $1", [
      datos.builder.id,
      new Date("2026-12-18T00:00:00Z"),
    ]);
    expect((await verificar("FSH-2026-000001", codigoDe(enlace))).estado).toBe(
      404,
    );
  });
});

describe("CP-K-03: nombre en un certificado ya emitido", () => {
  it("cambiar el nombre del perfil no cambia el certificado; la respuesta pública solo trae lo permitido", async () => {
    await sesiones(db(), datos.inscripcion, datos.profesional.id, CINCO);
    const { enlace } = (await emitir()).cuerpo;
    await db().consultar("update personas set nombre = $2 where id = $1", [
      datos.builder.id,
      "Nombre Nuevo",
    ]);
    const publico = (await verificar("FSH-2026-000001", codigoDe(enlace)))
      .cuerpo;
    expect(publico.nombre).toBe("Builder Ejemplo");
    expect(Object.keys(publico).sort()).toEqual([
      "capa",
      "emisor",
      "estado",
      "fecha",
      "habilidad",
      "id",
      "nombre",
    ]);
    const texto = JSON.stringify(publico);
    expect(texto).not.toContain(datos.builder.correo!);
    expect(texto).not.toContain(datos.builder.id);
    expect(texto).not.toContain(codigoDe(enlace));
    const [propio] = (await builder.pedir("GET", "/api/certificados")).cuerpo;
    expect(propio.nombre).toBe("Builder Ejemplo");
  });
});

describe("anular un certificado", () => {
  const anular = (id: string, cuerpo: unknown, quien = entorno.como(ADMIN)) =>
    quien.pedir(
      "POST",
      `/api/admin/certificados/${encodeURIComponent(id)}/anular`,
      cuerpo,
    );

  let codigo: string;
  beforeEach(async () => {
    await sesiones(db(), datos.inscripcion, datos.profesional.id, CINCO);
    codigo = codigoDe((await emitir()).cuerpo.enlace);
  });

  it("con motivo: la página pública dice que ya no es válido, sin el nombre", async () => {
    const respuesta = await anular("FSH-2026-000001", {
      motivo: "Emitido por error",
    });
    expect(respuesta.estado).toBe(200);
    expect(respuesta.cuerpo).toMatchObject({
      id: "FSH-2026-000001",
      anulado: true,
    });
    const publico = await verificar("FSH-2026-000001", codigo);
    expect(publico.estado).toBe(200);
    expect(publico.cuerpo).toEqual({
      estado: "anulado",
      id: "FSH-2026-000001",
    });
    const [propio] = (await builder.pedir("GET", "/api/certificados")).cuerpo;
    expect(propio.anulado).toBe(true);
    // Volver a pedirlo no lo emite de nuevo.
    expect((await emitir()).cuerpo).toMatchObject({
      id: "FSH-2026-000001",
      anulado: true,
    });
  });

  it("queda en el historial y avisa al builder con el motivo", async () => {
    await anular("FSH-2026-000001", { motivo: "  Emitido por error  " });
    const cambios = await db().consultar(
      "select quien, rol, accion, objeto, antes, despues from cambios where accion = 'certificado.anular'",
    );
    expect(cambios).toEqual([
      {
        quien: "a-1",
        rol: "administracion",
        accion: "certificado.anular",
        objeto: "certificados/FSH-2026-000001",
        antes: { estado: "valido" },
        despues: { estado: "anulado" },
      },
    ]);
    const avisos = await db().consultar(
      "select persona_id, tipo, datos from avisos",
    );
    expect(avisos).toEqual([
      {
        persona_id: datos.builder.id,
        tipo: "certificado_anulado",
        datos: {
          certificado: "FSH-2026-000001",
          modulo: "Módulo de ejemplo",
          motivo: "Emitido por error",
        },
      },
    ]);
  });

  it("a una cuenta borrada no le deja aviso", async () => {
    await db().consultar("update personas set borrada_en = $2 where id = $1", [
      datos.builder.id,
      new Date("2026-12-17T10:00:00Z"),
    ]);
    const respuesta = await anular("FSH-2026-000001", {
      motivo: "Emitido por error",
    });
    expect(respuesta.estado).toBe(200);
    expect(await db().consultar("select id from avisos")).toEqual([]);
  });

  it("no se deshace ni se anula dos veces", async () => {
    await anular("FSH-2026-000001", { motivo: "Emitido por error" });
    const otra = await anular("FSH-2026-000001", { motivo: "Otra vez" });
    expect(otra.estado).toBe(409);
    const [fila] = await db().consultar<{ motivo: string }>(
      "select motivo from certificados",
    );
    expect(fila.motivo).toBe("Emitido por error");
    expect(await db().consultar("select id from avisos")).toHaveLength(1);
  });

  it("pide el motivo y solo administración puede anular", async () => {
    expect((await anular("FSH-2026-000001", {})).estado).toBe(422);
    expect((await anular("FSH-2026-000001", { motivo: "   " })).estado).toBe(
      422,
    );
    expect(
      (await anular("FSH-2026-000001", { motivo: "x".repeat(501) })).estado,
    ).toBe(422);
    expect(
      (await anular("FSH-2026-000001", { motivo: "Error" }, builder)).estado,
    ).toBe(403);
    expect(
      (
        await anular(
          "FSH-2026-000001",
          { motivo: "Error" },
          entorno.como({ ...ADMIN, rol: "profesional", profesionalId: "p" }),
        )
      ).estado,
    ).toBe(403);
    expect((await anular("FSH-2026-000009", { motivo: "Error" })).estado).toBe(
      404,
    );
    expect((await anular("cualquiera", { motivo: "Error" })).estado).toBe(404);
    expect(
      (await anular("FSH-2026-9999999999", { motivo: "Error" })).estado,
    ).toBe(404);
    const publico = await verificar("FSH-2026-000001", codigo);
    expect(publico.cuerpo.estado).toBe("valido");
  });
});
