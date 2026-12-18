/**
 * Semana y detalle de la profesional. Iniciar y registrar la falta siguen
 * en `confirmacion.ts`: aquí solo se lee, con la hora de `contexto.reloj`.
 *
 * Una reservada que ya pasó el margen se muestra como no iniciada, igual que
 * en la lista del builder. Quien la deja así en la base es la tarea
 * programada, no esta lectura.
 */
import { fechaLarga } from "../src/dominio/avisos.ts";
import type { EstadoSesion } from "../src/dominio/certificados.ts";
import { desdeZona, enZona, semana } from "../src/dominio/horarios.ts";
import type { EstadoPago } from "../src/dominio/pagos.ts";
import type { Db } from "./comun/db.ts";
import { noEncontrado, sinPermiso } from "./comun/errores.ts";
import type { Contexto, Identidad } from "./comun/tipos.ts";
import { PLAZOS } from "./confirmacion.ts";

const ZONA_POR_DEFECTO = "America/La_Paz";
const MINUTO_MS = 60_000;
const DIA_MS = 24 * 60 * MINUTO_MS;
/** La sala se abre 10 minutos antes, como CP-H-03. */
const SALA_ANTES_MIN = 10;

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Las que ocupan un lugar en la semana. Una retenida todavía no es una sesión. */
const LISTADAS = [
  "reservada",
  "iniciada",
  "confirmada",
  "sin_respuesta",
  "no_iniciada",
  "falta",
  "perdida",
] as const satisfies readonly EstadoSesion[];

const RETENIDOS: readonly EstadoPago[] = ["protegido", "parcial"];

type ConIdentidad = Contexto & { identidad: Identidad };

interface FilaSemana {
  id: string;
  inicia_en: Date;
  minutos: number;
  estado: EstadoSesion;
  numero: number;
  modulo: string;
  total: number | null;
  builder: string | null;
  zona_builder: string | null;
}

interface FilaDetalle extends FilaSemana {
  iniciada_en: Date | null;
  falta_en: Date | null;
  sala_meet: string | null;
  zona_prof: string | null;
  inscripcion_id: string;
}

interface FilaPago {
  estado: EstadoPago;
  pago_profesional_bs: number | string | null;
  liberacion: "pendiente" | "liberada" | "fallida" | null;
}

function idPropio(ctx: ConIdentidad) {
  if (ctx.identidad.rol !== "profesional" || !ctx.identidad.profesionalId) {
    throw sinPermiso();
  }
  return ctx.identidad.profesionalId;
}

function zonaDe(valor: string | null) {
  return valor && valor.trim() !== "" ? valor : ZONA_POR_DEFECTO;
}

function nombreDe(valor: string | null) {
  const limpio = valor?.trim();
  return limpio ? limpio : "Sin completar";
}

function sumarDias(dia: string, cantidad: number) {
  return new Date(Date.parse(`${dia}T00:00:00.000Z`) + cantidad * DIA_MS)
    .toISOString()
    .slice(0, 10);
}

function centavosDe(valor: number | string | null) {
  if (valor === null) return null;
  const numero = typeof valor === "number" ? valor : Number(valor);
  return Number.isSafeInteger(numero) ? numero : null;
}

/** Pasados más de 5 minutos sin inicio, se ve como no realizada. */
function estadoVisible(estado: EstadoSesion, inicia: Date, ahora: Date): EstadoSesion {
  if (
    estado === "reservada" &&
    ahora.getTime() > inicia.getTime() + PLAZOS.margenInicioMin * MINUTO_MS
  ) {
    return "no_iniciada";
  }
  return estado;
}

function puedeIniciar(
  estado: EstadoSesion,
  inicia: Date,
  ahora: Date,
  pagoRetenido: boolean,
) {
  if (estado !== "reservada" || !pagoRetenido) return false;
  const desfase = ahora.getTime() - inicia.getTime();
  return Math.abs(desfase) <= PLAZOS.margenInicioMin * MINUTO_MS;
}

function salaAbierta(inicia: Date, minutos: number, ahora: Date, sala: string | null) {
  if (!sala) return false;
  const desde = inicia.getTime() - SALA_ANTES_MIN * MINUTO_MS;
  const hasta = inicia.getTime() + minutos * MINUTO_MS;
  return ahora.getTime() >= desde && ahora.getTime() < hasta;
}

function puedeRegistrarFalta(
  estado: EstadoSesion,
  inicia: Date,
  iniciadaEn: Date | null,
  ahora: Date,
  casoAbierto: boolean,
) {
  if (estado !== "iniciada" || !iniciadaEn || casoAbierto) return false;
  if (ahora.getTime() < inicia.getTime() + PLAZOS.faltaDesdeMin * MINUTO_MS) return false;
  const limite = iniciadaEn.getTime() + PLAZOS.respuestaHoras * 60 * MINUTO_MS;
  return ahora.getTime() < limite;
}

function textoPago(
  visible: EstadoSesion,
  pago: FilaPago | null,
): string | null {
  if (!pago) return null;
  if (pago.liberacion === "liberada" || pago.estado === "liberado") return "En tu saldo";
  if (visible === "no_iniciada") return "Pasa a la nueva fecha";
  if (pago.liberacion === "pendiente" || pago.liberacion === "fallida") {
    return "Por liberar";
  }
  return "Pago protegido";
}

async function zonaProfesional(db: Db, profesionalId: string) {
  const [fila] = await db.consultar<{ zona: string | null }>(
    "select zona from profesionales where id = $1",
    [profesionalId],
  );
  if (!fila) throw sinPermiso();
  return zonaDe(fila.zona);
}

async function pagoDe(db: Db, sesionId: string, inscripcionId: string) {
  const [pago] = await db.consultar<FilaPago>(
    `select p.estado, p.pago_profesional_bs, l.estado as liberacion
     from pagos p
     left join liberaciones l on l.pago_id = p.id and l.sesion_id = $1
     where p.estado <> 'devuelto'
       and ((p.alcance = 'sesion' and p.sesion_id = $1)
         or (p.alcance = 'completo' and p.inscripcion_id = $2))
     order by p.creado_en desc
     limit 1`,
    [sesionId, inscripcionId],
  );
  return pago ?? null;
}

async function tieneCasoAbierto(db: Db, sesionId: string) {
  const filas = await db.consultar(
    "select 1 from casos where sesion_id = $1 and estado <> 'cerrado' limit 1",
    [sesionId],
  );
  return filas.length > 0;
}

function horasDe(inicia: Date, zona: string, zonaBuilder: string) {
  return {
    hora: enZona(inicia, zona).hora,
    horaAlumno: enZona(inicia, zonaBuilder).hora,
  };
}

/** La semana en curso, de lunes a viernes, en la zona de la profesional. */
export async function verSemana(ctx: ConIdentidad) {
  const profesionalId = idPropio(ctx);
  const zona = await zonaProfesional(ctx.db, profesionalId);
  const ahora = ctx.reloj();
  const dias = semana(ahora, zona).dias.slice(0, 5);
  const desde = desdeZona(dias[0], "00:00", zona);
  const hasta = desdeZona(sumarDias(dias[4], 1), "00:00", zona);
  const marcas = LISTADAS.map((_, i) => `$${i + 4}`).join(", ");
  const filas = await ctx.db.consultar<FilaSemana>(
    `select s.id, s.inicia_en, s.minutos, s.estado, s.numero,
            v.nombre as modulo, v.sesiones as total,
            pe.nombre as builder, pe.zona as zona_builder
     from sesiones s
     join inscripciones i on i.id = s.inscripcion_id
     join versiones_modulo v on v.id = i.version_id
     join personas pe on pe.id = s.persona_id
     where s.profesional_id = $1
       and s.inicia_en >= $2
       and s.inicia_en < $3
       and s.estado in (${marcas})
     order by s.inicia_en`,
    [profesionalId, desde, hasta, ...LISTADAS],
  );

  const porDia = new Map(dias.map((dia) => [dia, [] as ReturnType<typeof sesionDe>[]]));
  for (const fila of filas) {
    const local = enZona(fila.inicia_en, zona).dia;
    const lista = porDia.get(local);
    if (lista) lista.push(sesionDe(fila, zona, ahora));
  }

  return {
    zona,
    ahora: ahora.toISOString(),
    hoy: enZona(ahora, zona).dia,
    lunes: dias[0],
    dias: dias.map((dia) => ({ dia, sesiones: porDia.get(dia) ?? [] })),
  };
}

function sesionDe(fila: FilaSemana, zona: string, ahora: Date) {
  const zonaBuilder = zonaDe(fila.zona_builder);
  return {
    id: fila.id,
    iniciaEn: fila.inicia_en.toISOString(),
    minutos: fila.minutos,
    estado: estadoVisible(fila.estado, fila.inicia_en, ahora),
    numero: fila.numero,
    total: fila.total ?? 0,
    modulo: fila.modulo,
    builder: nombreDe(fila.builder),
    ...horasDe(fila.inicia_en, zona, zonaBuilder),
  };
}

/** El detalle, si la sesión es de quien pide. Si no, como si no existiera. */
export async function verSesion(ctx: ConIdentidad, sesionId: string) {
  const profesionalId = idPropio(ctx);
  if (!UUID.test(sesionId)) throw noEncontrado("No encontramos esa sesión.");
  const [fila] = await ctx.db.consultar<FilaDetalle>(
    `select s.id, s.inscripcion_id, s.inicia_en, s.minutos, s.estado, s.numero,
            s.iniciada_en, s.falta_en,
            v.nombre as modulo, v.sesiones as total,
            pe.nombre as builder, pe.zona as zona_builder,
            pr.sala_meet, pr.zona as zona_prof
     from sesiones s
     join inscripciones i on i.id = s.inscripcion_id
     join versiones_modulo v on v.id = i.version_id
     join personas pe on pe.id = s.persona_id
     join profesionales pr on pr.id = s.profesional_id
     where s.id = $1 and s.profesional_id = $2`,
    [sesionId, profesionalId],
  );
  if (!fila) throw noEncontrado("No encontramos esa sesión.");

  const ahora = ctx.reloj();
  const zona = zonaDe(fila.zona_prof);
  const zonaBuilder = zonaDe(fila.zona_builder);
  const pago = await pagoDe(ctx.db, fila.id, fila.inscripcion_id);
  const casoAbierto = await tieneCasoAbierto(ctx.db, fila.id);
  const visible = estadoVisible(fila.estado, fila.inicia_en, ahora);
  const sala = fila.sala_meet?.trim() || null;
  const retenido = pago !== null && RETENIDOS.includes(pago.estado);

  return {
    id: fila.id,
    numero: fila.numero,
    total: fila.total ?? 0,
    modulo: fila.modulo,
    builder: nombreDe(fila.builder),
    estado: visible,
    iniciaEn: fila.inicia_en.toISOString(),
    fecha: fechaLarga(fila.inicia_en, zona),
    ...horasDe(fila.inicia_en, zona, zonaBuilder),
    zona,
    ahora: ahora.toISOString(),
    sala,
    salaAbierta: salaAbierta(fila.inicia_en, fila.minutos, ahora, sala),
    puedeIniciar: puedeIniciar(fila.estado, fila.inicia_en, ahora, retenido),
    puedeRegistrarFalta: puedeRegistrarFalta(
      fila.estado,
      fila.inicia_en,
      fila.iniciada_en,
      ahora,
      casoAbierto,
    ),
    faltaEn: fila.falta_en?.toISOString() ?? null,
    pago: pago
      ? {
          texto: textoPago(visible, pago),
          centavos: centavosDe(pago.pago_profesional_bs),
        }
      : null,
    liberacion: pago?.liberacion ?? null,
  };
}
