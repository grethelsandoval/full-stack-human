/**
 * Cifras de administración. Lee las filas y las cuenta con las reglas de
 * `src/dapp/admin.ts`: así el SQL no puede discrepar de esas reglas.
 * La respuesta son números y fechas. Nunca nombres, correos ni pruebas.
 */
import {
  activity,
  metrics,
  type Currency,
  type Enrollment,
  type Payment,
  type Platform,
  type Range,
  type Session,
} from "../src/dapp/admin.ts";
import type { Contexto } from "./comun/tipos.ts";

export interface DineroMoneda {
  protegido: number;
  liberado: number;
}

export interface Cifras {
  desde: string | null;
  hasta: string | null;
  profesionales: number;
  sesiones: number;
  /** Builders con cuenta, hayan pagado o no. Sin el equipo ni las borradas. */
  registrados: number;
  checkCompleto: number;
  inscritos: number;
  tomandoModulos: number;
  /** USDC no se suma con bolivianos ni pesos. */
  dinero: Record<Currency | "USDC", DineroMoneda>;
  faltas: number;
  modulosAbandonados: number;
  certificados: number;
}

const CHECK: Record<string, Platform["students"][number]["check"]> = {
  sin_empezar: "sin empezar",
  en_curso: "a medias",
  completada: "terminado",
};

const MODULO: Record<string, Enrollment["status"]> = {
  en_curso: "en curso",
  terminado: "terminado",
  abandonado: "abandonado",
};

interface FilaSesion {
  persona_id: string;
  estado: string;
  iniciada_en: Date | string | null;
  pagada: boolean;
}

interface FilaPago {
  id: string;
  moneda: string;
  monto: number;
  estado: string;
  creado_en: Date | string;
}

interface FilaLiberacion {
  pago_id: string;
  monto: number;
  liberada_en: Date | string;
  motivo: string;
}

const iso = (fecha: Date | string) =>
  (fecha instanceof Date ? fecha : new Date(fecha)).toISOString();

function esFiat(valor: string): valor is Currency {
  return valor === "BOB" || valor === "ARS";
}

/** Confirmada o sin respuesta: se dio. La falta se pagó, pero no se dio. */
function estadoDe(fila: FilaSesion): Session["status"] {
  if (
    fila.estado === "confirmada" ||
    fila.estado === "sin_respuesta" ||
    fila.estado === "falta"
  ) {
    return "released";
  }
  if (fila.estado === "retenida" || !fila.pagada) return "created";
  return "funded";
}

function aSesion(fila: FilaSesion): Session {
  return {
    studentId: fila.persona_id,
    status: estadoDe(fila),
    startedAt: fila.iniciada_en ? iso(fila.iniciada_en) : undefined,
    studentAbsent: fila.estado === "falta" ? true : undefined,
  };
}

export async function verMetricas(
  { db }: Contexto,
  rango: Range = {},
): Promise<Cifras> {
  const [
    profesionales,
    checks,
    sesiones,
    quienesPagaron,
    inscripciones,
    pagos,
    liberaciones,
    faltas,
    certificados,
    [{ registrados }],
  ] = await Promise.all([
    db.consultar<{ estado: Platform["psychologists"][number]["status"] }>(
      "select estado from profesionales",
    ),
    db.consultar<{ id: string; estado: string }>(
      `select e.persona_id as id, e.estado
       from estado_pruebas e
       where e.prueba = 'check'
         and not exists (
           select 1 from profesionales p where p.persona_id = e.persona_id
         )`,
    ),
    db.consultar<FilaSesion>(
      `select s.persona_id, s.estado, s.iniciada_en,
              exists (
                select 1 from pagos p
                where p.estado <> 'creado'
                  and (
                    p.sesion_id = s.id
                    or (p.alcance = 'completo' and p.inscripcion_id = s.inscripcion_id)
                  )
              ) as pagada
       from sesiones s`,
    ),
    db.consultar<{ persona_id: string }>(
      `select distinct persona_id from pagos
       where estado <> 'creado' and persona_id is not null`,
    ),
    db.consultar<{ persona_id: string; estado: string }>(
      "select persona_id, estado from inscripciones",
    ),
    db.consultar<FilaPago>(
      `select id, moneda, monto, estado, creado_en from pagos
       where estado <> 'creado'`,
    ),
    db.consultar<FilaLiberacion>(
      `select pago_id, monto, liberada_en, motivo from liberaciones
       where estado = 'liberada' and liberada_en is not null`,
    ),
    db.consultar<{ falta_en: Date | string }>(
      "select falta_en from sesiones where falta_en is not null",
    ),
    db.consultar<{ id: string }>("select id from certificados"),
    db.consultar<{ registrados: number }>(
      `select count(*) as registrados
       from personas x
       where x.borrada_en is null
         and not exists (
           select 1 from administradores a where a.correo = x.correo
         )
         and not exists (
           select 1 from profesionales p
           where p.persona_id = x.id or p.correo = x.correo
         )`,
    ),
  ]);

  const porPago = new Map<string, Payment["releases"]>();
  const devueltoPorPago = new Map<string, number>();
  for (const fila of liberaciones) {
    // A refund is not money released to the professional.
    if (fila.motivo.startsWith("devolver:")) {
      devueltoPorPago.set(
        fila.pago_id,
        (devueltoPorPago.get(fila.pago_id) ?? 0) + fila.monto,
      );
      continue;
    }
    const lista = porPago.get(fila.pago_id) ?? [];
    lista.push({ at: iso(fila.liberada_en), amount: fila.monto });
    porPago.set(fila.pago_id, lista);
  }

  const payments: Payment[] = [];
  // `activity` only knows BOB and ARS. USDC uses that same split in its own
  // call, labeled as BOB so the amounts stay out of the fiat totals.
  const pagosUsdc: Payment[] = [];
  for (const pago of pagos) {
    const releases = porPago.get(pago.id) ?? [];
    const liberado = releases.reduce((suma, item) => suma + item.amount, 0);
    const devueltoEnFilas = devueltoPorPago.get(pago.id) ?? 0;
    const devueltoPorEstado =
      pago.estado === "devuelto" ? Math.max(0, pago.monto - liberado) : 0;
    const item = {
      paidAt: iso(pago.creado_en),
      amount: pago.monto,
      releases,
      refunded: Math.max(devueltoEnFilas, devueltoPorEstado),
    };
    if (pago.moneda === "USDC") {
      pagosUsdc.push({ ...item, currency: "BOB" });
    } else if (esFiat(pago.moneda)) {
      payments.push({ ...item, currency: pago.moneda });
    }
  }

  const sessions = sesiones.map(aSesion);
  const ya = new Set(
    sessions.filter((s) => s.status !== "created").map((s) => s.studentId),
  );
  for (const { persona_id } of quienesPagaron) {
    if (!ya.has(persona_id)) {
      sessions.push({ studentId: persona_id, status: "funded" });
    }
  }

  const students = checks.flatMap((fila) => {
    const check = CHECK[fila.estado];
    return check ? [{ id: fila.id, check }] : [];
  });
  const enrollments = inscripciones.flatMap((fila) => {
    const status = MODULO[fila.estado];
    return status ? [{ studentId: fila.persona_id, status }] : [];
  });

  const cuentas = metrics(
    {
      psychologists: profesionales.map((fila) => ({ status: fila.estado })),
      students,
      sessions,
      enrollments,
    },
    rango,
  );
  const movimiento = activity(
    {
      payments,
      absences: faltas.map((fila) => iso(fila.falta_en)),
      enrollments,
      certificates: certificados.length,
    },
    rango,
  );
  const usdc = activity(
    { payments: pagosUsdc, absences: [], enrollments: [], certificates: 0 },
    rango,
  ).money.BOB;

  return {
    desde: rango.from ?? null,
    hasta: rango.to ?? null,
    profesionales: cuentas.psychologists,
    sesiones: cuentas.sessionsGiven,
    registrados,
    checkCompleto: cuentas.onboarded,
    inscritos: cuentas.enrolled,
    tomandoModulos: cuentas.takingModules,
    dinero: {
      BOB: {
        protegido: movimiento.money.BOB.held,
        liberado: movimiento.money.BOB.released,
      },
      ARS: {
        protegido: movimiento.money.ARS.held,
        liberado: movimiento.money.ARS.released,
      },
      USDC: { protegido: usdc.held, liberado: usdc.released },
    },
    faltas: movimiento.absences,
    modulosAbandonados: movimiento.abandonedModules,
    certificados: movimiento.certificates,
  };
}
