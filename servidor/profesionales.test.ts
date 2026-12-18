/**
 * Alta y baja de profesionales. La pantalla está en
 * `src/admin/paginas/profesionales.test.tsx`.
 */
import { describe, expect, it, onTestFinished } from "vitest";
import { crearEntorno, type Entorno } from "../pruebas/entorno.ts";
import {
  crearInscripcion,
  crearModuloPublicado,
  crearPago,
  crearPersona,
  crearProfesional,
  crearSesion,
} from "../pruebas/semillas.ts";
import { rolDe } from "./comun/identidad.ts";
import type { Identidad } from "./comun/tipos.ts";
import type { Persona, Profesional } from "./comun/tablas.ts";

const ADMIN: Identidad = {
  id: "00000000-0000-4000-8000-0000000000a1",
  correo: "admin@ejemplo.com",
  rol: "administracion",
};

/** PNG de 1×1 para completar el perfil. */
const PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

const DATOS = {
  nombre: "Profesional 1",
  biografia: "Acompaño a builders en sesiones individuales.",
  idiomas: ["Español"],
  foto: { nombre: "foto.jpg", contenido: PNG },
};

/** Lunes 21 de diciembre de 2026, 10:00 en La Paz. */
const LUNES_10 = "2026-12-21T14:00:00.000Z";

const identidadBuilder = (persona: Persona): Identidad => ({
  id: persona.id,
  correo: persona.correo ?? "builder@ejemplo.com",
  rol: "builder",
});

const identidadProfesional = (profesional: Profesional): Identidad => ({
  id: profesional.persona_id ?? "",
  correo: profesional.correo,
  rol: "profesional",
  profesionalId: profesional.id,
});

async function preparar() {
  const entorno = await crearEntorno({ identidad: ADMIN });
  onTestFinished(() => entorno.cerrar());
  const db = entorno.contexto.db;
  return { entorno, db };
}

describe("alta de profesionales", () => {
  it("rechaza un correo mal formado, repetido o de administración, y reactivar a quien está de baja la deja invitada", async () => {
    const { entorno, db } = await preparar();
    await crearProfesional(db, {
      correo: "profesional1@ejemplo.com",
      nombre: "Profesional 1",
    });
    await db.consultar(
      "insert into administradores (correo, agregado_en) values ($1, $2)",
      ["admin.otra@ejemplo.com", new Date("2026-12-17T12:00:00Z")],
    );

    const mal = await entorno.pedir("POST", "/api/admin/profesionales", {
      correo: "nueva@ejemplo",
    });
    expect(mal.estado).toBe(422);
    expect(mal.cuerpo.error.mensaje).toBe(
      "Revisa el correo: le falta una parte, como «.com».",
    );

    const repetido = await entorno.pedir("POST", "/api/admin/profesionales", {
      correo: "  PROFESIONAL1@ejemplo.com ",
    });
    expect(repetido.estado).toBe(422);
    expect(repetido.cuerpo.error.mensaje).toBe(
      "Este correo ya está registrado como profesional.",
    );

    const administracion = await entorno.pedir(
      "POST",
      "/api/admin/profesionales",
      { correo: "Admin.Otra@ejemplo.com" },
    );
    expect(administracion.estado).toBe(422);
    expect(administracion.cuerpo.error.mensaje).toBe(
      "Este correo ya es de administración.",
    );

    const [{ n: antes }] = await db.consultar<{ n: number }>(
      "select count(*)::int as n from profesionales",
    );
    expect(antes).toBe(1);

    entorno.avanzar(1000);
    const alta = await entorno.pedir("POST", "/api/admin/profesionales", {
      correo: "Nueva@Ejemplo.com",
    });
    expect(alta.estado).toBe(200);
    expect(alta.cuerpo).toMatchObject({
      correo: "nueva@ejemplo.com",
      nombre: null,
      estado: "invitada",
    });

    const cuenta = {
      id: crypto.randomUUID(),
      correo: "nueva@ejemplo.com",
    };
    const identidad = await rolDe(db, cuenta);
    expect(identidad).toMatchObject({
      rol: "profesional",
      profesionalId: alta.cuerpo.id,
    });
    const panel = await entorno
      .como(identidad)
      .pedir("GET", "/api/profesional/perfil");
    expect(panel.estado).toBe(200);
    expect(panel.cuerpo.estado).toBe("invitada");

    entorno.avanzar(1000);
    const completa = await entorno
      .como(identidad)
      .pedir("PUT", "/api/profesional/perfil", DATOS);
    expect(completa.estado).toBe(200);
    expect(completa.cuerpo.estado).toBe("activa");
    expect(await estadoTras(db, alta.cuerpo.id)).toBe("activa");

    entorno.avanzar(1000);
    const baja = await entorno.pedir(
      "POST",
      `/api/admin/profesionales/${alta.cuerpo.id}/baja`,
    );
    expect(baja.estado).toBe(204);
    expect(await rolDe(db, cuenta)).toMatchObject({ rol: "builder" });

    entorno.avanzar(1000);
    const otraVez = await entorno.pedir("POST", "/api/admin/profesionales", {
      correo: "nueva@ejemplo.com",
    });
    expect(otraVez.estado).toBe(200);
    expect(otraVez.cuerpo).toMatchObject({
      id: alta.cuerpo.id,
      estado: "invitada",
    });
    const [{ n: despues }] = await db.consultar<{ n: number }>(
      "select count(*)::int as n from profesionales",
    );
    expect(despues).toBe(2);

    entorno.avanzar(1000);
    const deNuevo = await entorno
      .como(await rolDe(db, cuenta))
      .pedir("PUT", "/api/profesional/perfil", DATOS);
    expect(deNuevo.estado).toBe(200);
    expect(deNuevo.cuerpo.estado).toBe("activa");

    const mensajes = await db.consultar<{ tipo: string }>(
      "select tipo from mensajes_salida order by creado_en",
    );
    expect(mensajes.map((m) => m.tipo)).toEqual([
      "profesional_activa",
      "profesional_baja",
      "profesional_activa",
    ]);

    const cambios = await db.consultar<{
      accion: string;
      antes: unknown;
      despues: unknown;
    }>("select accion, antes, despues from cambios order by en");
    expect(cambios.map((c) => c.accion)).toEqual([
      "profesional.invitar",
      "perfil.completar",
      "profesional.baja",
      "profesional.reactivar",
      "perfil.completar",
    ]);
    expect(JSON.stringify(cambios)).not.toContain("@");
  });
});

async function estadoTras(
  db: Entorno["contexto"]["db"],
  id: string,
) {
  const [fila] = await db.consultar<{ estado: string }>(
    "select estado from profesionales where id = $1",
    [id],
  );
  return fila.estado;
}

describe("baja de profesionales", () => {
  it("quita el acceso, cierra los horarios, saca el catálogo y conserva el historial", async () => {
    const { entorno, db } = await preparar();
    const profesional = await crearProfesional(db, { nombre: "Profesional 1" });
    const version = await crearModuloPublicado(db, profesional.id);
    const builder = await crearPersona(db);
    const inscripcion = await crearInscripcion(db, builder.id, version.id);
    const hecha = await crearSesion(db, inscripcion, profesional.id, {
      estado: "confirmada",
      inicia_en: new Date("2026-12-10T14:00:00Z"),
    });
    await db.consultar(
      "insert into casillas (profesional_id, inicia_en) values ($1, $2)",
      [profesional.id, new Date(LUNES_10)],
    );

    const respuesta = await entorno.pedir(
      "POST",
      `/api/admin/profesionales/${profesional.id}/baja`,
    );
    expect(respuesta.estado).toBe(204);
    expect(await estadoTras(db, profesional.id)).toBe("baja");

    const [{ casillas }] = await db.consultar<{ casillas: number }>(
      "select count(*)::int as casillas from casillas where profesional_id = $1",
      [profesional.id],
    );
    expect(casillas).toBe(0);

    const catalogo = await entorno.como(null).pedir("GET", "/api/catalogo");
    expect(catalogo.cuerpo).toEqual([]);

    const [sesion] = await db.consultar<{ id: string; estado: string }>(
      "select id, estado from sesiones where id = $1",
      [hecha.id],
    );
    expect(sesion).toEqual({ id: hecha.id, estado: "confirmada" });

    const [mensaje] = await db.consultar<{ tipo: string; datos: unknown }>(
      "select tipo, datos from mensajes_salida",
    );
    expect(mensaje).toEqual({
      tipo: "profesional_baja",
      datos: { tipo: "profesional_baja", profesional: profesional.id },
    });

    expect(
      await rolDe(db, {
        id: profesional.persona_id!,
        correo: profesional.correo,
      }),
    ).toMatchObject({ rol: "builder" });
    const panel = await entorno
      .como(identidadProfesional(profesional))
      .pedir("GET", "/api/profesional/perfil");
    expect(panel.estado).toBe(403);

    const reserva = await entorno
      .como(identidadBuilder(builder))
      .pedir("POST", "/api/reservas", {
        moduloId: version.modulo_id,
        iniciaEn: LUNES_10,
      });
    expect(reserva.estado).toBe(409);
    expect(reserva.cuerpo.error.codigo).toBe("profesional_baja");
  });

  it("con sesiones pagadas que aún no ocurren no da de baja y dice cuáles", async () => {
    const { entorno, db } = await preparar();
    const profesional = await crearProfesional(db, { nombre: "Profesional 1" });
    const version = await crearModuloPublicado(db, profesional.id);
    const builder = await crearPersona(db, { nombre: "Builder Ejemplo" });
    const inscripcion = await crearInscripcion(db, builder.id, version.id);
    const sesion = await crearSesion(db, inscripcion, profesional.id, {
      numero: 3,
      inicia_en: new Date(LUNES_10),
    });
    await crearPago(db, sesion);

    const respuesta = await entorno.pedir(
      "POST",
      `/api/admin/profesionales/${profesional.id}/baja`,
    );
    expect(respuesta.estado).toBe(409);
    expect(respuesta.cuerpo.error.codigo).toBe("sesiones_pendientes");
    expect(respuesta.cuerpo.error.mensaje).toBe(
      "Todavía tiene sesiones pagadas.",
    );
    expect(respuesta.cuerpo.error.sesiones).toEqual([
      expect.objectContaining({
        id: sesion.id,
        builder: "Builder Ejemplo",
        numero: 3,
        total: 5,
        iniciaEn: LUNES_10,
      }),
    ]);
    expect(respuesta.cuerpo.error.sesiones[0].cuando).toContain("10:00");
    expect(await estadoTras(db, profesional.id)).toBe("activa");
    const [{ n }] = await db.consultar<{ n: number }>(
      "select count(*)::int as n from mensajes_salida",
    );
    expect(n).toBe(0);
  });

  it("una reserva que entra durante la baja: o se hace la baja o la reserva, nunca las dos", async () => {
    const { entorno, db } = await preparar();
    const profesional = await crearProfesional(db);
    const version = await crearModuloPublicado(db, profesional.id);
    const prof = entorno.como(identidadProfesional(profesional));
    const admin = entorno.como(ADMIN);

    for (const horaLocal of [10, 11, 12, 13, 14]) {
      const hora = new Date(Date.parse("2026-12-21T14:00:00.000Z"));
      hora.setUTCHours(14 + (horaLocal - 10));
      const iniciaEn = hora.toISOString();

      await db.consultar(
        `update sesiones set estado = 'cancelada'
         where profesional_id = $1 and estado = 'retenida'`,
        [profesional.id],
      );
      await db.consultar(
        `update profesionales set estado = 'activa', baja_en = null where id = $1`,
        [profesional.id],
      );
      expect(
        (await prof.pedir("PUT", "/api/profesional/casillas", {
          iniciaEn,
          abierta: true,
        })).estado,
      ).toBe(200);

      const alumno = await crearPersona(db);
      const [baja, reserva] = await Promise.all([
        admin.pedir("POST", `/api/admin/profesionales/${profesional.id}/baja`),
        entorno.como(identidadBuilder(alumno)).pedir("POST", "/api/reservas", {
          moduloId: version.modulo_id,
          iniciaEn,
        }),
      ]);

      const detalle = `${iniciaEn}: baja ${baja.estado}, reserva ${reserva.estado}`;
      const exitos = [baja.estado, reserva.estado].filter(
        (estado) => estado < 300,
      );
      expect(exitos, detalle).toHaveLength(1);
      // La que no se hizo chocó con la otra: no es una ruta que falte.
      const perdedora = baja.estado < 300 ? reserva.estado : baja.estado;
      expect(perdedora, detalle).toBe(409);

      const estado = await estadoTras(db, profesional.id);
      const [{ sesiones }] = await db.consultar<{ sesiones: number }>(
        `select count(*)::int as sesiones from sesiones
         where profesional_id = $1 and inicia_en = $2
           and estado in ('retenida', 'reservada')`,
        [profesional.id, hora],
      );
      if (reserva.estado < 300) {
        expect(estado).not.toBe("baja");
        expect(sesiones).toBe(1);
      } else {
        expect(estado).toBe("baja");
        expect(sesiones).toBe(0);
      }
    }
  });
});
