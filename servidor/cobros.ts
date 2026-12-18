/**
 * Cobros de la profesional, solo lectura. El saldo suma el monto fijo en
 * bolivianos guardado al pagar, por cada sesión liberada a su favor.
 */
import { sinPermiso } from "./comun/errores.ts";
import type { Db } from "./comun/db.ts";
import type { Contexto, Identidad } from "./comun/tipos.ts";

type ConIdentidad = Contexto & { identidad: Identidad };

const ZONA = "America/La_Paz";

export type EstadoCobro = "disponible" | "por_liberar" | "congelado";

export interface MovimientoCobro {
  id: string;
  /** «Builder Ejemplo · Nombre del módulo». */
  titulo: string;
  /** Inicio de la sesión, en UTC. Nulo si todavía no tiene horario. */
  fecha: string | null;
  numero: number;
  total: number;
  estado: EstadoCobro;
  /** Centavos de Bs de esa sesión, los guardados al pagar. */
  centavos: number;
}

export interface CobrosDeProfesional {
  moneda: "BOB";
  /** Sesiones liberadas a su favor, sin las devueltas. */
  disponible: number;
  /** Pagadas, sin liberar y sin un reporte abierto. */
  porLiberar: number;
  /** Pagadas, con un reporte abierto. */
  congelado: number;
  /** Lo que fija hoy administración. No cambia lo ya pagado. */
  montoPorSesion: number | null;
  zona: string;
  movimientos: MovimientoCobro[];
}

interface PagoFila {
  id: string;
  alcance: "sesion" | "completo";
  estado: string;
  pago_profesional_bs: number;
  sesion_id: string | null;
  inscripcion_id: string;
  modulo: string;
  total: number;
  builder: string | null;
}

interface LiberacionFila {
  pago_id: string;
  sesion_id: string;
  motivo: string;
}

interface SesionFila {
  id: string;
  inscripcion_id: string;
  numero: number;
  inicia_en: Date;
  estado: string;
  reporte: boolean;
}

function numerosDe(motivo: string): number[] {
  const lista = motivo.split(":")[1] ?? "";
  return lista
    .split(",")
    .map(Number)
    .filter((n) => Number.isSafeInteger(n) && n > 0);
}

function nombreDe(builder: string | null) {
  const nombre = builder?.trim() ?? "";
  return nombre === "" ? "Sin completar" : nombre;
}

function iso(fecha: Date) {
  return new Date(fecha).toISOString();
}

function elegir(filas: SesionFila[] | undefined) {
  if (!filas || filas.length === 0) return undefined;
  const vivas = filas.filter(
    (fila) => fila.estado !== "perdida" && fila.estado !== "cancelada",
  );
  const pool = vivas.length > 0 ? vivas : filas;
  return [...pool].sort(
    (a, b) => b.inicia_en.getTime() - a.inicia_en.getTime(),
  )[0];
}

function armar(
  pagos: PagoFila[],
  liberaciones: LiberacionFila[],
  sesiones: SesionFila[],
): { disponible: number; porLiberar: number; congelado: number; movimientos: MovimientoCobro[] } {
  const porPago = new Map<string, LiberacionFila[]>();
  for (const fila of liberaciones) {
    const lista = porPago.get(fila.pago_id) ?? [];
    lista.push(fila);
    porPago.set(fila.pago_id, lista);
  }
  const numeroDeSesion = new Map(
    sesiones.map((fila) => [fila.id, fila.numero]),
  );
  const porNumero = new Map<string, Map<number, SesionFila[]>>();
  for (const fila of sesiones) {
    const deInscripcion = porNumero.get(fila.inscripcion_id) ?? new Map();
    const grupo = deInscripcion.get(fila.numero) ?? [];
    grupo.push(fila);
    deInscripcion.set(fila.numero, grupo);
    porNumero.set(fila.inscripcion_id, deInscripcion);
  }

  const movimientos: MovimientoCobro[] = [];
  for (const pago of pagos) {
    const propias = porPago.get(pago.id) ?? [];
    const devueltas = new Set<number>();
    const aFavor = new Set<number>();
    for (const fila of propias) {
      const cubre = numerosDe(fila.motivo);
      const numeros =
        cubre.length > 0
          ? cubre
          : [numeroDeSesion.get(fila.sesion_id)].filter(
              (n): n is number => n !== undefined,
            );
      for (const numero of numeros) {
        if (fila.motivo.startsWith("devolver:")) devueltas.add(numero);
        else aFavor.add(numero);
      }
    }

    const total =
      Number.isInteger(pago.total) && pago.total > 0 ? pago.total : 0;
    const deLaSesion =
      pago.alcance === "sesion"
        ? [numeroDeSesion.get(pago.sesion_id ?? "")].filter(
            (n): n is number => n !== undefined,
          )
        : Array.from({ length: total }, (_, i) => i + 1);
    const grupos = porNumero.get(pago.inscripcion_id);

    for (const numero of deLaSesion) {
      if (devueltas.has(numero)) continue;
      const filas = grupos?.get(numero);
      const estado: EstadoCobro =
        aFavor.has(numero) || pago.estado === "liberado"
          ? "disponible"
          : filas?.some((fila) => fila.reporte)
            ? "congelado"
            : "por_liberar";
      const sesion = elegir(filas);
      movimientos.push({
        id: `${pago.id}:${numero}`,
        titulo: `${nombreDe(pago.builder)} · ${pago.modulo}`,
        fecha: sesion ? iso(sesion.inicia_en) : null,
        numero,
        total,
        estado,
        centavos: pago.pago_profesional_bs,
      });
    }
  }

  movimientos.sort((a, b) => {
    if (a.fecha === b.fecha) return b.numero - a.numero;
    if (a.fecha === null) return 1;
    if (b.fecha === null) return -1;
    return a.fecha < b.fecha ? 1 : -1;
  });

  const suma = (estado: EstadoCobro) =>
    movimientos
      .filter((movimiento) => movimiento.estado === estado)
      .reduce((total, movimiento) => total + movimiento.centavos, 0);

  return {
    disponible: suma("disponible"),
    porLiberar: suma("por_liberar"),
    congelado: suma("congelado"),
    movimientos,
  };
}

async function leerPagos(db: Db, profesionalId: string) {
  return db.consultar<PagoFila>(
    `select p.id, p.alcance, p.estado, p.pago_profesional_bs, p.sesion_id,
            p.inscripcion_id, v.nombre as modulo, v.sesiones as total,
            pe.nombre as builder
     from pagos p
     join inscripciones i on i.id = p.inscripcion_id
     join versiones_modulo v on v.id = i.version_id
     join modulos m on m.id = v.modulo_id
     left join personas pe on pe.id = p.persona_id
     where m.profesional_id = $1
       and p.estado in ('protegido', 'parcial', 'congelado', 'liberado')`,
    [profesionalId],
  );
}

/** Su saldo y cada movimiento. No incluye lo que pagó el builder ni lo devuelto. */
export async function verCobros(ctx: ConIdentidad): Promise<CobrosDeProfesional> {
  const profesionalId = ctx.identidad.profesionalId;
  if (ctx.identidad.rol !== "profesional" || !profesionalId) throw sinPermiso();

  const [profesional] = await ctx.db.consultar<{ zona: string | null }>(
    "select zona from profesionales where id = $1",
    [profesionalId],
  );
  const [ajuste] = await ctx.db.consultar<{ pago_profesional_bs: number | null }>(
    "select pago_profesional_bs from ajustes where id = true",
  );
  const zona = profesional?.zona?.trim() || ZONA;
  const montoPorSesion = ajuste?.pago_profesional_bs ?? null;
  const pagos = await leerPagos(ctx.db, profesionalId);
  if (pagos.length === 0) {
    return {
      moneda: "BOB",
      disponible: 0,
      porLiberar: 0,
      congelado: 0,
      montoPorSesion,
      zona,
      movimientos: [],
    };
  }

  const inscripciones = [...new Set(pagos.map((pago) => pago.inscripcion_id))];
  const pagoIds = pagos.map((pago) => pago.id);
  const [liberaciones, sesiones] = await Promise.all([
    ctx.db.consultar<LiberacionFila>(
      `select pago_id, sesion_id, motivo from liberaciones
       where pago_id = any($1::uuid[])`,
      [pagoIds],
    ),
    ctx.db.consultar<SesionFila & { reporte: boolean }>(
      `select s.id, s.inscripcion_id, s.numero, s.inicia_en, s.estado,
              exists (
                select 1 from casos c
                where c.sesion_id = s.id and c.estado <> 'cerrado'
              ) as reporte
       from sesiones s
       where s.inscripcion_id = any($1::uuid[])`,
      [inscripciones],
    ),
  ]);

  const cuentas = armar(
    pagos,
    liberaciones,
    sesiones.map((fila) => ({
      ...fila,
      inicia_en: new Date(fila.inicia_en),
      reporte: fila.reporte === true,
    })),
  );
  return { moneda: "BOB", montoPorSesion, zona, ...cuentas };
}
