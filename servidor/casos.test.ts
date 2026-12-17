// Abrir, congelar y resolver un reporte, con las migraciones reales.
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
import { partes } from "../src/dominio/pagos.ts";
import { trabajos as trabajosSesiones } from "./confirmacion.ts";
import type { Aviso, Cambio, Liberacion, Pago, Sesion } from "./comun/tablas.ts";
import type { Identidad } from "./comun/tipos.ts";

const HORA = 60 * 60 * 1000;
const SEMANA = 7 * 24 * HORA;
/** Lunes 21 de diciembre, 10:00 en La Paz. */
const LUNES = new Date("2026-12-21T14:00:00Z");
const mas = (fecha: Date, ms: number) => new Date(fecha.getTime() + ms);
const NOTA = "Nota privada del builder";

interface Opciones {
  modalidad?: "sesion" | "completo";
  agendadas?: number;
  totalModulo?: number;
  /** Sesiones del módulo. Por defecto, cinco. */
  sesionesModulo?: number;
}

async function escenario({
  modalidad = "sesion",
  agendadas = 1,
  totalModulo = 75_000,
  sesionesModulo = 5,
}: Opciones = {}) {
  const entorno = await crearEntorno({ ahora: "2026-12-21T13:00:00.000Z" });
  const { db, pasarela } = entorno.contexto;
  const profesional = await crearProfesional(db);
  const version = await crearModuloPublicado(db, profesional.id, {
    sesiones: sesionesModulo,
  });
  const builder = await crearPersona(db);
  const inscripcion = await crearInscripcion(db, builder.id, version.id, {
    modalidad,
  });
  const sesiones: Sesion[] = [];
  for (let n = 1; n <= agendadas; n++) {
    sesiones.push(
      await crearSesion(db, inscripcion, profesional.id, {
        numero: n,
        inicia_en: mas(LUNES, (n - 1) * SEMANA),
      }),
    );
  }
  const pagos: Pago[] = [];
  if (modalidad === "sesion") {
    for (const sesion of sesiones) pagos.push(await crearPago(db, sesion));
  } else {
    pagos.push(
      await crearPago(db, sesiones[0], {
        alcance: "completo",
        sesion_id: null,
        monto: totalModulo,
      }),
    );
  }

  const comoBuilder: Identidad = {
    id: builder.id,
    correo: builder.correo!,
    rol: "builder",
  };
  const comoProfesional: Identidad = {
    id: profesional.persona_id!,
    correo: profesional.correo,
    rol: "profesional",
    profesionalId: profesional.id,
  };
  const administracion: Identidad = {
    id: "00000000-0000-4000-8000-000000000001",
    correo: "administracion@ejemplo.com",
    rol: "administracion",
  };
  const suyo = entorno.como(comoBuilder);
  const suya = entorno.como(comoProfesional);
  const admin = entorno.como(administracion);

  const irA = (fecha: Date) =>
    entorno.avanzar(fecha.getTime() - entorno.contexto.reloj().getTime());
  const correr = async (nombre: string) => {
    const trabajo = trabajosSesiones.find((t) => t.nombre === nombre);
    if (!trabajo) throw new Error(`No existe el trabajo ${nombre}`);
    await trabajo.ejecutar(entorno.contexto);
  };
  const pago = async (id = pagos[0].id) =>
    (await db.consultar<Pago>("select * from pagos where id = $1", [id]))[0];
  const leer = async (id: string) =>
    (await db.consultar<Sesion>("select * from sesiones where id = $1", [id]))[0];
  const liberaciones = () =>
    db.consultar<Liberacion>("select * from liberaciones order by creada_en");
  const avisos = () =>
    db.consultar<Aviso>(
      "select * from avisos where tipo = 'respuesta_reporte' order by clave",
    );
  const cambios = (accion: string) =>
    db.consultar<Cambio>("select * from cambios where accion = $1", [accion]);
  const movimientos = (tipo: "liberar" | "devolver") =>
    pasarela.operaciones.filter((o) => o.tipo === tipo);

  const iniciar = async (s: Sesion) => {
    irA(s.inicia_en);
    const respuesta = await suya.pedir("POST", `/api/sesiones/${s.id}/iniciar`);
    expect(respuesta.estado).toBe(200);
  };

  const abrir = (s: Sesion, quien: Entorno = suyo) =>
    quien.pedir("POST", "/api/casos", {
      sesionId: s.id,
      motivo: "falla_tecnica",
      comentario: NOTA,
    });

  const resolver = (
    casoId: string,
    decision: "liberar" | "devolver" | "reprogramar",
    quien: Entorno = admin,
  ) =>
    quien.pedir("POST", `/api/admin/casos/${casoId}/resolver`, {
      decision,
      motivo: "Revisamos lo que pasó en la sesión.",
    });

  return {
    entorno,
    db,
    pasarela,
    profesional,
    builder,
    sesiones,
    pagos,
    suyo,
    suya,
    admin,
    irA,
    correr,
    pago,
    leer,
    liberaciones,
    avisos,
    cambios,
    movimientos,
    iniciar,
    abrir,
    resolver,
  };
}

describe("CP-I-01 · abrir una disputa", () => {
  it("congela el pago de la sesión y el equipo lo ve en su panel", async () => {
    const e = await escenario();
    const [sesion] = e.sesiones;
    const abierto = await e.abrir(sesion);
    expect(abierto.estado).toBe(200);
    expect(abierto.cuerpo).toMatchObject({
      sesionId: sesion.id,
      motivo: "falla_tecnica",
      comentario: NOTA,
      estado: "abierto",
      pagoEstado: "congelado",
    });
    expect((await e.pago()).estado).toBe("congelado");

    const panel = await e.admin.pedir("GET", "/api/admin/casos");
    expect(panel.estado).toBe(200);
    expect(panel.cuerpo.casos).toEqual([
      expect.objectContaining({
        id: abierto.cuerpo.id,
        sesionId: sesion.id,
        motivo: "falla_tecnica",
        comentario: NOTA,
        estado: "abierto",
        pagoEstado: "congelado",
      }),
    ]);

    const visto = await e.suyo.pedir("GET", `/api/casos/${abierto.cuerpo.id}`);
    expect(visto.estado).toBe(200);
    expect(visto.cuerpo).toMatchObject({
      id: abierto.cuerpo.id,
      comentario: NOTA,
      pagoEstado: "congelado",
    });
  });

  it("solo hay un reporte abierto por sesión, de quien la tomó y con un motivo de la lista", async () => {
    const e = await escenario();
    const [sesion] = e.sesiones;
    expect((await e.abrir(sesion)).estado).toBe(200);
    const segundo = await e.abrir(sesion);
    expect(segundo.estado).toBe(409);
    const casos = await e.db.consultar("select id from casos");
    expect(casos).toHaveLength(1);
    expect((await e.pago()).estado).toBe("congelado");

    const ajeno = await e.suya.pedir("POST", "/api/casos", {
      sesionId: sesion.id,
      motivo: "otro",
    });
    expect(ajeno.estado).toBe(403);

    const otroBuilder = e.entorno.como({
      id: crypto.randomUUID(),
      correo: "otro@ejemplo.com",
      rol: "builder",
    });
    expect((await e.abrir(sesion, otroBuilder)).estado).toBe(404);

    const fresco = await escenario();
    const sinMotivo = await fresco.suyo.pedir("POST", "/api/casos", {
      sesionId: fresco.sesiones[0].id,
      motivo: "no_existe",
    });
    expect(sinMotivo.estado).toBe(422);
    expect((await fresco.pago()).estado).toBe("protegido");
  });
});

describe("CP-N-01 · resolver una disputa", () => {
  it("liberar entrega el dinero de esa sesión a la profesional y avisa a las dos", async () => {
    const e = await escenario();
    const [sesion] = e.sesiones;
    await e.iniciar(sesion);
    const abierto = await e.abrir(sesion);
    const resuelto = await e.resolver(abierto.cuerpo.id, "liberar");

    expect(resuelto.estado).toBe(200);
    expect(resuelto.cuerpo).toMatchObject({
      decision: "liberar",
      estado: "cerrado",
      pagoEstado: "liberado",
      sesionEstado: "iniciada",
    });
    expect((await e.pago()).estado).toBe("liberado");
    expect((await e.leer(sesion.id)).estado).toBe("iniciada");
    expect(e.movimientos("liberar")).toEqual([
      expect.objectContaining({ monto: 15_000, moneda: "BOB", estado: "hecha" }),
    ]);
    expect(e.movimientos("devolver")).toEqual([]);
    const [liberacion] = await e.liberaciones();
    expect(liberacion).toMatchObject({
      sesion_id: sesion.id,
      monto: 15_000,
      motivo: "liberar:1",
      estado: "liberada",
    });
    await expect(avisoALasDos(e, sesion.id)).resolves.toBeUndefined();
    const [cambio] = await e.cambios("caso.resolver");
    expect(cambio.despues).toMatchObject({ decision: "liberar" });
    expect(JSON.stringify(cambio)).not.toContain(NOTA);

    const otra = await e.resolver(abierto.cuerpo.id, "devolver");
    expect(otra.estado).toBe(409);
    expect(e.movimientos("liberar")).toHaveLength(1);
    expect(e.movimientos("devolver")).toHaveLength(0);
  });

  it("devolver regresa el pago al builder y la sesión no sigue su curso", async () => {
    const e = await escenario();
    const [sesion] = e.sesiones;
    await e.iniciar(sesion);
    const abierto = await e.abrir(sesion);
    const resuelto = await e.resolver(abierto.cuerpo.id, "devolver");

    expect(resuelto.estado).toBe(200);
    expect(resuelto.cuerpo).toMatchObject({
      decision: "devolver",
      pagoEstado: "devuelto",
      sesionEstado: "cancelada",
    });
    expect((await e.pago()).estado).toBe("devuelto");
    expect((await e.leer(sesion.id)).estado).toBe("cancelada");
    expect(e.movimientos("devolver")).toEqual([
      expect.objectContaining({ monto: 15_000, moneda: "BOB", estado: "hecha" }),
    ]);
    expect(e.movimientos("liberar")).toEqual([]);
    const [liberacion] = await e.liberaciones();
    expect(liberacion).toMatchObject({
      monto: 15_000,
      motivo: "devolver:1",
      pago_profesional_bs: 0,
      estado: "liberada",
    });
    await expect(avisoALasDos(e, sesion.id)).resolves.toBeUndefined();
  });

  it("reprogramar deja el pago protegido y la sesión lista para otra fecha", async () => {
    const e = await escenario();
    const [sesion] = e.sesiones;
    await e.iniciar(sesion);
    const abierto = await e.abrir(sesion);
    const resuelto = await e.resolver(abierto.cuerpo.id, "reprogramar");

    expect(resuelto.estado).toBe(200);
    expect(resuelto.cuerpo).toMatchObject({
      decision: "reprogramar",
      pagoEstado: "protegido",
      sesionEstado: "no_iniciada",
    });
    expect((await e.pago()).estado).toBe("protegido");
    expect((await e.pago()).monto).toBe(15_000);
    expect((await e.leer(sesion.id)).estado).toBe("no_iniciada");
    expect(e.pasarela.operaciones).toEqual([]);
    expect(await e.liberaciones()).toEqual([]);
    const pagos = await e.db.consultar("select id from pagos");
    expect(pagos).toHaveLength(1);
    await expect(avisoALasDos(e, sesion.id)).resolves.toBeUndefined();

    const panel = await e.admin.pedir("GET", "/api/admin/casos");
    expect(panel.cuerpo.casos).toEqual([]);
  });

  it("la decisión exige un motivo y no se aplica si falta", async () => {
    const e = await escenario();
    const abierto = await e.abrir(e.sesiones[0]);
    const sinMotivo = await e.admin.pedir(
      "POST",
      `/api/admin/casos/${abierto.cuerpo.id}/resolver`,
      { decision: "liberar", motivo: "   " },
    );
    expect(sinMotivo.estado).toBe(422);
    expect((await e.pago()).estado).toBe("congelado");
    expect(e.pasarela.operaciones).toEqual([]);
  });

  it("la profesional no ve el comentario del builder", async () => {
    const e = await escenario();
    const abierto = await e.abrir(e.sesiones[0]);
    const comoProfesional = await e.suya.pedir(
      "GET",
      `/api/casos/${abierto.cuerpo.id}`,
    );
    expect(comoProfesional.estado).toBe(403);
    expect(JSON.stringify(comoProfesional.cuerpo)).not.toContain(NOTA);

    await e.resolver(abierto.cuerpo.id, "liberar");
    const avisos = await e.avisos();
    expect(avisos).toHaveLength(2);
    for (const aviso of avisos) {
      expect(JSON.stringify(aviso.datos)).not.toContain(NOTA);
      expect(aviso.datos).toMatchObject({ sesionId: e.sesiones[0].id });
    }
    const panel = await e.admin.pedir("GET", "/api/admin/casos");
    expect(JSON.stringify(panel.cuerpo)).not.toContain(NOTA);
  });
});

describe("el dinero se mueve una sola vez", () => {
  it("resolver dos veces a la vez mueve el dinero una vez", async () => {
    const e = await escenario();
    const [sesion] = e.sesiones;
    await e.iniciar(sesion);
    const abierto = await e.abrir(sesion);
    const id = abierto.cuerpo.id as string;
    const respuestas = await Promise.all([
      e.resolver(id, "liberar"),
      e.resolver(id, "liberar"),
    ]);
    expect(respuestas.map((r) => r.estado).sort()).toEqual([200, 409]);
    expect(e.movimientos("liberar")).toHaveLength(1);
    expect((await e.pago()).estado).toBe("liberado");
    expect(await e.liberaciones()).toHaveLength(1);
  });

  it("con el caso abierto, pasar 48 h no libera", async () => {
    const e = await escenario();
    const [sesion] = e.sesiones;
    await e.iniciar(sesion);
    expect((await e.abrir(sesion)).estado).toBe(200);
    e.irA(mas(LUNES, 48 * HORA));
    await e.correr("sesiones-sin-respuesta");
    await e.correr("sesiones-sin-respuesta");
    expect((await e.leer(sesion.id)).estado).toBe("iniciada");
    expect((await e.pago()).estado).toBe("congelado");
    expect(e.movimientos("liberar")).toEqual([]);
    expect(await e.liberaciones()).toEqual([]);
  });

  it("una devolución fallida se reintenta devolviendo, no pagando a la profesional", async () => {
    const e = await escenario();
    const abierto = await e.abrir(e.sesiones[0]);
    e.pasarela.programar("rechazada");
    const resuelto = await e.resolver(abierto.cuerpo.id, "devolver");
    expect(resuelto.estado).toBe(200);
    expect(e.movimientos("devolver")).toHaveLength(1);
    expect(e.movimientos("liberar")).toEqual([]);
    expect((await e.liberaciones())[0].estado).toBe("fallida");

    await e.correr("reintentar-liberaciones");
    expect(e.movimientos("devolver")).toHaveLength(1);
    expect(e.movimientos("liberar")).toEqual([]);
    expect((await e.liberaciones())[0].estado).toBe("fallida");
  });
});

describe("módulo completo", () => {
  it("solo congela la sesión reportada: el pago no pasa a congelado y las demás se liberan", async () => {
    const e = await escenario({
      modalidad: "completo",
      agendadas: 2,
      totalModulo: 75_000,
    });
    await e.iniciar(e.sesiones[0]);
    expect((await e.abrir(e.sesiones[0])).estado).toBe(200);
    expect((await e.pago()).estado).toBe("protegido");

    await e.iniciar(e.sesiones[1]);
    const confirmada = await e.suyo.pedir(
      "POST",
      `/api/sesiones/${e.sesiones[1].id}/confirmar`,
    );
    expect(confirmada.estado).toBe(200);
    expect(e.movimientos("liberar").map((o) => o.monto)).toEqual([15_000]);
    expect((await e.pago()).estado).toBe("parcial");
    expect((await e.leer(e.sesiones[0].id)).estado).toBe("iniciada");

    e.irA(mas(e.sesiones[0].inicia_en, 48 * HORA));
    await e.correr("sesiones-sin-respuesta");
    expect((await e.leer(e.sesiones[0].id)).estado).toBe("iniciada");
    expect(e.movimientos("liberar")).toHaveLength(1);
  });

  it("devolver una sesión guarda solo su parte, calculada con partes", async () => {
    const total = 10_001;
    const e = await escenario({
      modalidad: "completo",
      agendadas: 1,
      totalModulo: total,
    });
    await e.db.consultar("update sesiones set numero = 5 where id = $1", [
      e.sesiones[0].id,
    ]);
    const parte = partes({ centavos: total, moneda: "BOB" }, 5)[4].centavos;
    const abierto = await e.abrir(e.sesiones[0]);
    const resuelto = await e.resolver(abierto.cuerpo.id, "devolver");

    expect(resuelto.estado).toBe(200);
    expect(parte).toBe(2001);
    expect(e.movimientos("devolver")).toEqual([
      expect.objectContaining({ monto: parte, moneda: "BOB" }),
    ]);
    expect(e.movimientos("liberar")).toEqual([]);
    expect((await e.liberaciones())[0]).toMatchObject({
      monto: parte,
      motivo: "devolver:5",
      pago_profesional_bs: 0,
    });
    expect((await e.pago()).estado).toBe("protegido");
    expect((await e.pago()).monto).toBe(total);
  });

  it("si ya se liberó alguna sesión y no queda nada retenido, el pago queda liberado", async () => {
    const total = 10_001;
    const e = await escenario({
      modalidad: "completo",
      agendadas: 2,
      totalModulo: total,
      sesionesModulo: 2,
    });
    const [primera, segunda] = partes({ centavos: total, moneda: "BOB" }, 2);
    await e.iniciar(e.sesiones[0]);
    expect(
      (await e.suyo.pedir("POST", `/api/sesiones/${e.sesiones[0].id}/confirmar`))
        .estado,
    ).toBe(200);
    expect(e.movimientos("liberar")).toEqual([
      expect.objectContaining({ monto: primera.centavos }),
    ]);
    expect((await e.pago()).estado).toBe("parcial");

    const abierto = await e.abrir(e.sesiones[1]);
    expect((await e.pago()).estado).toBe("parcial");
    const resuelto = await e.resolver(abierto.cuerpo.id, "devolver");
    expect(resuelto.estado).toBe(200);
    expect(resuelto.cuerpo).toMatchObject({
      decision: "devolver",
      pagoEstado: "liberado",
    });
    expect((await e.pago()).estado).toBe("liberado");
    expect(e.movimientos("devolver")).toEqual([
      expect.objectContaining({ monto: segunda.centavos }),
    ]);
    const devolucion = (await e.liberaciones()).find((l) =>
      l.motivo.startsWith("devolver:"),
    );
    expect(devolucion).toMatchObject({
      monto: segunda.centavos,
      motivo: "devolver:2",
    });
  });
});

describe("otra revisión", () => {
  it("reabre el caso una vez si el dinero todavía no se movió", async () => {
    const e = await escenario();
    const [sesion] = e.sesiones;
    const abierto = await e.abrir(sesion);
    expect((await e.resolver(abierto.cuerpo.id, "reprogramar")).estado).toBe(
      200,
    );
    expect((await e.pago()).estado).toBe("protegido");

    const reabierto = await e.suyo.pedir(
      "POST",
      `/api/casos/${abierto.cuerpo.id}/revision`,
    );
    expect(reabierto.estado).toBe(200);
    expect(reabierto.cuerpo).toMatchObject({
      id: abierto.cuerpo.id,
      estado: "abierto",
      decision: null,
      pagoEstado: "congelado",
    });
    expect((await e.pago()).estado).toBe("congelado");
    const casos = await e.db.consultar("select id from casos");
    expect(casos).toHaveLength(1);
    expect(await e.cambios("caso.reabrir")).toHaveLength(1);

    const segunda = await e.suyo.pedir(
      "POST",
      `/api/casos/${abierto.cuerpo.id}/revision`,
    );
    expect(segunda.estado).toBe(409);
    expect((await e.resolver(abierto.cuerpo.id, "reprogramar")).estado).toBe(
      200,
    );
    const tercera = await e.suyo.pedir(
      "POST",
      `/api/casos/${abierto.cuerpo.id}/revision`,
    );
    expect(tercera.estado).toBe(409);
    expect((await e.pago()).estado).toBe("protegido");
    expect(e.pasarela.operaciones).toEqual([]);
  });

  it("no reabre si el dinero ya se movió", async () => {
    const e = await escenario();
    const abierto = await e.abrir(e.sesiones[0]);
    expect((await e.resolver(abierto.cuerpo.id, "liberar")).estado).toBe(200);
    const reabierto = await e.suyo.pedir(
      "POST",
      `/api/casos/${abierto.cuerpo.id}/revision`,
    );
    expect(reabierto.estado).toBe(409);
    expect((await e.pago()).estado).toBe("liberado");
    expect(e.movimientos("liberar")).toHaveLength(1);
  });
});

async function avisoALasDos(
  e: Awaited<ReturnType<typeof escenario>>,
  sesionId: string,
) {
  const avisos = await e.avisos();
  expect(avisos.map((a) => a.persona_id).sort()).toEqual(
    [e.builder.id, e.profesional.persona_id].sort(),
  );
  for (const aviso of avisos) {
    expect(aviso.datos).toMatchObject({ sesionId });
    expect(aviso.datos).not.toHaveProperty("comentario");
  }
}
