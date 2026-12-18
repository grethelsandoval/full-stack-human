import { beforeEach, describe, expect, it } from "vitest";
import { crearEntorno, type Entorno } from "../pruebas/entorno.ts";
import {
  crearInscripcion,
  crearPersona,
  crearSesion,
  sembrar,
} from "../pruebas/semillas.ts";
import { encolarAviso } from "./comun/cola.ts";
import { correoApagado } from "./comun/conectores.ts";
import type { Aviso, Sesion } from "./comun/tablas.ts";
import type { Contexto, Identidad } from "./comun/tipos.ts";
import { MAXIMO_INTENTOS_CORREO } from "./avisos.ts";
import { trabajos } from "./avisos.rutas.ts";

const MINUTO = 60_000;
const HORA = 60 * MINUTO;

/** 19:00 en Ciudad de México (UTC−6); 20:00 en Lima (UTC−5). */
const INICIA = new Date("2026-12-22T01:00:00Z");
/** Dos días antes de la sesión. */
const ANTES = new Date(INICIA.getTime() - 48 * HORA);

let entorno: Entorno;
let builder: Identidad;
let sesion: Sesion;
let inscripcion: { id: string; persona_id: string };
let profesionalId: string;

const trabajo = trabajos.find((t) => t.nombre === "avisos")!;
/** Corre el trabajo como lo haría el programador de tareas: sin persona. */
const correr = (contexto: Partial<Contexto> = {}) =>
  trabajo.ejecutar({ ...entorno.contexto, identidad: null, ...contexto });
const irA = (fecha: Date) =>
  entorno.avanzar(fecha.getTime() - entorno.contexto.reloj().getTime());
const correos = () => entorno.contexto.correo.enviados;
const filas = () =>
  entorno.contexto.db.consultar<Aviso>(
    "select * from avisos order by programado_para, clave",
  );
const lista = async (quien = entorno) => {
  const respuesta = await quien.pedir("GET", "/api/avisos");
  expect(respuesta.estado).toBe(200);
  return respuesta.cuerpo.avisos as {
    id: string;
    aviso: { tipo: string; antes?: string; sesionId?: string };
    creadoEn: string;
    leido: boolean;
  }[];
};

beforeEach(async () => {
  entorno = await crearEntorno({ ahora: ANTES });
  const db = entorno.contexto.db;
  const datos = await sembrar(db);
  await db.consultar("update personas set zona = $1 where id = $2", [
    "America/Mexico_City",
    datos.builder.id,
  ]);
  await db.consultar("update profesionales set zona = $1 where id = $2", [
    "America/Lima",
    datos.profesional.id,
  ]);
  profesionalId = datos.profesional.id;
  inscripcion = datos.inscripcion;
  sesion = await crearSesion(db, datos.inscripcion, datos.profesional.id, {
    inicia_en: INICIA,
  });
  builder = {
    id: datos.builder.id,
    correo: datos.builder.correo!,
    rol: "builder",
  };
  entorno = entorno.como(builder);
});

describe("CP-L-01: recordatorios de la sesión", () => {
  it("llegan 24 h y 1 h antes, con la hora en la zona del builder", async () => {
    await correr();
    irA(new Date(INICIA.getTime() - 24 * HORA - MINUTO));
    await correr();
    expect(await lista()).toEqual([]);
    expect(correos()).toEqual([]);

    irA(new Date(INICIA.getTime() - 24 * HORA));
    await correr();
    expect((await lista()).map((a) => [a.aviso.tipo, a.aviso.antes])).toEqual([
      ["sesion_proxima", "24h"],
    ]);
    expect(correos()).toHaveLength(1);
    expect(correos()[0]).toMatchObject({
      para: builder.correo,
      asunto: "Mañana tienes tu sesión 1 de 5",
    });
    // La sesión es a las 19:00 en México, aunque la profesional esté en Lima.
    expect(correos()[0].texto).toContain("mañana a las 19:00");
    expect(correos()[0].texto).not.toContain("20:00");

    irA(new Date(INICIA.getTime() - HORA));
    await correr();
    expect(correos()).toHaveLength(2);
    expect(correos()[1].asunto).toBe("En una hora tienes tu sesión 1 de 5");
    expect(correos()[1].texto).toContain("hoy a las 19:00");
  });

  it("10 minutos antes avisa en la app, no por correo", async () => {
    irA(new Date(INICIA.getTime() - 10 * MINUTO));
    await correr();
    expect((await lista()).map((a) => a.aviso.tipo)).toContain(
      "hora_de_entrar",
    );
    expect(correos().some((c) => c.asunto === "")).toBe(false);
  });

  it("correr el trabajo dos veces no repite avisos ni correos", async () => {
    await correr();
    await correr();
    irA(new Date(INICIA.getTime() - 24 * HORA));
    await correr();
    await correr();
    expect(await lista()).toHaveLength(1);
    expect(correos()).toHaveLength(1);
    expect(await filas()).toHaveLength(3);
  });

  it("un recordatorio que ya pasó de hora no se envía tarde", async () => {
    // El trabajo no corrió: la sesión es en 2 h y el de 24 h ya no tiene sentido.
    irA(new Date(INICIA.getTime() - 2 * HORA));
    await correr();
    expect(await lista()).toEqual([]);
    irA(new Date(INICIA.getTime() - HORA));
    await correr();
    expect((await lista()).map((a) => a.aviso.antes)).toEqual(["1h"]);
  });

  it("una sesión que no está agendada no recibe recordatorios", async () => {
    await entorno.contexto.db.consultar(
      "update sesiones set estado = 'cancelada' where id = $1",
      [sesion.id],
    );
    irA(new Date(INICIA.getTime() - 10 * MINUTO));
    await correr();
    expect(await lista()).toEqual([]);
  });
});

describe("reprogramar", () => {
  it("descarta los recordatorios de la fecha anterior y programa los nuevos", async () => {
    irA(new Date(INICIA.getTime() - 24 * HORA - 10 * MINUTO));
    await correr();
    const nueva = new Date(INICIA.getTime() + 3 * 24 * HORA);
    await entorno.contexto.db.consultar(
      "update sesiones set inicia_en = $1 where id = $2",
      [nueva, sesion.id],
    );

    irA(new Date(INICIA.getTime() - HORA));
    await correr();
    expect(await lista()).toEqual([]);
    expect(correos()).toEqual([]);
    const viejos = (await filas()).filter(
      (f) => f.datos.iniciaEn === INICIA.toISOString(),
    );
    expect(viejos.length).toBeGreaterThan(0);
    expect(viejos.every((f) => f.enviado_en === null)).toBe(true);

    irA(new Date(nueva.getTime() - 24 * HORA));
    await correr();
    const recibidos = await lista();
    expect(recibidos).toHaveLength(1);
    expect(recibidos[0].aviso).toMatchObject({
      tipo: "sesion_proxima",
      antes: "24h",
    });
    expect(correos()).toHaveLength(1);
  });
});

describe("al terminar y antes de las 48 h", () => {
  const iniciada = async () => {
    await entorno.contexto.db.consultar(
      "update sesiones set estado = 'iniciada', iniciada_en = $1 where id = $2",
      [new Date(INICIA.getTime() + 2 * MINUTO), sesion.id],
    );
  };

  it("pide confirmar al terminar una sesión iniciada", async () => {
    irA(new Date(INICIA.getTime() + 49 * MINUTO));
    await iniciada();
    await correr();
    expect((await lista()).map((a) => a.aviso.tipo)).not.toContain(
      "confirmar_sesion",
    );
    irA(new Date(INICIA.getTime() + 50 * MINUTO));
    await correr();
    expect((await lista()).map((a) => a.aviso.tipo)).toContain(
      "confirmar_sesion",
    );
    expect(correos().map((c) => c.asunto)).toContain(
      "¿Cómo te fue en tu sesión?",
    );
  });

  it("avisa antes de la liberación automática si aún no confirmó", async () => {
    irA(new Date(INICIA.getTime() + 5 * MINUTO));
    await iniciada();
    await correr();
    irA(new Date(INICIA.getTime() + 2 * MINUTO + 24 * HORA));
    await correr();
    expect((await lista()).map((a) => a.aviso.tipo)).toContain(
      "liberacion_proxima",
    );
  });

  it("si ya confirmó, no le pide confirmar ni le avisa de la liberación", async () => {
    irA(new Date(INICIA.getTime() + 5 * MINUTO));
    await iniciada();
    await correr();
    await entorno.contexto.db.consultar(
      "update sesiones set estado = 'confirmada', confirmada_en = $1 where id = $2",
      [entorno.contexto.reloj(), sesion.id],
    );
    irA(new Date(INICIA.getTime() + 30 * HORA));
    await correr();
    expect(await lista()).toEqual([]);
    expect((await filas()).every((f) => f.descartado_en !== null)).toBe(true);
  });

  it("una sesión repuesta que vuelve a iniciarse recibe sus avisos de nuevo", async () => {
    irA(new Date(INICIA.getTime() + 5 * MINUTO));
    await iniciada();
    await entorno.contexto.db.consultar(
      "update sesiones set estado = 'falta', falta_en = $1 where id = $2",
      [entorno.contexto.reloj(), sesion.id],
    );
    irA(new Date(INICIA.getTime() + 26 * HORA));
    await correr();
    expect(await lista()).toEqual([]);

    // Repone la misma sesión otro día y la profesional la inicia.
    const nueva = new Date(INICIA.getTime() + 3 * 24 * HORA);
    await entorno.contexto.db.consultar(
      `update sesiones set estado = 'iniciada', inicia_en = $1,
         iniciada_en = $2, falta_en = null where id = $3`,
      [nueva, new Date(nueva.getTime() + MINUTO), sesion.id],
    );
    irA(new Date(nueva.getTime() + 60 * MINUTO));
    await correr();
    irA(new Date(nueva.getTime() + 30 * HORA));
    await correr();
    expect((await lista()).map((a) => a.aviso.tipo).sort()).toEqual([
      "confirmar_sesion",
      "liberacion_proxima",
    ]);
  });

  it("no anuncia una liberación cuya hora ya pasó", async () => {
    irA(new Date(INICIA.getTime() + 5 * MINUTO));
    await iniciada();
    await correr();
    // El trabajo estuvo parado hasta después de la liberación.
    irA(new Date(INICIA.getTime() + 49 * HORA));
    await correr();
    expect((await lista()).map((a) => a.aviso.tipo)).not.toContain(
      "liberacion_proxima",
    );
  });

  it("si reportó un problema, no le avisa de la liberación", async () => {
    irA(new Date(INICIA.getTime() + 55 * MINUTO));
    await iniciada();
    await correr();
    await entorno.contexto.db.consultar(
      `insert into casos (sesion_id, motivo, abierto_en) values ($1, 'no_ocurrio', $2)`,
      [sesion.id, entorno.contexto.reloj()],
    );
    irA(new Date(INICIA.getTime() + 30 * HORA));
    await correr();
    expect((await lista()).map((a) => a.aviso.tipo)).not.toContain(
      "liberacion_proxima",
    );
  });
});

describe("nadie lee avisos ajenos", () => {
  let otro: Entorno;

  beforeEach(async () => {
    const persona = await crearPersona(entorno.contexto.db);
    otro = entorno.como({
      id: persona.id,
      correo: persona.correo!,
      rol: "builder",
    });
    irA(new Date(INICIA.getTime() - 24 * HORA));
    await correr();
  });

  it("la lista solo trae los suyos", async () => {
    expect(await lista()).toHaveLength(1);
    expect(await lista(otro)).toEqual([]);
  });

  it("no puede marcar como leído un aviso ajeno", async () => {
    const [aviso] = await lista();
    const respuesta = await otro.pedir("POST", "/api/avisos/leidos", {
      ids: [aviso.id],
    });
    expect(respuesta.estado).toBe(204);
    const todos = await otro.pedir("POST", "/api/avisos/leidos", {
      todos: true,
    });
    expect(todos.estado).toBe(204);
    expect((await lista())[0].leido).toBe(false);
  });

  it("marca los suyos como leídos", async () => {
    const [aviso] = await lista();
    await entorno.pedir("POST", "/api/avisos/leidos", { ids: [aviso.id] });
    expect((await lista())[0].leido).toBe(true);
  });

  it("sin sesión no ve nada", async () => {
    const anonimo = entorno.como(null);
    expect((await anonimo.pedir("GET", "/api/avisos")).estado).toBe(401);
    expect(
      (await anonimo.pedir("GET", "/api/avisos/preferencias")).estado,
    ).toBe(401);
  });

  it("rechaza una lista de ids que no es válida", async () => {
    const respuesta = await entorno.pedir("POST", "/api/avisos/leidos", {
      ids: "todos",
    });
    expect(respuesta.estado).toBe(422);
  });
});

describe("preferencias de correo (P10)", () => {
  it("guarda lo que apaga y no deja apagar los obligatorios", async () => {
    expect(
      (await entorno.pedir("GET", "/api/avisos/preferencias")).cuerpo,
    ).toEqual({});
    const guardar = await entorno.pedir("PUT", "/api/avisos/preferencias", {
      recordatorios: false,
    });
    expect(guardar.estado).toBe(200);
    expect(guardar.cuerpo).toEqual({ recordatorios: false });

    const obligatoria = await entorno.pedir("PUT", "/api/avisos/preferencias", {
      cambios: false,
    });
    expect(obligatoria.estado).toBe(422);
    const desconocida = await entorno.pedir("PUT", "/api/avisos/preferencias", {
      promociones: false,
    });
    expect(desconocida.estado).toBe(422);
    expect(
      (await entorno.pedir("GET", "/api/avisos/preferencias")).cuerpo,
    ).toEqual({ recordatorios: false });
  });

  it("los obligatorios se envían aunque el correo esté apagado", async () => {
    await entorno.pedir("PUT", "/api/avisos/preferencias", {
      recordatorios: false,
      pagos: false,
      certificados: false,
      modulos: false,
    });
    await encolarAviso(entorno.contexto.db, {
      personaId: builder.id,
      tipo: "sesion_no_realizada",
      datos: { sesionId: sesion.id },
      clave: `sesion_no_realizada:${sesion.id}`,
      programadoPara: entorno.contexto.reloj(),
      ahora: entorno.contexto.reloj(),
    });
    irA(new Date(INICIA.getTime() - 24 * HORA));
    await correr();

    expect((await lista()).map((a) => a.aviso.tipo).sort()).toEqual([
      "sesion_no_realizada",
      "sesion_proxima",
    ]);
    expect(correos().map((c) => c.asunto)).toEqual(["Tu sesión no se realizó"]);
  });

  it("la profesional recibe sus avisos y no tiene preferencias", async () => {
    const [profesional] = await entorno.contexto.db.consultar<{
      persona_id: string;
      correo: string;
    }>("select persona_id, correo from profesionales where id = $1", [
      profesionalId,
    ]);
    const ella = entorno.como({
      id: profesional.persona_id,
      correo: profesional.correo,
      rol: "profesional",
      profesionalId,
    });
    await encolarAviso(entorno.contexto.db, {
      personaId: profesional.persona_id,
      tipo: "nueva_reserva",
      datos: {
        builder: "Builder Ejemplo",
        modulo: "Módulo de ejemplo",
        iniciaEn: INICIA.toISOString(),
        numero: 1,
        total: 5,
      },
      clave: `nueva_reserva:${sesion.id}`,
      programadoPara: entorno.contexto.reloj(),
      ahora: entorno.contexto.reloj(),
    });
    await correr();
    expect((await lista(ella)).map((a) => a.aviso.tipo)).toEqual([
      "nueva_reserva",
    ]);
    expect(correos()[0].para).toBe(profesional.correo);
    // Su hora es la de Lima.
    expect(correos()[0].asunto).toContain("20:00");
    expect(
      (await ella.pedir("PUT", "/api/avisos/preferencias", {})).estado,
    ).toBe(403);
  });
});

describe("envío por correo", () => {
  beforeEach(() => irA(new Date(INICIA.getTime() - 24 * HORA)));

  it("si el correo falla, reintenta hasta un límite sin repetir el aviso en la app", async () => {
    entorno.contexto.correo.fallar(100);
    for (let i = 0; i < MAXIMO_INTENTOS_CORREO + 3; i++) {
      await correr();
      entorno.avanzar(5 * MINUTO);
    }
    const [fila] = (await filas()).filter((f) => f.enviado_en !== null);
    expect(fila.intentos_correo).toBe(MAXIMO_INTENTOS_CORREO);
    expect(fila.correo_en).toBeNull();
    expect(await lista()).toHaveLength(1);
  });

  it("un fallo pasajero se recupera en la siguiente vuelta", async () => {
    entorno.contexto.correo.fallar(1);
    await correr();
    expect(correos()).toEqual([]);
    // Reintenta después de esperar, no en la misma vuelta ni en la siguiente inmediata.
    await correr();
    expect(correos()).toEqual([]);
    entorno.avanzar(5 * MINUTO);
    await correr();
    expect(correos()).toHaveLength(1);
    await correr();
    expect(correos()).toHaveLength(1);
    const [fila] = (await filas()).filter((f) => f.enviado_en !== null);
    expect(fila.correo_en).not.toBeNull();
    expect(fila.intentos_correo).toBe(2);
  });

  it("sin proveedor no envía nada y deja el aviso en la app", async () => {
    await correr({ correo: correoApagado() });
    expect(correos()).toEqual([]);
    expect(await lista()).toHaveLength(1);
    const [fila] = (await filas()).filter((f) => f.enviado_en !== null);
    expect(fila.correo_en).toBeNull();
    expect(fila.intentos_correo).toBe(0);
  });

  it("el correo no lleva el enlace de la sala y lleva a la app", async () => {
    await correr();
    const [correo] = correos();
    expect(correo.texto).not.toContain("meet");
    expect(correo.texto).toContain("Ver mi sesión");
    expect(correo.clave).toContain("sesion_proxima");
  });

  it("una cuenta borrada no recibe correo", async () => {
    await entorno.contexto.db.consultar(
      "update personas set correo = null, borrada_en = $1 where id = $2",
      [entorno.contexto.reloj(), builder.id],
    );
    await correr();
    expect(correos()).toEqual([]);
    expect(await lista()).toEqual([]);
  });

  it("varias sesiones del mismo builder: un aviso por cada una", async () => {
    const segunda = await crearSesion(
      entorno.contexto.db,
      inscripcion,
      profesionalId,
      { numero: 2, inicia_en: new Date(INICIA.getTime() + 2 * HORA) },
    );
    await correr();
    irA(new Date(segunda.inicia_en.getTime() - 24 * HORA));
    await correr();
    expect((await lista()).map((a) => a.aviso.sesionId).sort()).toEqual(
      [sesion.id, segunda.id].sort(),
    );
    expect(correos()).toHaveLength(2);
  });

  it("no usa datos de otra inscripción", async () => {
    const otra = await crearPersona(entorno.contexto.db);
    const [version] = await entorno.contexto.db.consultar<{
      version_id: string;
    }>("select version_id from inscripciones where id = $1", [inscripcion.id]);
    await crearInscripcion(entorno.contexto.db, otra.id, version.version_id);
    await correr();
    expect(correos().every((c) => c.para === builder.correo)).toBe(true);
  });
});
