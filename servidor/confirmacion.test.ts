// Iniciar, confirmar, faltas y liberaciones, con las migraciones reales.
import { describe, expect, it } from "vitest";
import { crearEntorno, type Entorno } from "../pruebas/entorno.ts";
import {
  crearPago,
  crearPersona,
  crearProfesional,
  crearSesion,
  sembrar,
} from "../pruebas/semillas.ts";
import { avance } from "../src/dominio/certificados.ts";
import type {
  Aviso,
  Cambio,
  Inscripcion,
  Liberacion,
  Pago,
  Sesion,
} from "./comun/tablas.ts";
import type { Identidad } from "./comun/tipos.ts";
import { liberarRestante, liberarSesion, trabajos } from "./confirmacion.ts";

const SEGUNDO = 1000;
const MINUTO = 60 * SEGUNDO;
const HORA = 60 * MINUTO;
const SEMANA = 7 * 24 * HORA;
/** Lunes 21 de diciembre, 10:00 en La Paz. */
const LUNES = new Date("2026-12-21T14:00:00Z");
const mas = (fecha: Date, ms: number) => new Date(fecha.getTime() + ms);

interface Opciones {
  modalidad?: "sesion" | "completo";
  /** Sesiones ya agendadas, una por semana desde el lunes. */
  agendadas?: number;
  /** Total del pago del módulo completo, en centavos. */
  totalModulo?: number;
  /** Sin pago: la sesión no está pagada. */
  sinPago?: boolean;
}

async function escenario({
  modalidad = "sesion",
  agendadas = 1,
  totalModulo = 75_000,
  sinPago = false,
}: Opciones = {}) {
  const entorno = await crearEntorno({ ahora: "2026-12-21T13:00:00Z" });
  const { db, pasarela } = entorno.contexto;
  const { profesional, version, builder, inscripcion } = await sembrar(db);
  await db.consultar("update inscripciones set modalidad = $2 where id = $1", [
    inscripcion.id,
    modalidad,
  ]);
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
  if (!sinPago && modalidad === "sesion") {
    for (const sesion of sesiones) pagos.push(await crearPago(db, sesion));
  }
  if (!sinPago && modalidad === "completo") {
    pagos.push(
      await crearPago(db, sesiones[0], {
        alcance: "completo",
        sesion_id: null,
        monto: totalModulo,
      }),
    );
  }

  const comoProfesional: Identidad = {
    id: profesional.persona_id!,
    correo: profesional.correo,
    rol: "profesional",
    profesionalId: profesional.id,
  };
  const comoBuilder: Identidad = {
    id: builder.id,
    correo: builder.correo!,
    rol: "builder",
  };
  const suya = entorno.como(comoProfesional);
  const suyo = entorno.como(comoBuilder);

  const irA = (fecha: Date) =>
    entorno.avanzar(fecha.getTime() - entorno.contexto.reloj().getTime());
  const correr = async (nombre: string) => {
    const trabajo = trabajos.find((t) => t.nombre === nombre);
    if (!trabajo) throw new Error(`No existe el trabajo ${nombre}`);
    await trabajo.ejecutar(entorno.contexto);
  };
  const leer = async (id: string) =>
    (
      await db.consultar<Sesion>("select * from sesiones where id = $1", [id])
    )[0];
  const liberaciones = () =>
    db.consultar<Liberacion>("select * from liberaciones order by creada_en");
  const pago = async (id = pagos[0].id) =>
    (await db.consultar<Pago>("select * from pagos where id = $1", [id]))[0];
  const inscrita = async () =>
    (
      await db.consultar<Inscripcion>(
        "select * from inscripciones where id = $1",
        [inscripcion.id],
      )
    )[0];
  const avisos = (tipo: string) =>
    db.consultar<Aviso>("select * from avisos where tipo = $1", [tipo]);
  const liberadas = () =>
    pasarela.operaciones.filter((o) => o.tipo === "liberar");

  const iniciar = (s: Sesion, quien: Entorno = suya) =>
    quien.pedir("POST", `/api/sesiones/${s.id}/iniciar`);
  const falta = (s: Sesion, quien: Entorno = suya) =>
    quien.pedir("POST", `/api/sesiones/${s.id}/falta`);
  const confirmar = (s: Sesion, quien: Entorno = suyo) =>
    quien.pedir("POST", `/api/sesiones/${s.id}/confirmar`);

  /** Inicia la sesión a su hora. */
  const iniciada = async (s: Sesion) => {
    irA(s.inicia_en);
    expect((await iniciar(s)).estado).toBe(200);
  };

  return {
    entorno,
    db,
    pasarela,
    profesional,
    version,
    builder,
    inscripcion,
    sesiones,
    pagos,
    suya,
    suyo,
    irA,
    correr,
    leer,
    liberaciones,
    pago,
    inscrita,
    avisos,
    liberadas,
    iniciar,
    falta,
    confirmar,
    iniciada,
  };
}

async function abrirCaso(db: Entorno["contexto"]["db"], sesionId: string) {
  await db.consultar(
    `insert into casos (sesion_id, motivo, abierto_en) values ($1, 'falla_tecnica', $2)`,
    [sesionId, LUNES],
  );
}

describe("iniciar la sesión", () => {
  it("CP-M-24 · CP-H-06: la profesional la inicia y el builder ve a qué hora", async () => {
    const e = await escenario();
    const [sesion] = e.sesiones;
    e.irA(mas(LUNES, -4 * MINUTO));
    expect((await e.leer(sesion.id)).iniciada_en).toBeNull();
    expect(await e.avisos("confirmar_sesion")).toEqual([]);

    const respuesta = await e.iniciar(sesion);
    expect(respuesta.estado).toBe(200);
    expect(respuesta.cuerpo).toMatchObject({
      estado: "iniciada",
      iniciadaEn: "2026-12-21T13:56:00.000Z",
    });
    const [aviso] = await e.avisos("confirmar_sesion");
    expect(aviso).toMatchObject({
      persona_id: e.builder.id,
      datos: { sesionId: sesion.id, numero: 1, total: 5 },
    });
  });

  it("CP-M-25: solo de 5 minutos antes a 5 minutos después, ambos incluidos", async () => {
    // One database: four migrations do not fit in this test's 60s limit when
    // the suite runs in parallel. Each boundary uses its own session.
    const e = await escenario({ agendadas: 4 });
    const bordes = [
      [-5 * MINUTO - SEGUNDO, 422],
      [5 * MINUTO + SEGUNDO, 422],
      [-5 * MINUTO, 200],
      [5 * MINUTO, 200],
    ] as const;
    for (const [i, [desfase, estado]] of bordes.entries()) {
      const sesion = e.sesiones[i];
      e.irA(mas(sesion.inicia_en, desfase));
      const respuesta = await e.iniciar(sesion);
      expect(respuesta.estado).toBe(estado);
      if (estado === 422) {
        expect(respuesta.cuerpo.error.codigo).toBe("no_valido");
        expect((await e.leer(sesion.id)).estado).toBe("reservada");
      }
    }
  });

  it("CP-M-29: no se salta pasos ni se inicia dos veces", async () => {
    const e = await escenario();
    e.irA(LUNES);
    const inexistente = await e.suya.pedir(
      "POST",
      `/api/sesiones/${crypto.randomUUID()}/iniciar`,
    );
    expect(inexistente.estado).toBe(404);
    expect(
      (await e.suya.pedir("POST", "/api/sesiones/no-es-un-id/iniciar")).estado,
    ).toBe(404);
    // Sin iniciar no se completa.
    expect((await e.confirmar(e.sesiones[0])).estado).toBe(409);
    expect((await e.iniciar(e.sesiones[0])).estado).toBe(200);
    expect((await e.iniciar(e.sesiones[0])).estado).toBe(409);
  });

  it("otra profesional no puede iniciar la sesión, ni el builder", async () => {
    const e = await escenario();
    const otra = await crearProfesional(e.db);
    const comoOtra = e.entorno.como({
      id: otra.persona_id!,
      correo: otra.correo,
      rol: "profesional",
      profesionalId: otra.id,
    });
    e.irA(LUNES);
    expect((await e.iniciar(e.sesiones[0], comoOtra)).estado).toBe(404);
    expect((await e.iniciar(e.sesiones[0], e.suyo)).estado).toBe(403);
    expect((await e.falta(e.sesiones[0], comoOtra)).estado).toBe(404);
    expect((await e.leer(e.sesiones[0].id)).estado).toBe("reservada");
  });

  it("CP-H-09: una sesión sin pagar no se inicia ni se confirma", async () => {
    const e = await escenario({ sinPago: true });
    e.irA(LUNES);
    expect((await e.iniciar(e.sesiones[0])).estado).toBe(409);
    await e.db.consultar(
      "update sesiones set estado = 'iniciada', iniciada_en = $2 where id = $1",
      [e.sesiones[0].id, LUNES],
    );
    const respuesta = await e.confirmar(e.sesiones[0]);
    expect(respuesta.estado).toBe(409);
    expect((await e.leer(e.sesiones[0].id)).estado).toBe("iniciada");
    expect(await e.liberaciones()).toEqual([]);
  });
});

describe("confirmar", () => {
  it("CP-H-01 · CP-M-26: con las dos marcas, pasa a verde y se libera el pago", async () => {
    const e = await escenario();
    await e.iniciada(e.sesiones[0]);
    e.irA(mas(LUNES, 50 * MINUTO));
    const respuesta = await e.confirmar(e.sesiones[0]);
    expect(respuesta.estado).toBe(200);
    expect(respuesta.cuerpo).toMatchObject({
      estado: "confirmada",
      liberacion: "liberada",
    });
    expect(e.liberadas()).toEqual([
      expect.objectContaining({ monto: 15_000, moneda: "BOB" }),
    ]);
    expect((await e.pago()).estado).toBe("liberado");
    const [liberacion] = await e.liberaciones();
    expect(liberacion).toMatchObject({
      estado: "liberada",
      monto: 15_000,
      pago_profesional_bs: 10_000,
    });
    const cambios = await e.db.consultar<Cambio>(
      "select * from cambios where accion = 'sesion.confirmar'",
    );
    expect(cambios).toHaveLength(1);
    expect(JSON.stringify(cambios)).not.toContain(e.builder.correo!);
  });

  it("CP-H-12: antes de que la profesional la inicie no se confirma y el pago sigue retenido", async () => {
    const e = await escenario();
    e.irA(mas(LUNES, 30 * MINUTO));
    const respuesta = await e.confirmar(e.sesiones[0]);
    expect(respuesta.estado).toBe(409);
    expect(respuesta.cuerpo.error.mensaje).toBe(
      "Podrás confirmar cuando tu profesional inicie la sesión.",
    );
    expect((await e.pago()).estado).toBe("protegido");
    expect(e.liberadas()).toEqual([]);
  });

  it("otro builder no puede confirmar la sesión", async () => {
    const e = await escenario();
    await e.iniciada(e.sesiones[0]);
    const otro = await crearPersona(e.db);
    const comoOtro = e.entorno.como({
      id: otro.id,
      correo: otro.correo!,
      rol: "builder",
    });
    expect((await e.confirmar(e.sesiones[0], comoOtro)).estado).toBe(404);
    expect((await e.confirmar(e.sesiones[0], e.suya)).estado).toBe(403);
    expect((await e.leer(e.sesiones[0].id)).estado).toBe("iniciada");
  });

  it.each(["corte_antes", "corte_despues"] as const)(
    "CP-H-08: si la liberación falla (%s), al reintentar solo se repite la liberación",
    async (corte) => {
      const e = await escenario();
      await e.iniciada(e.sesiones[0]);
      e.pasarela.programar(corte);
      const primera = await e.confirmar(e.sesiones[0]);
      expect(primera.estado).toBe(200);
      expect(primera.cuerpo).toMatchObject({
        estado: "confirmada",
        liberacion: "fallida",
      });

      const segunda = await e.confirmar(e.sesiones[0]);
      expect(segunda.cuerpo).toMatchObject({
        estado: "confirmada",
        liberacion: "liberada",
      });
      expect(e.liberadas()).toHaveLength(1);
      expect(await e.liberaciones()).toHaveLength(1);
      const confirmaciones = await e.db.consultar(
        "select 1 from cambios where accion = 'sesion.confirmar'",
      );
      expect(confirmaciones).toHaveLength(1);
    },
  );

  it("una liberación fallida se reintenta sola y nunca se duplica", async () => {
    const e = await escenario();
    await e.iniciada(e.sesiones[0]);
    e.pasarela.programar("rechazada");
    await e.confirmar(e.sesiones[0]);
    expect((await e.liberaciones())[0].estado).toBe("fallida");
    await e.correr("reintentar-liberaciones");
    await e.correr("reintentar-liberaciones");
    const [liberacion] = await e.liberaciones();
    // La pasarela devuelve la misma operación rechazada para la misma clave.
    expect(liberacion.estado).toBe("fallida");
    expect(e.liberadas()).toHaveLength(1);
    expect(liberacion.intentos).toBe(3);
  });

  it("con pago por sesión, un reporte en otra sesión no deja retenido el pago liberado", async () => {
    const e = await escenario({ agendadas: 2 });
    await e.iniciada(e.sesiones[0]);
    await abrirCaso(e.db, e.sesiones[0].id);
    await e.iniciada(e.sesiones[1]);
    const respuesta = await e.confirmar(e.sesiones[1]);
    expect(respuesta.cuerpo.liberacion).toBe("liberada");
    expect((await e.pago(e.pagos[1].id)).estado).toBe("liberado");
    expect((await e.pago(e.pagos[0].id)).estado).toBe("protegido");
    expect((await e.liberaciones())[0].motivo).toBe("confirmada:2");
  });

  it("con el módulo completo, una disputa ya liberada no deja el pago en parcial", async () => {
    const e = await escenario({ modalidad: "completo", agendadas: 2 });
    await e.iniciada(e.sesiones[0]);
    await e.confirmar(e.sesiones[0]);
    await abrirCaso(e.db, e.sesiones[0].id);
    await e.db.consultar("update inscripciones set faltas = 1 where id = $1", [
      e.inscripcion.id,
    ]);
    await e.iniciada(e.sesiones[1]);
    e.irA(mas(e.sesiones[1].inicia_en, 15 * MINUTO));
    await e.falta(e.sesiones[1]);
    expect(e.liberadas().map((o) => o.monto)).toEqual([15_000, 60_000]);
    expect((await e.pago()).estado).toBe("liberado");
  });

  it("una sesión con reporte abierto no se confirma ni se libera", async () => {
    const e = await escenario();
    await e.iniciada(e.sesiones[0]);
    await abrirCaso(e.db, e.sesiones[0].id);
    const respuesta = await e.confirmar(e.sesiones[0]);
    expect(respuesta.estado).toBe(409);
    e.irA(mas(LUNES, 49 * HORA));
    await e.correr("sesiones-sin-respuesta");
    expect((await e.leer(e.sesiones[0].id)).estado).toBe("iniciada");
    expect(await liberarSesion(e.entorno.contexto, e.sesiones[0].id)).toEqual(
      [],
    );
    expect(e.liberadas()).toEqual([]);
    expect((await e.pago()).estado).toBe("protegido");
  });

  it("confirmar y vencer a la vez libera una sola vez", async () => {
    const e = await escenario();
    await e.iniciada(e.sesiones[0]);
    e.irA(mas(LUNES, 48 * HORA - SEGUNDO));
    await Promise.all([
      e.confirmar(e.sesiones[0]),
      e.correr("sesiones-sin-respuesta"),
      e.confirmar(e.sesiones[0]),
      e.correr("sesiones-sin-respuesta"),
    ]);
    e.irA(mas(LUNES, 48 * HORA));
    await e.correr("sesiones-sin-respuesta");
    expect((await e.leer(e.sesiones[0].id)).estado).toBe("confirmada");
    expect(await e.liberaciones()).toHaveLength(1);
    expect(e.liberadas()).toHaveLength(1);
    expect((await e.pago()).estado).toBe("liberado");
  });
});

describe("48 h sin respuesta", () => {
  it("CP-H-02 · CP-M-30: a las 48 h del inicio se libera sola y queda en rojo", async () => {
    const e = await escenario();
    await e.iniciada(e.sesiones[0]);
    const [aviso] = await e.avisos("liberacion_proxima");
    expect(aviso.datos).toEqual({
      sesionId: e.sesiones[0].id,
      iniciaEn: "2026-12-21T14:00:00.000Z",
      liberaEn: "2026-12-23T14:00:00.000Z",
    });
    expect(aviso.programado_para).toEqual(new Date("2026-12-22T14:00:00Z"));

    e.irA(mas(LUNES, 48 * HORA - SEGUNDO));
    await e.correr("sesiones-sin-respuesta");
    expect((await e.leer(e.sesiones[0].id)).estado).toBe("iniciada");
    expect(e.liberadas()).toEqual([]);

    e.irA(mas(LUNES, 48 * HORA));
    await e.correr("sesiones-sin-respuesta");
    await e.correr("sesiones-sin-respuesta");
    expect((await e.leer(e.sesiones[0].id)).estado).toBe("sin_respuesta");
    expect(e.liberadas()).toHaveLength(1);
    expect((await e.pago()).estado).toBe("liberado");
    expect((await e.confirmar(e.sesiones[0])).estado).toBe(409);
  });

  it("CP-M-30: a las 48 h ya no se completa, aunque el trabajo no haya corrido", async () => {
    const e = await escenario();
    await e.iniciada(e.sesiones[0]);
    e.irA(mas(LUNES, 48 * HORA));
    expect((await e.confirmar(e.sesiones[0])).estado).toBe(409);
    expect((await e.leer(e.sesiones[0].id)).estado).toBe("iniciada");
    await e.correr("sesiones-sin-respuesta");
    expect((await e.leer(e.sesiones[0].id)).estado).toBe("sin_respuesta");
    expect(e.liberadas()).toHaveLength(1);
  });

  it("CP-J-09 · CP-G-11: la sesión en rojo cuenta y el módulo completo se libera por partes", async () => {
    const e = await escenario({
      modalidad: "completo",
      agendadas: 5,
      totalModulo: 75_003,
    });
    await e.iniciada(e.sesiones[0]);
    await e.confirmar(e.sesiones[0]);
    expect(e.liberadas().map((o) => o.monto)).toEqual([15_000]);
    expect((await e.pago()).estado).toBe("parcial");

    await e.iniciada(e.sesiones[1]);
    e.irA(mas(e.sesiones[1].inicia_en, 48 * HORA));
    await e.correr("sesiones-sin-respuesta");
    expect(e.liberadas().map((o) => o.monto)).toEqual([15_000, 15_000]);
    expect((await e.pago()).estado).toBe("parcial");

    for (const sesion of e.sesiones.slice(2, 4)) {
      await e.iniciada(sesion);
      await e.confirmar(sesion);
    }
    expect(await e.avisos("certificado_listo")).toEqual([]);
    await e.iniciada(e.sesiones[4]);
    e.irA(mas(e.sesiones[4].inicia_en, 48 * HORA));
    await e.correr("sesiones-sin-respuesta");

    // La diferencia de centavos va en la última.
    expect(e.liberadas().map((o) => o.monto)).toEqual([
      15_000, 15_000, 15_000, 15_000, 15_003,
    ]);
    expect((await e.pago()).estado).toBe("liberado");
    expect((await e.inscrita()).estado).toBe("terminado");
    const [certificado] = await e.avisos("certificado_listo");
    expect(certificado.datos).toEqual({
      moduloId: e.version.modulo_id,
      modulo: e.version.nombre,
    });
  });
});

describe("la profesional no la inició", () => {
  it("CP-H-13 · CP-M-27: pasados 5 minutos queda «No realizada» y no se completa", async () => {
    const e = await escenario();
    e.irA(mas(LUNES, 5 * MINUTO));
    await e.correr("sesiones-no-iniciadas");
    expect((await e.leer(e.sesiones[0].id)).estado).toBe("reservada");

    e.irA(mas(LUNES, 5 * MINUTO + SEGUNDO));
    await e.correr("sesiones-no-iniciadas");
    await e.correr("sesiones-no-iniciadas");
    expect((await e.leer(e.sesiones[0].id)).estado).toBe("no_iniciada");
    expect(await e.avisos("sesion_no_realizada")).toHaveLength(1);
    expect((await e.confirmar(e.sesiones[0])).estado).toBe(409);
    expect((await e.iniciar(e.sesiones[0])).estado).toBe(409);
    expect((await e.pago()).estado).toBe("protegido");
    expect(e.liberadas()).toEqual([]);
  });
});

describe("faltas", () => {
  it("CP-M-28 · CP-M-37 · CP-H-14: registra la falta con su hora y deja reponer en 48 h", async () => {
    const e = await escenario();
    await e.iniciada(e.sesiones[0]);
    e.irA(mas(LUNES, 15 * MINUTO - SEGUNDO));
    expect((await e.falta(e.sesiones[0])).estado).toBe(422);

    e.irA(mas(LUNES, 15 * MINUTO));
    const respuesta = await e.falta(e.sesiones[0]);
    expect(respuesta.estado).toBe(200);
    expect(respuesta.cuerpo).toMatchObject({
      estado: "falta",
      faltaEn: "2026-12-21T14:15:00.000Z",
      reponerHasta: "2026-12-23T14:15:00.000Z",
    });
    const [aviso] = await e.avisos("falta_reponible");
    expect(aviso.datos).toEqual({
      sesionId: e.sesiones[0].id,
      reponerHasta: "2026-12-23T14:15:00.000Z",
    });
    // No se corrige, ni se puede completar.
    expect((await e.falta(e.sesiones[0])).estado).toBe(409);
    expect((await e.confirmar(e.sesiones[0])).estado).toBe(409);
    expect((await e.pago()).estado).toBe("protegido");
    expect(e.liberadas()).toEqual([]);
    expect((await e.inscrita()).faltas).toBe(1);
  });

  it("la falta se registra hasta antes de las 48 h, aunque el trabajo no haya corrido", async () => {
    // One database: two migrations do not fit in this test's 60s limit when
    // the suite runs in parallel. Each boundary uses its own session.
    const e = await escenario({ agendadas: 2 });
    const bordes = [
      [48 * HORA, 409],
      [48 * HORA - SEGUNDO, 200],
    ] as const;
    for (const [i, [momento, estado]] of bordes.entries()) {
      const sesion = e.sesiones[i];
      await e.iniciada(sesion);
      e.irA(mas(sesion.inicia_en, momento));
      const respuesta = await e.falta(sesion);
      expect(respuesta.estado).toBe(estado);
      if (estado === 409)
        expect((await e.leer(sesion.id)).estado).toBe("iniciada");
    }
  });

  it("después de 48 h sin respuesta ya no se registra la falta", async () => {
    const e = await escenario();
    await e.iniciada(e.sesiones[0]);
    e.irA(mas(LUNES, 48 * HORA));
    await e.correr("sesiones-sin-respuesta");
    expect((await e.falta(e.sesiones[0])).estado).toBe(409);
  });

  it("CP-H-15: con pago por sesión, si no repone en 48 h pierde la sesión y se libera", async () => {
    const e = await escenario();
    await e.iniciada(e.sesiones[0]);
    e.irA(mas(LUNES, 15 * MINUTO));
    await e.falta(e.sesiones[0]);

    e.irA(mas(LUNES, 15 * MINUTO + 48 * HORA));
    await e.correr("sesiones-no-repuestas");
    expect((await e.leer(e.sesiones[0].id)).estado).toBe("falta");

    e.irA(mas(LUNES, 15 * MINUTO + 48 * HORA + SEGUNDO));
    await e.correr("sesiones-no-repuestas");
    await e.correr("sesiones-no-repuestas");
    const sesion = await e.leer(e.sesiones[0].id);
    expect(sesion.estado).toBe("perdida");
    expect(e.liberadas()).toHaveLength(1);
    expect((await e.pago()).estado).toBe("liberado");
    expect((await e.liberaciones())[0].motivo).toMatch(/^sesion_perdida/);
    // No suma otra falta ni cuenta para el certificado.
    expect((await e.inscrita()).faltas).toBe(1);
    expect(avance([sesion], 5)).toBe(0);
  });

  it("CP-H-15: con pago por sesión, la segunda falta en esa sesión la pierde", async () => {
    const e = await escenario();
    await e.db.consultar("update sesiones set faltas = 1 where id = $1", [
      e.sesiones[0].id,
    ]);
    await e.iniciada(e.sesiones[0]);
    e.irA(mas(LUNES, 15 * MINUTO));
    const respuesta = await e.falta(e.sesiones[0]);
    expect(respuesta.cuerpo).toMatchObject({
      estado: "perdida",
      reponerHasta: null,
      liberacion: "liberada",
    });
    expect(e.liberadas()).toHaveLength(1);
    expect((await e.inscrita()).estado).toBe("en_curso");
    expect(await e.avisos("falta_reponible")).toEqual([]);
  });

  it("CP-H-17: con el módulo completo, si no agenda el reemplazo pierde solo esa sesión", async () => {
    const e = await escenario({ modalidad: "completo", agendadas: 2 });
    await e.iniciada(e.sesiones[0]);
    e.irA(mas(LUNES, 15 * MINUTO));
    await e.falta(e.sesiones[0]);
    e.irA(mas(LUNES, 15 * MINUTO + 48 * HORA + SEGUNDO));
    await e.correr("sesiones-no-repuestas");

    expect((await e.leer(e.sesiones[0].id)).estado).toBe("perdida");
    expect(e.liberadas().map((o) => o.monto)).toEqual([15_000]);
    expect((await e.pago()).estado).toBe("parcial");
    expect(await e.inscrita()).toMatchObject({ estado: "en_curso", faltas: 1 });
    // Sigue con las demás.
    await e.iniciada(e.sesiones[1]);
    expect((await e.confirmar(e.sesiones[1])).estado).toBe(200);
  });

  it("CP-H-16: con el módulo completo, la segunda falta lo deja abandonado y libera lo retenido", async () => {
    const e = await escenario({ modalidad: "completo", agendadas: 3 });
    await e.iniciada(e.sesiones[0]);
    await e.confirmar(e.sesiones[0]);
    // Ya faltó una vez y repuso esa sesión.
    await e.db.consultar("update inscripciones set faltas = 1 where id = $1", [
      e.inscripcion.id,
    ]);
    await e.iniciada(e.sesiones[1]);
    e.irA(mas(e.sesiones[1].inicia_en, 15 * MINUTO));
    const respuesta = await e.falta(e.sesiones[1]);
    expect(respuesta.cuerpo.estado).toBe("perdida");

    expect(await e.inscrita()).toMatchObject({
      estado: "abandonado",
      faltas: 2,
    });
    expect((await e.leer(e.sesiones[2].id)).estado).toBe("cancelada");
    expect(e.liberadas().map((o) => o.monto)).toEqual([15_000, 60_000]);
    expect((await e.pago()).estado).toBe("liberado");
    const ultima = (await e.liberaciones())[1];
    expect(ultima).toMatchObject({
      sesion_id: e.sesiones[1].id,
      pago_profesional_bs: 40_000,
      motivo: "abandono:2,3,4,5",
    });
    // Ya no sigue: ni otra falta ni otra liberación.
    expect((await e.falta(e.sesiones[2])).estado).toBe(409);
    expect(await liberarSesion(e.entorno.contexto, e.sesiones[2].id)).toEqual(
      [],
    );
  });

  it("liberar lo restante tras una sesión ya liberada pide todo lo retenido, una sola vez", async () => {
    const e = await escenario({ modalidad: "completo", agendadas: 2 });
    await e.iniciada(e.sesiones[0]);
    await e.confirmar(e.sesiones[0]);
    await liberarRestante(e.entorno.contexto, e.sesiones[0].id);
    expect(e.liberadas().map((o) => o.monto)).toEqual([15_000, 60_000]);
    const total = (await e.liberaciones()).reduce((t, l) => t + l.monto, 0);
    expect(total).toBe(75_000);
    expect((await e.liberaciones()).map((l) => l.motivo)).toEqual([
      "confirmada:1",
      "abandono:2,3,4,5",
    ]);
    expect((await e.pago()).estado).toBe("liberado");
    expect(await liberarRestante(e.entorno.contexto, e.sesiones[0].id)).toEqual(
      [],
    );
    expect(e.liberadas()).toHaveLength(2);
  });

  it("liberar lo restante con otra sesión en disputa no ocupa su lugar; al resolverse se libera todo", async () => {
    const e = await escenario({ modalidad: "completo", agendadas: 2 });
    await e.iniciada(e.sesiones[0]);
    await abrirCaso(e.db, e.sesiones[0].id);
    await e.iniciada(e.sesiones[1]);
    await e.confirmar(e.sesiones[1]);
    // Sin una fila libre para las sesiones que nunca se agendaron, no cambia nada.
    await expect(
      liberarRestante(e.entorno.contexto, e.sesiones[1].id),
    ).rejects.toMatchObject({ codigo: "conflicto" });
    const enDisputa = await e.db.consultar(
      "select 1 from liberaciones where sesion_id = $1",
      [e.sesiones[0].id],
    );
    expect(enDisputa).toEqual([]);
    expect((await e.pago()).estado).toBe("parcial");
    expect(e.liberadas().map((o) => o.monto)).toEqual([15_000]);

    await e.db.consultar(
      `update casos set estado = 'cerrado', decision = 'liberar', decidido_en = $2
       where sesion_id = $1`,
      [e.sesiones[0].id, LUNES],
    );
    await liberarRestante(e.entorno.contexto, e.sesiones[0].id);
    const total = (await e.liberaciones()).reduce((t, l) => t + l.monto, 0);
    expect(total).toBe(75_000);
    expect((await e.pago()).estado).toBe("liberado");
  });

  it("un reporte abierto detiene el plazo para reponer", async () => {
    const e = await escenario();
    await e.iniciada(e.sesiones[0]);
    e.irA(mas(LUNES, 15 * MINUTO));
    await e.falta(e.sesiones[0]);
    await abrirCaso(e.db, e.sesiones[0].id);
    e.irA(mas(LUNES, 60 * HORA));
    await e.correr("sesiones-no-repuestas");
    expect((await e.leer(e.sesiones[0].id)).estado).toBe("falta");
    expect(e.liberadas()).toEqual([]);
  });

  it("CP-H-16: un abandono no libera la parte de una sesión en disputa", async () => {
    const e = await escenario({ modalidad: "completo", agendadas: 2 });
    await e.iniciada(e.sesiones[0]);
    await abrirCaso(e.db, e.sesiones[0].id);
    await e.db.consultar("update inscripciones set faltas = 1 where id = $1", [
      e.inscripcion.id,
    ]);
    await e.iniciada(e.sesiones[1]);
    e.irA(mas(e.sesiones[1].inicia_en, 15 * MINUTO));
    await e.falta(e.sesiones[1]);

    expect(e.liberadas().map((o) => o.monto)).toEqual([60_000]);
    expect((await e.liberaciones())[0].motivo).toBe("abandono:2,3,4,5");
    expect((await e.pago()).estado).toBe("parcial");
    expect((await e.inscrita()).estado).toBe("abandonado");
  });
});

describe("tareas programadas", () => {
  it("CP-M-37: ejecutar dos veces cada tarea no cambia el resultado", async () => {
    const e = await escenario({ agendadas: 3 });
    const [aTiempo, sinIniciar, conFalta] = e.sesiones;
    await e.iniciada(aTiempo);
    e.irA(mas(sinIniciar.inicia_en, 6 * MINUTO));
    await e.iniciada(conFalta);
    e.irA(mas(conFalta.inicia_en, 15 * MINUTO));
    await e.falta(conFalta);
    e.irA(mas(conFalta.inicia_en, 60 * HORA));

    const foto = async () => ({
      sesiones: await e.db.consultar<Pick<Sesion, "id" | "estado">>(
        "select id, estado from sesiones order by numero",
      ),
      liberaciones: (await e.liberaciones()).map((l) => [l.sesion_id, l.monto]),
      avisos: (
        await e.db.consultar<{ clave: string }>(
          "select clave from avisos order by clave",
        )
      ).map((a) => a.clave),
      operaciones: e.pasarela.operaciones.length,
    });
    for (const trabajo of trabajos) await trabajo.ejecutar(e.entorno.contexto);
    const primera = await foto();
    for (const trabajo of trabajos) await trabajo.ejecutar(e.entorno.contexto);
    expect(await foto()).toEqual(primera);
    expect(primera.sesiones.map((s) => s.estado)).toEqual([
      "sin_respuesta",
      "no_iniciada",
      "perdida",
    ]);
  });
});
