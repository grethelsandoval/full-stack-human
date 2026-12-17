/**
 * Reservar un horario, reprogramar una sesión y ver las propias sesiones.
 *
 * Que dos personas no consigan la misma hora lo garantiza la base con sus
 * restricciones de exclusión; aquí solo se traduce el choque en una respuesta
 * útil, con otros horarios o con la sesión propia que lo causa.
 */
import { validarMensaje } from "../compartido/contrato.ts";
import {
  cercanos,
  reservables,
  type Intervalo,
} from "../src/dominio/horarios.ts";
import {
  puedeReprogramar,
  type Modalidad,
  type Reprogramacion,
} from "../src/dominio/faltas.ts";
import { encolarAviso, encolarMensaje } from "./comun/cola.ts";
import type { Db } from "./comun/db.ts";
import { ErrorApi, noEncontrado, noValido } from "./comun/errores.ts";
import { registrarCambio } from "./comun/historial.ts";
import type { EstadoSesion } from "../src/dominio/certificados.ts";
import type { Contexto, Identidad } from "./comun/tipos.ts";

const MINUTO_MS = 60_000;
/** P3: lo que se guarda el horario mientras paga. */
export const RETENCION_MS = 15 * MINUTO_MS;
/** Pasado esto sin que la profesional la inicie, la sesión no se realizó. */
const MARGEN_INICIO_MS = 5 * MINUTO_MS;
const ZONA_POR_DEFECTO = "America/La_Paz";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Error con datos para la app: otros horarios o la sesión que choca. */
export class ErrorConDatos extends ErrorApi {
  readonly datos: Record<string, unknown>;
  constructor(
    codigo: string,
    mensaje: string,
    datos: Record<string, unknown> = {},
  ) {
    super(codigo, 409, mensaje);
    this.datos = datos;
  }
}

const rechazo = (
  codigo: string,
  mensaje: string,
  datos?: Record<string, unknown>,
) => new ErrorConDatos(codigo, mensaje, datos);

const MENSAJES = {
  horario_no_disponible:
    "Ese horario no está disponible. Elige uno de la lista.",
  horario_ocupado:
    "Otra persona acaba de tomar ese horario. Te mostramos otros cercanos.",
  choque_propio: "Ya tienes otra sesión a esa hora.",
  sesion_pendiente: "Primero completa tu sesión anterior de este módulo.",
  modulo_abandonado:
    "Este módulo quedó abandonado: ya no se pueden agendar sesiones.",
  modulo_terminado: "Ya terminaste este módulo.",
  modulo_completo: "Ya agendaste todas las sesiones de este módulo.",
  profesional_baja: "Tu profesional ya no atiende en Full Stack Human.",
  no_reprogramable: "Esta sesión no se puede reprogramar.",
  cuenta_como_falta:
    "Faltan menos de 24 horas: si la cambias, cuenta como tu primera falta y no podrás volver a cambiar otra con menos de 24 horas. ¿Quieres cambiarla igual?",
  oportunidad_usada:
    "Ya usaste tu oportunidad de cambiar con menos de 24 horas. Todavía puedes asistir a la hora prevista.",
  ya_empezo: "La sesión ya empezó: no se puede cambiar.",
  reposicion_vencida: "Pasaron las 48 horas para reponer esta sesión.",
} as const;

/* ---------- lectura ---------- */

/** Lo que hace falta del módulo para reservar: su última versión publicada y su profesional. */
interface ModuloReservable {
  moduloId: string;
  versionId: string;
  nombre: string;
  sesiones: number;
  minutos: number;
  profesionalId: string;
  profesionalPersonaId: string | null;
  profesionalEstado: string;
  zona: string;
}

const SELECT_MODULO = `
  select m.id as "moduloId", v.id as "versionId", v.nombre, v.sesiones, v.minutos,
         p.id as "profesionalId", p.persona_id as "profesionalPersonaId",
         p.estado as "profesionalEstado", coalesce(p.zona, '${ZONA_POR_DEFECTO}') as zona
  from modulos m
  join profesionales p on p.id = m.profesional_id`;

async function ultimaVersionPublicada(db: Db, moduloId: string) {
  if (!UUID.test(moduloId)) throw noEncontrado();
  const [modulo] = await db.consultar<ModuloReservable>(
    `${SELECT_MODULO}
     join versiones_modulo v on v.modulo_id = m.id and v.estado = 'publicada'
     where m.id = $1
     order by v.numero desc
     limit 1`,
    [moduloId],
  );
  if (!modulo) throw noEncontrado();
  return modulo;
}

async function moduloDeVersion(db: Db, versionId: string) {
  const [modulo] = await db.consultar<ModuloReservable>(
    `${SELECT_MODULO}
     join versiones_modulo v on v.modulo_id = m.id
     where v.id = $1`,
    [versionId],
  );
  return modulo;
}

/** Las retenidas vencidas ya no guardan la hora. */
async function soltarVencidas(db: Db, ahora: Date) {
  await db.consultar(
    `update sesiones set estado = 'cancelada'
     where estado = 'retenida' and retenida_hasta <= $1`,
    [ahora],
  );
}

/**
 * Sesiones que ocupan tiempo de la profesional o del builder. Una retenida
 * vencida no cuenta aunque el trabajo todavía no la haya soltado.
 */
async function ocupadas(
  db: Db,
  {
    profesionalId,
    personaId,
    ahora,
    salvo,
  }: { profesionalId: string; personaId: string; ahora: Date; salvo?: string },
) {
  return db.consultar<{
    id: string;
    persona_id: string;
    inicia_en: Date;
    minutos: number;
    modulo: string;
  }>(
    `select s.id, s.persona_id, s.inicia_en, s.minutos, v.nombre as modulo
     from sesiones s
     join inscripciones i on i.id = s.inscripcion_id
     join versiones_modulo v on v.id = i.version_id
     where (s.profesional_id = $1 or s.persona_id = $2)
       and s.estado in ('retenida', 'reservada', 'iniciada', 'confirmada', 'sin_respuesta')
       and (s.estado <> 'retenida' or s.retenida_hasta > $3)
       and s.inicia_en > $3::timestamptz - interval '1 day'
       and s.id is distinct from $4`,
    [profesionalId, personaId, ahora, salvo ?? null],
  );
}

async function casillasAbiertas(db: Db, profesionalId: string, ahora: Date) {
  const filas = await db.consultar<{ inicia_en: Date }>(
    `select inicia_en from casillas where profesional_id = $1 and inicia_en > $2`,
    [profesionalId, ahora],
  );
  return filas.map((f) => f.inicia_en);
}

const CASILLA_MS = 60 * MINUTO_MS;

/**
 * Deja fijas, hasta el fin de la transacción, las casillas que la sesión va a
 * ocupar. Quien las esté cerrando espera. Si al entrar ya no están, no se
 * crea una sesión sin horario.
 */
async function retenerCasillas(
  db: Db,
  profesionalId: string,
  inicio: Date,
  minutos: number,
) {
  const fin = new Date(inicio.getTime() + minutos * MINUTO_MS);
  const filas = await db.consultar<{ inicia_en: Date }>(
    `select inicia_en from casillas
     where profesional_id = $1 and inicia_en >= $2 and inicia_en < $3
     order by inicia_en
     for update`,
    [profesionalId, inicio, fin],
  );
  const abiertas = new Set(filas.map((fila) => fila.inicia_en.getTime()));
  for (
    let momento = inicio.getTime();
    momento < fin.getTime();
    momento += CASILLA_MS
  ) {
    if (!abiertas.has(momento)) {
      throw rechazo("horario_no_disponible", MENSAJES.horario_no_disponible);
    }
  }
}

async function libres(
  db: Db,
  modulo: ModuloReservable,
  personaId: string,
  ahora: Date,
  salvo?: string,
) {
  const [casillas, sesiones] = await Promise.all([
    casillasAbiertas(db, modulo.profesionalId, ahora),
    ocupadas(db, {
      profesionalId: modulo.profesionalId,
      personaId,
      ahora,
      salvo,
    }),
  ]);
  const intervalos: Intervalo[] = sesiones.map((s) => ({
    iniciaEn: s.inicia_en,
    minutos: s.minutos,
  }));
  return {
    sesiones,
    horarios: reservables({
      casillas,
      sesiones: intervalos,
      ahora,
      zonaProfesional: modulo.zona,
      minutos: modulo.minutos,
    }),
  };
}

/**
 * La versión con la que reserva este builder: la de su inscripción, si ya
 * tiene una, o la última publicada. Así lo que se muestra y lo que se acepta
 * usan la misma duración.
 */
async function moduloParaBuilder(db: Db, moduloId: string, personaId: string) {
  const ultima = await ultimaVersionPublicada(db, moduloId);
  const [inscrita] = await db.consultar<{ version_id: string }>(
    `select i.version_id from inscripciones i
     join versiones_modulo v on v.id = i.version_id
     where i.persona_id = $1 and v.modulo_id = $2
     order by i.creada_en desc
     limit 1`,
    [personaId, moduloId],
  );
  return inscrita ? moduloDeVersion(db, inscrita.version_id) : ultima;
}

export async function horariosDeModulo(
  ctx: Contexto & { identidad: Identidad },
  moduloId: string,
) {
  const modulo = await moduloParaBuilder(ctx.db, moduloId, ctx.identidad.id);
  if (modulo.profesionalEstado !== "activa")
    throw rechazo("profesional_baja", MENSAJES.profesional_baja);
  const { horarios } = await libres(
    ctx.db,
    modulo,
    ctx.identidad.id,
    ctx.reloj(),
  );
  return {
    zonaProfesional: modulo.zona,
    minutos: modulo.minutos,
    horarios: horarios.map((h) => h.toISOString()),
  };
}

/* ---------- elegir un horario ---------- */

function leerFecha(valor: unknown): Date {
  if (
    typeof valor !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/.test(
      valor,
    )
  ) {
    throw noValido("Indica el horario con su fecha y hora.");
  }
  const fecha = new Date(valor);
  if (Number.isNaN(fecha.getTime()))
    throw noValido("Indica el horario con su fecha y hora.");
  return fecha;
}

const seCruza = (
  a: { inicia_en: Date; minutos: number },
  inicio: Date,
  minutos: number,
) =>
  a.inicia_en.getTime() < inicio.getTime() + minutos * MINUTO_MS &&
  inicio.getTime() < a.inicia_en.getTime() + a.minutos * MINUTO_MS;

/**
 * Comprueba el horario elegido y, si no sirve, explica por qué: choca con otra
 * sesión del builder, la tomó otra persona o nunca estuvo abierto.
 */
async function exigirHorario(
  db: Db,
  modulo: ModuloReservable,
  personaId: string,
  inicio: Date,
  ahora: Date,
  salvo?: string,
) {
  const { sesiones, horarios } = await libres(
    db,
    modulo,
    personaId,
    ahora,
    salvo,
  );
  if (horarios.some((h) => h.getTime() === inicio.getTime())) return;

  const propia = sesiones.find(
    (s) => s.persona_id === personaId && seCruza(s, inicio, modulo.minutos),
  );
  if (propia) {
    throw rechazo("choque_propio", MENSAJES.choque_propio, {
      sesion: {
        id: propia.id,
        iniciaEn: propia.inicia_en.toISOString(),
        modulo: propia.modulo,
      },
    });
  }
  // Sin las sesiones de otros, ¿estaría libre? Entonces la tomó otra persona.
  const casillas = await casillasAbiertas(db, modulo.profesionalId, ahora);
  const abierto = reservables({
    casillas,
    sesiones: [],
    ahora,
    zonaProfesional: modulo.zona,
    minutos: modulo.minutos,
  }).some((h) => h.getTime() === inicio.getTime());
  if (!abierto)
    throw rechazo("horario_no_disponible", MENSAJES.horario_no_disponible);
  throw ocupado(inicio, horarios);
}

const ocupado = (inicio: Date, horarios: Date[]) =>
  rechazo("horario_ocupado", MENSAJES.horario_ocupado, {
    cercanos: cercanos(inicio, horarios).map((h) => h.toISOString()),
  });

/** Un cruce que la base detectó: dos peticiones llegaron a la vez. */
export function cruceDeLaBase(error: unknown) {
  if (typeof error !== "object" || error === null) return null;
  const e = error as {
    code?: unknown;
    constraint?: unknown;
    constraint_name?: unknown;
  };
  if (e.code !== "23P01") return null;
  const restriccion = e.constraint ?? e.constraint_name;
  if (restriccion === "sesiones_builder_sin_cruce") return "builder";
  if (restriccion === "sesiones_profesional_sin_cruce") return "profesional";
  return null;
}

/**
 * Si la base rechazó el cruce, vuelve a explicar el motivo con los datos ya
 * guardados por la otra petición.
 */
async function conCruce<T>(
  explicar: () => Promise<void>,
  hacer: () => Promise<T>,
): Promise<T> {
  try {
    return await hacer();
  } catch (error) {
    if (!cruceDeLaBase(error)) throw error;
    await explicar();
    throw rechazo("horario_ocupado", MENSAJES.horario_ocupado, {
      cercanos: [],
    });
  }
}

/* ---------- reservar ---------- */

interface SesionVista {
  id: string;
  moduloId: string;
  modulo: string;
  numero: number;
  total: number;
  iniciaEn: string;
  minutos: number;
  estado: EstadoSesion;
  retenidaHasta: string | null;
}

export async function reservar(
  ctx: Contexto & { identidad: Identidad },
  datos: { moduloId?: unknown; iniciaEn?: unknown },
): Promise<SesionVista> {
  if (typeof datos.moduloId !== "string") throw noEncontrado();
  const inicio = leerFecha(datos.iniciaEn);
  const ahora = ctx.reloj();
  const personaId = ctx.identidad.id;
  const moduloId = datos.moduloId;

  const explicar = async () => {
    const modulo = await moduloParaBuilder(ctx.db, moduloId, personaId);
    await exigirHorario(ctx.db, modulo, personaId, inicio, ahora);
  };

  return conCruce(explicar, () =>
    ctx.db.transaccion(async (tx) => {
      await soltarVencidas(tx, ahora);
      // Una reserva a la vez por builder: así no se crean dos inscripciones.
      const [persona] = await tx.consultar<{
        nombre: string | null;
        codigo_paciente: string;
      }>(
        "select nombre, codigo_paciente from personas where id = $1 and borrada_en is null for update",
        [personaId],
      );
      if (!persona) throw noEncontrado();

      const ultima = await ultimaVersionPublicada(tx, moduloId);
      const [inscrita] = await tx.consultar<{
        id: string;
        version_id: string;
        estado: string;
        modalidad: Modalidad | null;
      }>(
        `select i.id, i.version_id, i.estado, i.modalidad
         from inscripciones i
         join versiones_modulo v on v.id = i.version_id
         where i.persona_id = $1 and v.modulo_id = $2
         order by i.creada_en desc
         limit 1
         for update of i`,
        [personaId, moduloId],
      );
      if (inscrita?.estado === "abandonado")
        throw rechazo("modulo_abandonado", MENSAJES.modulo_abandonado);
      if (inscrita?.estado === "terminado")
        throw rechazo("modulo_terminado", MENSAJES.modulo_terminado);
      const modulo = inscrita
        ? await moduloDeVersion(tx, inscrita.version_id)
        : ultima;
      if (modulo.profesionalEstado !== "activa")
        throw rechazo("profesional_baja", MENSAJES.profesional_baja);

      let numero = 1;
      if (inscrita) {
        const [estado] = await tx.consultar<{
          pendiente: string | null;
          hechas: number;
        }>(
          `select
             (select id::text from sesiones
               where inscripcion_id = $1
                 and estado in ('retenida', 'reservada', 'iniciada', 'falta', 'no_iniciada')
               limit 1) as pendiente,
             coalesce((select max(numero) from sesiones
               where inscripcion_id = $1
                 and (estado in ('confirmada', 'sin_respuesta')
                      or (estado = 'perdida' and $2 = 'completo'))), 0)::int as hechas`,
          [inscrita.id, inscrita.modalidad ?? "sesion"],
        );
        if (estado.pendiente) {
          throw rechazo("sesion_pendiente", MENSAJES.sesion_pendiente, {
            sesion: { id: estado.pendiente },
          });
        }
        numero = estado.hechas + 1;
        if (numero > modulo.sesiones)
          throw rechazo("modulo_completo", MENSAJES.modulo_completo);
      }

      await retenerCasillas(tx, modulo.profesionalId, inicio, modulo.minutos);
      await exigirHorario(tx, modulo, personaId, inicio, ahora);

      const inscripcionId =
        inscrita?.id ??
        (
          await tx.consultar<{ id: string }>(
            `insert into inscripciones (persona_id, version_id, creada_en)
             values ($1, $2, $3) returning id`,
            [personaId, modulo.versionId, ahora],
          )
        )[0].id;

      const retenidaHasta = new Date(ahora.getTime() + RETENCION_MS);
      const [sesion] = await tx.consultar<{ id: string }>(
        `insert into sesiones (inscripcion_id, numero, profesional_id, persona_id, inicia_en, minutos, estado, retenida_hasta)
         values ($1, $2, $3, $4, $5, $6, 'retenida', $7) returning id`,
        [
          inscripcionId,
          numero,
          modulo.profesionalId,
          personaId,
          inicio,
          modulo.minutos,
          retenidaHasta,
        ],
      );

      await avisarProfesional(tx, modulo, {
        sesionId: sesion.id,
        builder: persona.nombre ?? "Builder",
        iniciaEn: inicio,
        numero,
        clave: `nueva_reserva:${sesion.id}`,
        ahora,
      });

      // La primera vez con esta profesional, el sitio de pacientes abre su carpeta.
      const asignacion = validarMensaje("a_pacientes", {
        tipo: "asignacion",
        codigo: persona.codigo_paciente,
        profesional: modulo.profesionalId,
      });
      if (!asignacion.ok)
        throw new Error("La asignación no cumple el contrato.");
      await encolarMensaje(tx, {
        destino: "pacientes",
        tipo: "asignacion",
        datos: asignacion.mensaje,
        clave: `asignacion:${persona.codigo_paciente}:${modulo.profesionalId}`,
        ahora,
      });

      return {
        id: sesion.id,
        moduloId: modulo.moduloId,
        modulo: modulo.nombre,
        numero,
        total: modulo.sesiones,
        iniciaEn: inicio.toISOString(),
        minutos: modulo.minutos,
        estado: "retenida" as const,
        retenidaHasta: retenidaHasta.toISOString(),
      };
    }),
  );
}

async function avisarProfesional(
  tx: Db,
  modulo: ModuloReservable,
  aviso: {
    sesionId: string;
    builder: string;
    iniciaEn: Date;
    numero: number;
    clave: string;
    ahora: Date;
  },
) {
  if (!modulo.profesionalPersonaId) return;
  await encolarAviso(tx, {
    personaId: modulo.profesionalPersonaId,
    tipo: "nueva_reserva",
    datos: {
      sesionId: aviso.sesionId,
      builder: aviso.builder,
      modulo: modulo.nombre,
      iniciaEn: aviso.iniciaEn.toISOString(),
      numero: aviso.numero,
      total: modulo.sesiones,
    },
    clave: aviso.clave,
    programadoPara: aviso.ahora,
    ahora: aviso.ahora,
  });
}

/* ---------- reglas de una sesión ---------- */

interface SesionGuardada {
  id: string;
  inscripcion_id: string;
  version_id: string;
  numero: number;
  inicia_en: Date;
  minutos: number;
  estado: EstadoSesion;
  iniciada_en: Date | null;
  falta_en: Date | null;
  faltas: number;
  faltas_modulo: number;
  modalidad: Modalidad | null;
  inscripcion_estado: string;
}

/** La profesional no la inició y ya pasaron 5 minutos de la hora. */
const noSeRealizo = (
  s: Pick<SesionGuardada, "estado" | "inicia_en">,
  ahora: Date,
) =>
  s.estado === "no_iniciada" ||
  (s.estado === "reservada" &&
    ahora.getTime() > s.inicia_en.getTime() + MARGEN_INICIO_MS);

const REPROGRAMABLES: readonly EstadoSesion[] = [
  "reservada",
  "falta",
  "no_iniciada",
];

function reglaDe(s: SesionGuardada, ahora: Date): Reprogramacion {
  return puedeReprogramar({
    iniciaEn: s.inicia_en,
    ahora,
    // Con pago por sesión las faltas se cuentan en la sesión; con el módulo completo, en todo el módulo.
    faltas: s.modalidad === "completo" ? s.faltas_modulo : s.faltas,
    noIniciada: noSeRealizo(s, ahora),
    faltaEn: s.estado === "falta" ? s.falta_en : null,
  });
}

/* ---------- reprogramar ---------- */

export async function reprogramar(
  ctx: Contexto & { identidad: Identidad },
  sesionId: string,
  datos: { iniciaEn?: unknown; aceptaFalta?: unknown },
): Promise<SesionVista> {
  if (!UUID.test(sesionId)) throw noEncontrado();
  const inicio = leerFecha(datos.iniciaEn);
  const ahora = ctx.reloj();
  const personaId = ctx.identidad.id;

  const explicar = async () => {
    const [fila] = await ctx.db.consultar<{ version_id: string }>(
      `select i.version_id from sesiones s join inscripciones i on i.id = s.inscripcion_id
       where s.id = $1 and s.persona_id = $2`,
      [sesionId, personaId],
    );
    if (!fila) return;
    const modulo = await moduloDeVersion(ctx.db, fila.version_id);
    await exigirHorario(ctx.db, modulo, personaId, inicio, ahora, sesionId);
  };

  return conCruce(explicar, () =>
    ctx.db.transaccion(async (tx) => {
      await soltarVencidas(tx, ahora);
      const [sesion] = await tx.consultar<SesionGuardada>(
        `select s.id, s.inscripcion_id, i.version_id, s.numero, s.inicia_en, s.minutos, s.estado,
                s.iniciada_en, s.falta_en, s.faltas, i.faltas as faltas_modulo, i.modalidad,
                i.estado as inscripcion_estado
         from sesiones s
         join inscripciones i on i.id = s.inscripcion_id
         where s.id = $1 and s.persona_id = $2
         for update of s, i`,
        [sesionId, personaId],
      );
      // La sesión de otra persona no existe para quien pide.
      if (!sesion) throw noEncontrado();
      if (sesion.inscripcion_estado === "abandonado") {
        throw rechazo("modulo_abandonado", MENSAJES.modulo_abandonado);
      }
      if (!REPROGRAMABLES.includes(sesion.estado)) {
        throw rechazo("no_reprogramable", MENSAJES.no_reprogramable);
      }
      const modulo = await moduloDeVersion(tx, sesion.version_id);
      if (modulo.profesionalEstado !== "activa")
        throw rechazo("profesional_baja", MENSAJES.profesional_baja);

      const regla = reglaDe(sesion, ahora);
      if (!regla.puede) throw rechazo(regla.motivo, MENSAJES[regla.motivo]);
      if (regla.cuentaComoFalta && datos.aceptaFalta !== true) {
        throw rechazo("cuenta_como_falta", MENSAJES.cuenta_como_falta);
      }
      if (
        inicio.getTime() === sesion.inicia_en.getTime() &&
        sesion.estado === "reservada"
      ) {
        throw noValido("Elige un horario distinto del actual.");
      }

      await retenerCasillas(
        tx,
        modulo.profesionalId,
        inicio,
        sesion.minutos,
      );
      await exigirHorario(tx, modulo, personaId, inicio, ahora, sesion.id);

      const suma = regla.cuentaComoFalta ? 1 : 0;
      // El pago sigue unido a esta sesión: se mueve con ella. Al reponer se
      // borra la falta anterior para que su plazo no se aplique a la fecha nueva.
      await tx.consultar(
        `update sesiones
         set inicia_en = $2, estado = 'reservada', iniciada_en = null,
             falta_en = null, reponer_hasta = null, faltas = faltas + $3
         where id = $1`,
        [sesion.id, inicio, suma],
      );
      if (suma) {
        await tx.consultar(
          "update inscripciones set faltas = faltas + 1 where id = $1",
          [sesion.inscripcion_id],
        );
      }

      await registrarCambio(tx, {
        quien: personaId,
        rol: "builder",
        accion: "sesion.reprogramar",
        objeto: `sesiones/${sesion.id}`,
        antes: {
          iniciaEn: sesion.inicia_en.toISOString(),
          estado: sesion.estado,
        },
        despues: {
          iniciaEn: inicio.toISOString(),
          cuentaComoFalta: regla.cuentaComoFalta,
        },
        en: ahora,
      });

      const [persona] = await tx.consultar<{ nombre: string | null }>(
        "select nombre from personas where id = $1",
        [personaId],
      );
      const clave = `${sesion.id}:${inicio.toISOString()}`;
      await avisarProfesional(tx, modulo, {
        sesionId: sesion.id,
        builder: persona?.nombre ?? "Builder",
        iniciaEn: inicio,
        numero: sesion.numero,
        clave: `nueva_reserva:${clave}`,
        ahora,
      });
      await encolarAviso(tx, {
        personaId,
        tipo: "sesion_pagada",
        datos: {
          sesionId: sesion.id,
          modulo: modulo.nombre,
          iniciaEn: inicio.toISOString(),
          numero: sesion.numero,
          total: modulo.sesiones,
        },
        clave: `sesion_pagada:${clave}`,
        programadoPara: ahora,
        ahora,
      });

      return {
        id: sesion.id,
        moduloId: modulo.moduloId,
        modulo: modulo.nombre,
        numero: sesion.numero,
        total: modulo.sesiones,
        iniciaEn: inicio.toISOString(),
        minutos: sesion.minutos,
        estado: "reservada" as const,
        retenidaHasta: null,
      };
    }),
  );
}

/* ---------- mis sesiones ---------- */

export async function misSesiones(ctx: Contexto & { identidad: Identidad }) {
  const ahora = ctx.reloj();
  const filas = await ctx.db.consultar<
    SesionGuardada & {
      modulo_id: string;
      modulo: string;
      total: number;
      profesional: string | null;
      retenida_hasta: Date | null;
      reponer_hasta: Date | null;
    }
  >(
    `select s.id, s.inscripcion_id, i.version_id, s.numero, s.inicia_en, s.minutos, s.estado,
            s.iniciada_en, s.falta_en, s.faltas, i.faltas as faltas_modulo, i.modalidad,
            i.estado as inscripcion_estado, s.retenida_hasta, s.reponer_hasta,
            v.modulo_id, v.nombre as modulo, v.sesiones as total, p.nombre as profesional
     from sesiones s
     join inscripciones i on i.id = s.inscripcion_id
     join versiones_modulo v on v.id = i.version_id
     join profesionales p on p.id = s.profesional_id
     where s.persona_id = $1
       and s.estado <> 'cancelada'
       and (s.estado <> 'retenida' or s.retenida_hasta > $2)
     order by s.inicia_en`,
    [ctx.identidad.id, ahora],
  );
  return {
    sesiones: filas.map((s) => {
      const estado: EstadoSesion = noSeRealizo(s, ahora)
        ? "no_iniciada"
        : s.estado;
      const regla =
        REPROGRAMABLES.includes(s.estado) &&
        s.inscripcion_estado !== "abandonado"
          ? reglaDe(s, ahora)
          : null;
      return {
        id: s.id,
        moduloId: s.modulo_id,
        modulo: s.modulo,
        profesional: s.profesional,
        numero: s.numero,
        total: s.total,
        iniciaEn: s.inicia_en.toISOString(),
        minutos: s.minutos,
        estado,
        retenidaHasta: s.retenida_hasta?.toISOString() ?? null,
        reponerHasta: s.reponer_hasta?.toISOString() ?? null,
        // Solo cuando la profesional la inició.
        puedeConfirmar: estado === "iniciada",
        reprogramar: !regla
          ? { puede: false, motivo: "no_reprogramable" }
          : regla.puede
            ? { puede: true, cuentaComoFalta: regla.cuentaComoFalta }
            : { puede: false, motivo: regla.motivo },
      };
    }),
  };
}

/* ---------- trabajo ---------- */

/** Devuelve a disponibles los horarios de las retenidas que no se pagaron a tiempo. */
export async function liberarRetenidas(ctx: Contexto) {
  await soltarVencidas(ctx.db, ctx.reloj());
}
