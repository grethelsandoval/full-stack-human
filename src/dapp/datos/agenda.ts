import { useState } from "react";
import {
  type Booking,
  loadAllBookings,
  sessionEnd,
  sessionStart,
} from "../bookings";
import { findModule, timeSlots, type TrainingModule } from "../catalog";
import { cercanos, reservables, type Intervalo } from "../../dominio/horarios";
import {
  aplicarReprogramacion,
  combineDateTime,
  isSelectableDay,
} from "../scheduling";
import type { BaseLocal } from "./base";

export interface Horario {
  moduleId: string;
  sessionAt: Date;
  timezone: string;
}

/** Lo que el builder puede elegir con su profesional. */
export interface Disponibilidad {
  /** Inicio de cada horario que se puede reservar, en orden. */
  horarios: Date[];
  /** Zona de la profesional, para mostrar también su hora. */
  zonaProfesional: string;
}

/** Otra persona tomó el horario mientras se elegía. */
export class HorarioOcupado extends Error {
  readonly horario: Date;
  /** Los 3 horarios libres más cercanos. */
  readonly cercanos: Date[];

  constructor(horario: Date, libres: Date[]) {
    super("Otra persona acaba de reservar este horario.");
    this.name = "HorarioOcupado";
    this.horario = horario;
    this.cercanos = cercanos(horario, libres);
  }
}

/** Elegir y cambiar el horario de una sesión. */
export interface DatosAgenda {
  /** Elegido y todavía sin pagar. Dura lo que dura la visita. */
  horario: Horario | null;
  /**
   * Horarios abiertos de la profesional del módulo, sin los ocupados por ella
   * ni por el builder. `cambiando` es la sesión que se va a mover, si la hay.
   */
  disponibles(modulo: TrainingModule, cambiando?: Booking): Disponibilidad;
  /** Guarda el horario mientras paga. Falla con `HorarioOcupado` si ya no está. */
  elegir(horario: Horario): Promise<void>;
  soltar(): Promise<void>;
  /**
   * Cambia la fecha según las reglas de faltas, sin cobrar de nuevo. Falla con
   * `HorarioOcupado` si el horario ya no está.
   */
  reprogramar(
    reserva: Booking,
    sessionAt: Date,
    timezone: string,
  ): Promise<void>;
}

/* ---------- versión local ---------- */

/**
 * Sin servidor no hay panel de la profesional: su zona es la de FSH y, si no
 * guardó casillas en este navegador, se ofrecen los horarios de siempre de
 * lunes a viernes, en la hora de quien mira.
 */
export const ZONA_PROFESIONAL_LOCAL = "America/La_Paz";
/** Lo que se guarda un horario mientras se paga (P3). */
const RETENCION_MS = 15 * 60_000;
const CLAVE_CASILLAS = "fsh-hub:casillas:v1";
const CLAVE_RETENCIONES = "fsh-hub:retenciones:v1";
const DIAS_VISIBLES = 45;
const ACTIVAS = new Set(["created", "funded", "approved"]);

interface Retencion {
  wallet: string;
  psicologa: string;
  sessionAt: string;
  minutos: number;
  venceEn: string;
}

function leer<T>(clave: string, vacio: T): T {
  try {
    const texto = window.localStorage.getItem(clave);
    return texto ? (JSON.parse(texto) as T) : vacio;
  } catch {
    return vacio;
  }
}

function escribir(clave: string, valor: unknown) {
  try {
    window.localStorage.setItem(clave, JSON.stringify(valor));
  } catch {
    /* sin almacenamiento: dura lo que dura la visita */
  }
}

/** Casillas abiertas de una profesional en este navegador (modo de prueba). */
export function guardarCasillasLocales(psicologa: string, casillas: Date[]) {
  escribir(CLAVE_CASILLAS, {
    ...leer<Record<string, string[]>>(CLAVE_CASILLAS, {}),
    [psicologa]: casillas.map((casilla) => casilla.toISOString()),
  });
}

function casillasDe(psicologa: string, ahora: Date): Date[] {
  const guardadas = leer<Record<string, string[]>>(CLAVE_CASILLAS, {})[
    psicologa
  ];
  if (guardadas) return guardadas.map((iso) => new Date(iso));
  const casillas: Date[] = [];
  const dia = new Date(ahora);
  for (let n = 0; n <= DIAS_VISIBLES; n++) {
    dia.setDate(dia.getDate() + 1);
    if (!isSelectableDay(dia, ahora)) continue;
    for (const { hour, minute } of timeSlots)
      casillas.push(combineDateTime(dia, hour, minute));
  }
  return casillas;
}

const psicologaDe = (booking: Booking) =>
  findModule(booking.moduleId)?.psychologist.name;

const intervalo = (booking: Booking): Intervalo => ({
  iniciaEn: sessionStart(booking),
  minutos:
    (sessionEnd(booking).getTime() - sessionStart(booking).getTime()) / 60_000,
});

/** Lo que ocupa tiempo: las sesiones de la profesional, las del builder y los horarios que otros están pagando. */
function ocupadas(
  psicologa: string,
  wallet: string,
  ahora: Date,
  cambiando?: Booking,
): Intervalo[] {
  const sesiones = loadAllBookings()
    .filter(
      (b) =>
        ACTIVAS.has(b.status) &&
        b.id !== cambiando?.id &&
        (b.wallet === wallet || psicologaDe(b) === psicologa),
    )
    .map(intervalo);
  const retenidas = leer<Retencion[]>(CLAVE_RETENCIONES, [])
    .filter(
      (r) =>
        r.wallet !== wallet &&
        r.psicologa === psicologa &&
        Date.parse(r.venceEn) > ahora.getTime(),
    )
    .map((r) => ({ iniciaEn: new Date(r.sessionAt), minutos: r.minutos }));
  return [...sesiones, ...retenidas];
}

function disponiblesLocal(
  modulo: TrainingModule,
  wallet: string,
  ahora: Date,
  cambiando?: Booking,
): Disponibilidad {
  const psicologa = modulo.psychologist.name;
  return {
    horarios: reservables({
      casillas: casillasDe(psicologa, ahora),
      sesiones: ocupadas(psicologa, wallet, ahora, cambiando),
      ahora,
      zonaProfesional: ZONA_PROFESIONAL_LOCAL,
      minutos: modulo.sessionMinutes,
    }),
    zonaProfesional: ZONA_PROFESIONAL_LOCAL,
  };
}

/** Comprueba, justo antes de guardar, que el horario siga libre. */
function exigirLibre(
  modulo: TrainingModule,
  wallet: string,
  sessionAt: Date,
  ahora: Date,
  cambiando?: Booking,
) {
  const { horarios } = disponiblesLocal(modulo, wallet, ahora, cambiando);
  if (!horarios.some((h) => h.getTime() === sessionAt.getTime()))
    throw new HorarioOcupado(sessionAt, horarios);
}

function retener(
  wallet: string,
  modulo: TrainingModule,
  sessionAt: Date,
  ahora: Date,
) {
  const vigentes = leer<Retencion[]>(CLAVE_RETENCIONES, []).filter(
    (r) => r.wallet !== wallet && Date.parse(r.venceEn) > ahora.getTime(),
  );
  escribir(CLAVE_RETENCIONES, [
    ...vigentes,
    {
      wallet,
      psicologa: modulo.psychologist.name,
      sessionAt: sessionAt.toISOString(),
      minutos: modulo.sessionMinutes,
      venceEn: new Date(ahora.getTime() + RETENCION_MS).toISOString(),
    },
  ]);
}

function liberar(wallet: string) {
  escribir(
    CLAVE_RETENCIONES,
    leer<Retencion[]>(CLAVE_RETENCIONES, []).filter((r) => r.wallet !== wallet),
  );
}

export function useAgendaLocal(base: BaseLocal): DatosAgenda {
  const [horario, setHorario] = useState<Horario | null>(null);
  const { direccion } = base;
  return {
    horario,
    disponibles: (modulo, cambiando) =>
      disponiblesLocal(modulo, direccion, new Date(), cambiando),
    async elegir(nuevo) {
      const modulo = findModule(nuevo.moduleId);
      if (!modulo) throw new Error("No encontramos este módulo.");
      const ahora = new Date();
      exigirLibre(modulo, direccion, nuevo.sessionAt, ahora);
      retener(direccion, modulo, nuevo.sessionAt, ahora);
      setHorario(nuevo);
    },
    async soltar() {
      liberar(direccion);
      setHorario(null);
    },
    async reprogramar(reserva, sessionAt, timezone) {
      const modulo = findModule(reserva.moduleId);
      if (!modulo) throw new Error("No encontramos este módulo.");
      const ahora = new Date();
      const nueva = aplicarReprogramacion(reserva, sessionAt, timezone, ahora);
      exigirLibre(modulo, direccion, sessionAt, ahora, reserva);
      base.guardarReserva(nueva);
    },
  };
}
