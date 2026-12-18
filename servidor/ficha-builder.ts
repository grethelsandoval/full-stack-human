/**
 * Lo que la profesional ve de un builder: nombre, profesión, edad,
 * módulo actual y módulos pasados. Sin correo, pagos, check, puntajes ni notas.
 */
import { avance, type EstadoSesion } from "../src/dominio/certificados.ts";
import type { Db } from "./comun/db.ts";
import { noEncontrado, sinPermiso } from "./comun/errores.ts";
import type { Contexto, Identidad } from "./comun/tipos.ts";

type ConIdentidad = Contexto & { identidad: Identidad };

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Igual que un pago que cubre la sesión: ni un intento a medias ni uno devuelto. */
const PAGO_QUE_CUBRE = `p.estado not in ('creado', 'devuelto')
  and (p.alcance = 'completo' or p.sesion_id = s.id)`;

const MESES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

const ZONA_POR_DEFECTO = "America/La_Paz";

export type EstadoPasado = "completado" | "abandonado" | "sin_completar";

export interface ModuloActual {
  nombre: string;
  completadas: number;
  total: number;
}

export interface ModuloPasado {
  nombre: string;
  detalle: string;
  estado: EstadoPasado;
}

/** Solo estos campos salen. El enlace es null si el sitio no está configurado. */
export interface FichaBuilder {
  nombre: string | null;
  profesion: string | null;
  edad: number | null;
  moduloActual: ModuloActual | null;
  modulosPasados: ModuloPasado[];
  sitioPacientes: string | null;
}

export interface BuilderDeSesion {
  id: string;
  nombre: string | null;
}

interface PersonaFila {
  nombre: string | null;
  profesion: string | null;
  edad: number | null;
}

interface FilaModulo {
  id: string;
  estado: "en_curso" | "terminado" | "abandonado";
  faltas: number;
  nombre: string;
  sesiones: number | null;
  numero: number | null;
  sesion_estado: EstadoSesion | null;
  confirmada_en: Date | null;
  inicia_en: Date | null;
  falta_en: Date | null;
}

interface Modulo {
  id: string;
  estado: FilaModulo["estado"];
  faltas: number;
  nombre: string;
  total: number | null;
  sesiones: { numero: number; estado: EstadoSesion }[];
  termino: Date | null;
  falta: Date | null;
}

function profesionalDe({ identidad }: ConIdentidad) {
  if (identidad.rol !== "profesional" || !identidad.profesionalId) {
    throw sinPermiso();
  }
  return identidad.profesionalId;
}

function texto(valor: string | null) {
  const limpio = valor?.trim() ?? "";
  return limpio === "" ? null : limpio;
}

/** Origen https o http, sin ruta: es una dirección pública, no un secreto. */
export function sitioPacientes() {
  const bruto = process.env.FSH_URL_PACIENTES;
  if (!bruto) return null;
  try {
    const url = new URL(bruto);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.origin;
  } catch {
    return null;
  }
}

function fechaEn(fecha: Date, zona: string) {
  const iso = new Intl.DateTimeFormat("en-CA", {
    timeZone: zona,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(fecha);
  const [anio, mes, dia] = iso.split("-");
  return `${Number(dia)} de ${MESES[Number(mes) - 1]} de ${anio}`;
}

function detalleCompletado(total: number | null, fecha: string | null) {
  const cantidad =
    total === null
      ? "Por definir"
      : total === 1
        ? "1 sesión"
        : `${total} sesiones`;
  return fecha ? `${cantidad} · terminó en ${fecha}` : cantidad;
}

function detalleAbandonado(faltas: number, fecha: string | null) {
  const veces =
    faltas === 1 ? "Faltó 1 vez" : faltas > 1 ? `Faltó ${faltas} veces` : null;
  if (veces && fecha) return `${veces} · ${fecha}`;
  if (veces) return veces;
  if (fecha) return fecha;
  return "Sin completar";
}

function detalleSinCompletar(completadas: number, total: number | null) {
  if (total === null || total < 1) return "Sin completar";
  const unidad = total === 1 ? "sesión" : "sesiones";
  return `${completadas} de ${total} ${unidad}`;
}

function cuenta(estado: EstadoSesion) {
  return estado === "confirmada" || estado === "sin_respuesta";
}

function agrupar(filas: FilaModulo[]) {
  const grupos: Modulo[] = [];
  for (const fila of filas) {
    let grupo = grupos.find((item) => item.id === fila.id);
    if (!grupo) {
      grupo = {
        id: fila.id,
        estado: fila.estado,
        faltas: fila.faltas,
        nombre: fila.nombre,
        total: fila.sesiones,
        sesiones: [],
        termino: null,
        falta: null,
      };
      grupos.push(grupo);
    }
    if (fila.numero === null || fila.sesion_estado === null) continue;
    grupo.sesiones.push({ numero: fila.numero, estado: fila.sesion_estado });
    if (cuenta(fila.sesion_estado)) {
      const cuando = fila.confirmada_en ?? fila.inicia_en;
      if (cuando && (!grupo.termino || cuando > grupo.termino)) {
        grupo.termino = cuando;
      }
    }
    if (fila.falta_en && (!grupo.falta || fila.falta_en > grupo.falta)) {
      grupo.falta = fila.falta_en;
    }
  }
  return grupos;
}

function aPasado(modulo: Modulo, zona: string): ModuloPasado {
  const completadas = avance(modulo.sesiones, modulo.total ?? 0);
  const termino = modulo.termino ? fechaEn(modulo.termino, zona) : null;
  const falta = modulo.falta ? fechaEn(modulo.falta, zona) : null;
  if (modulo.estado === "terminado") {
    return {
      nombre: modulo.nombre,
      detalle: detalleCompletado(modulo.total, termino),
      estado: "completado",
    };
  }
  if (modulo.estado === "abandonado") {
    return {
      nombre: modulo.nombre,
      detalle: detalleAbandonado(modulo.faltas, falta),
      estado: "abandonado",
    };
  }
  return {
    nombre: modulo.nombre,
    detalle: detalleSinCompletar(completadas, modulo.total),
    estado: "sin_completar",
  };
}

async function tuvoSesionPagada(db: Db, personaId: string, profesionalId: string) {
  const [fila] = await db.consultar<{ ok: number }>(
    `select 1 as ok
     from sesiones s
     join pagos p on p.inscripcion_id = s.inscripcion_id
     where s.persona_id = $1 and s.profesional_id = $2
       and ${PAGO_QUE_CUBRE}
     limit 1`,
    [personaId, profesionalId],
  );
  return Boolean(fila);
}

async function zonaDe(db: Db, profesionalId: string) {
  const [fila] = await db.consultar<{ zona: string | null }>(
    "select zona from profesionales where id = $1",
    [profesionalId],
  );
  return fila?.zona || ZONA_POR_DEFECTO;
}

/**
 * Ficha de un builder. 404 si nunca tuvo una sesión pagada con quien mira,
 * también si solo la retuvo, el pago no llegó o se devolvió.
 * El módulo en curso más reciente es el actual; el resto es pasado:
 * terminado, abandonado, o todavía en curso («sin completar»).
 */
export async function verFicha(
  contexto: ConIdentidad,
  personaId: string,
): Promise<FichaBuilder> {
  const profesionalId = profesionalDe(contexto);
  if (!UUID.test(personaId)) throw noEncontrado();
  const { db } = contexto;
  if (!(await tuvoSesionPagada(db, personaId, profesionalId))) throw noEncontrado();

  const [persona] = await db.consultar<PersonaFila>(
    "select nombre, profesion, edad from personas where id = $1",
    [personaId],
  );
  if (!persona) throw noEncontrado();

  const filas = await db.consultar<FilaModulo>(
    `select i.id, i.estado, i.faltas, v.nombre, v.sesiones,
            s.numero, s.estado as sesion_estado,
            s.confirmada_en, s.inicia_en, s.falta_en
     from inscripciones i
     join versiones_modulo v on v.id = i.version_id
     left join sesiones s on s.inscripcion_id = i.id
     where i.persona_id = $1
     order by i.creada_en desc, s.numero`,
    [personaId],
  );
  const modulos = agrupar(filas);
  const zona = await zonaDe(db, profesionalId);
  const actual = modulos.find((modulo) => modulo.estado === "en_curso") ?? null;
  const pasados = modulos.filter((modulo) => modulo !== actual);

  return {
    nombre: texto(persona.nombre),
    profesion: texto(persona.profesion),
    edad: persona.edad,
    moduloActual: actual
      ? {
          nombre: actual.nombre,
          completadas: avance(actual.sesiones, actual.total ?? 0),
          total: actual.total ?? 0,
        }
      : null,
    modulosPasados: pasados.map((modulo) => aPasado(modulo, zona)),
    sitioPacientes: sitioPacientes(),
  };
}

/**
 * Quién es el builder de una sesión de ella, para abrir la ficha.
 * Mismos campos mínimos y la misma regla de sesión pagada.
 */
export async function builderDeSesion(
  contexto: ConIdentidad,
  sesionId: string,
): Promise<BuilderDeSesion> {
  const profesionalId = profesionalDe(contexto);
  if (!UUID.test(sesionId)) throw noEncontrado();
  const [fila] = await contexto.db.consultar<BuilderDeSesion>(
    `select s.persona_id as id, pe.nombre
     from sesiones s
     join personas pe on pe.id = s.persona_id
     join pagos p on p.inscripcion_id = s.inscripcion_id
     where s.id = $1 and s.profesional_id = $2
       and ${PAGO_QUE_CUBRE}
     limit 1`,
    [sesionId, profesionalId],
  );
  if (!fila) throw noEncontrado();
  return { id: fila.id, nombre: texto(fila.nombre) };
}
