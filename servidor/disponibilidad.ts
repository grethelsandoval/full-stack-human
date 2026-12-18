/**
 * Calendario de la profesional: abre y cierra casillas de una hora.
 * Una sesión y el cierre de su casilla no pueden ganar los dos a la vez.
 */
import { desdeZona, enZona, semana } from "../src/dominio/horarios.ts";
import type { Db } from "./comun/db.ts";
import { conflicto, noValido, sinPermiso } from "./comun/errores.ts";
import type { Contexto, Identidad } from "./comun/tipos.ts";

const ZONA_POR_DEFECTO = "America/La_Paz";
const HORA_MS = 60 * 60 * 1000;
const DIA_MS = 24 * HORA_MS;
/** Inclusive: la grilla va de las 8:00 a las 20:00, como el tablero. */
const PRIMERA_HORA = 8;
const ULTIMA_HORA = 20;
const HORAS = Array.from({ length: ULTIMA_HORA - PRIMERA_HORA + 1 }, (_, i) =>
  `${String(PRIMERA_HORA + i).padStart(2, "0")}:00`,
);

const MENSAJES = {
  enPunto: "Los horarios son de una hora en punto.",
  semana: "Los horarios son de lunes a viernes.",
  rango: "Los horarios van de las 8:00 a las 20:00.",
  pasada: "Ese horario ya pasó. Solo puedes abrir horarios futuros.",
  conSesion: "Esa casilla tiene una sesión. No se puede cambiar.",
  fecha: "Indica el horario con su fecha y hora.",
  abierta: "Indica si la casilla queda abierta.",
  semanaFecha: "Indica la semana con una fecha.",
} as const;

const FECHA =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;
const DIA = /^\d{4}-\d{2}-\d{2}$/;

/** Estados que se ven en la grilla. Una retenida vencida no cuenta. */
const VISIBLES = [
  "retenida",
  "reservada",
  "iniciada",
  "confirmada",
  "sin_respuesta",
  "no_iniciada",
  "falta",
] as const;

type ConIdentidad = Contexto & { identidad: Identidad };

interface SesionFila {
  id: string;
  inicia_en: Date;
  minutos: number;
  estado: string;
  iniciada_en: Date | null;
  confirmada_en: Date | null;
  retenida_hasta: Date | null;
}

export interface SesionDeCasilla {
  id: string;
  iniciaEn: string;
  minutos: number;
  estado: string;
  iniciadaEn: string | null;
  confirmadaEn: string | null;
}

export interface CasillaVista {
  iniciaEn: string;
  dia: string;
  hora: string;
  abierta: boolean;
  pasada: boolean;
  sesion: SesionDeCasilla | null;
}

function idPropio(ctx: ConIdentidad) {
  if (ctx.identidad.rol !== "profesional" || !ctx.identidad.profesionalId) {
    throw sinPermiso();
  }
  return ctx.identidad.profesionalId;
}

function leerFecha(valor: unknown) {
  if (typeof valor !== "string" || !FECHA.test(valor)) throw noValido(MENSAJES.fecha);
  const fecha = new Date(valor);
  if (Number.isNaN(fecha.getTime())) throw noValido(MENSAJES.fecha);
  return fecha;
}

function sumarDias(dia: string, cantidad: number) {
  return new Date(Date.parse(`${dia}T00:00:00.000Z`) + cantidad * DIA_MS)
    .toISOString()
    .slice(0, 10);
}

/** Una hora en punto, de lunes a viernes, entre las 8:00 y las 20:00, y futura. */
function exigirEditable(inicio: Date, zona: string, ahora: Date) {
  const local = enZona(inicio, zona);
  const exacta = desdeZona(local.dia, local.hora, zona);
  if (exacta.getTime() !== inicio.getTime() || !local.hora.endsWith(":00")) {
    throw noValido(MENSAJES.enPunto);
  }
  if (local.diaSemana > 5) throw noValido(MENSAJES.semana);
  if (local.hora < HORAS[0] || local.hora > HORAS[HORAS.length - 1]) {
    throw noValido(MENSAJES.rango);
  }
  if (inicio.getTime() <= ahora.getTime()) throw noValido(MENSAJES.pasada);
}

async function zonaDe(db: Db, profesionalId: string) {
  const [fila] = await db.consultar<{ zona: string | null }>(
    "select zona from profesionales where id = $1",
    [profesionalId],
  );
  if (!fila) throw sinPermiso();
  return fila.zona ?? ZONA_POR_DEFECTO;
}

function vigente(sesion: SesionFila, ahora: Date) {
  if (sesion.estado !== "retenida") return true;
  return (
    sesion.retenida_hasta !== null &&
    sesion.retenida_hasta.getTime() > ahora.getTime()
  );
}

/** La sesión cubre esta casilla de una hora. Terminar justo al empezar no cuenta. */
function cubre(sesion: SesionFila, inicio: number) {
  const desde = sesion.inicia_en.getTime();
  const hasta = desde + sesion.minutos * 60_000;
  return desde < inicio + HORA_MS && inicio < hasta;
}

async function haySesion(
  db: Db,
  profesionalId: string,
  inicio: Date,
  ahora: Date,
) {
  const filas = await db.consultar<{ id: string }>(
    `select id from sesiones
     where profesional_id = $1
       and estado in ('retenida', 'reservada', 'iniciada', 'confirmada', 'sin_respuesta')
       and (estado <> 'retenida' or retenida_hasta > $2)
       and inicia_en < $3
       and inicia_en + (minutos * interval '1 minute') > $4`,
    [profesionalId, ahora, new Date(inicio.getTime() + HORA_MS), inicio],
  );
  return filas.length > 0;
}

function referenciaDe(valor: string | null, zona: string, ahora: Date) {
  if (valor === null || valor === "") return ahora;
  if (!DIA.test(valor)) throw noValido(MENSAJES.semanaFecha);
  const fecha = desdeZona(valor, "12:00", zona);
  if (enZona(fecha, zona).dia !== valor) throw noValido(MENSAJES.semanaFecha);
  return fecha;
}

export async function verCalendario(
  ctx: ConIdentidad,
  semanaPedida: string | null,
) {
  const profesionalId = idPropio(ctx);
  const zona = await zonaDe(ctx.db, profesionalId);
  const ahora = ctx.reloj();
  const vista = semana(referenciaDe(semanaPedida, zona, ahora), zona);
  const actual = semana(ahora, zona);
  const dias = vista.dias.slice(0, 5);
  const desde = desdeZona(dias[0], "00:00", zona);
  const hasta = desdeZona(sumarDias(dias[4], 1), "00:00", zona);

  const [abiertas, sesiones] = await Promise.all([
    ctx.db.consultar<{ inicia_en: Date }>(
      `select inicia_en from casillas
       where profesional_id = $1 and inicia_en >= $2 and inicia_en < $3`,
      [profesionalId, desde, hasta],
    ),
    ctx.db.consultar<SesionFila>(
      `select id, inicia_en, minutos, estado, iniciada_en, confirmada_en, retenida_hasta
       from sesiones
       where profesional_id = $1
         and estado in (${VISIBLES.map((estado) => `'${estado}'`).join(", ")})
         and inicia_en < $3
         and inicia_en + (minutos * interval '1 minute') > $2`,
      [profesionalId, desde, hasta],
    ),
  ]);
  const abiertasEn = new Set(abiertas.map((fila) => fila.inicia_en.getTime()));
  const visibles = sesiones.filter((sesion) => vigente(sesion, ahora));

  const casillas: CasillaVista[] = [];
  for (const dia of dias) {
    for (const hora of HORAS) {
      const inicio = desdeZona(dia, hora, zona);
      const momento = inicio.getTime();
      const sesion =
        visibles
          .filter((candidata) => cubre(candidata, momento))
          .sort(
            (a, b) => VISIBLES.indexOf(a.estado as (typeof VISIBLES)[number]) -
              VISIBLES.indexOf(b.estado as (typeof VISIBLES)[number]),
          )[0] ?? null;
      casillas.push({
        iniciaEn: inicio.toISOString(),
        dia: enZona(inicio, zona).dia,
        hora: enZona(inicio, zona).hora,
        abierta: abiertasEn.has(momento),
        pasada: momento <= ahora.getTime(),
        sesion: sesion
          ? {
              id: sesion.id,
              iniciaEn: sesion.inicia_en.toISOString(),
              minutos: sesion.minutos,
              estado: sesion.estado,
              iniciadaEn: sesion.iniciada_en?.toISOString() ?? null,
              confirmadaEn: sesion.confirmada_en?.toISOString() ?? null,
            }
          : null,
      });
    }
  }

  return {
    zona,
    ahora: ahora.toISOString(),
    lunes: dias[0],
    dias,
    horas: HORAS,
    anterior: dias[0] > actual.dias[0] ? sumarDias(dias[0], -7) : null,
    siguiente: sumarDias(dias[0], 7),
    casillas,
  };
}

function leerCambio(cuerpo: unknown) {
  if (typeof cuerpo !== "object" || cuerpo === null) {
    throw noValido(MENSAJES.fecha);
  }
  const datos = cuerpo as { iniciaEn?: unknown; abierta?: unknown };
  if (typeof datos.abierta !== "boolean") throw noValido(MENSAJES.abierta);
  return { inicio: leerFecha(datos.iniciaEn), abierta: datos.abierta };
}

export async function fijarCasilla(ctx: ConIdentidad, cuerpo: unknown) {
  const profesionalId = idPropio(ctx);
  const { inicio, abierta } = leerCambio(cuerpo);
  const zona = await zonaDe(ctx.db, profesionalId);
  const ahora = ctx.reloj();
  exigirEditable(inicio, zona, ahora);

  await ctx.db.transaccion(async (tx) => {
    const [casilla] = await tx.consultar<{ id: string }>(
      `select id from casillas
       where profesional_id = $1 and inicia_en = $2
       for update`,
      [profesionalId, inicio],
    );
    if (await haySesion(tx, profesionalId, inicio, ahora)) {
      throw conflicto(MENSAJES.conSesion);
    }
    if (abierta) {
      await tx.consultar(
        `insert into casillas (profesional_id, inicia_en)
         values ($1, $2)
         on conflict (profesional_id, inicia_en) do nothing`,
        [profesionalId, inicio],
      );
      return;
    }
    if (casilla) {
      await tx.consultar("delete from casillas where id = $1", [casilla.id]);
    }
  });

  return { iniciaEn: inicio.toISOString(), abierta };
}
