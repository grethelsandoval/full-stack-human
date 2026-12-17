/**
 * Administración publica o devuelve los módulos que envían las profesionales,
 * y la app lee el catálogo: la última versión publicada de cada módulo.
 */
import type { Capa } from "../src/dominio/modulos.ts";
import { encolarAviso } from "./comun/cola.ts";
import { ErrorApi, noEncontrado, noValido } from "./comun/errores.ts";
import { registrarCambio } from "./comun/historial.ts";
import type { Contexto, Identidad } from "./comun/tipos.ts";

type ConIdentidad = Contexto & { identidad: Identidad };

/** Largo máximo del comentario al devolver. */
export const MAXIMO_COMENTARIO = 2000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Un id mal escrito es lo mismo que uno que no existe. */
function exigirId(id: string) {
  if (!UUID.test(id)) throw noEncontrado();
  return id;
}

const yaRevisado = () =>
  new ErrorApi(
    "ya_revisado",
    409,
    "Otra persona de administración ya revisó este módulo. Actualiza la lista.",
  );

/* ---------- revisión ---------- */

export interface ModuloEnRevision {
  versionId: string;
  moduloId: string;
  numero: number;
  nombre: string;
  sesiones: number | null;
  minutos: number | null;
  /** La eligió la profesional. Administración no la cambia. */
  capa: Capa | null;
  descripcion: string;
  pautas: string;
  enviadaEn: Date | null;
  profesional: { id: string; nombre: string | null };
  /** La versión publicada que reemplazaría, si la hay. */
  anterior: { numero: number } | null;
}

interface FilaRevision {
  version_id: string;
  modulo_id: string;
  numero: number;
  nombre: string;
  sesiones: number | null;
  minutos: number | null;
  capa: Capa | null;
  descripcion: string;
  pautas: string;
  enviada_en: Date | null;
  profesional_id: string;
  profesional_nombre: string | null;
  anterior: number | null;
}

/** Lo que espera una decisión, de lo más antiguo a lo más nuevo. */
export async function enRevision({
  db,
}: ConIdentidad): Promise<ModuloEnRevision[]> {
  const filas = await db.consultar<FilaRevision>(
    `select v.id as version_id, v.modulo_id, v.numero, v.nombre, v.sesiones,
            v.minutos, v.capa, v.descripcion, v.pautas, v.enviada_en,
            p.id as profesional_id, p.nombre as profesional_nombre,
            (select max(a.numero) from versiones_modulo a
              where a.modulo_id = v.modulo_id and a.estado = 'publicada') as anterior
     from versiones_modulo v
     join modulos m on m.id = v.modulo_id
     join profesionales p on p.id = m.profesional_id
     where v.estado = 'en_revision'
     order by v.enviada_en asc nulls last, v.id`,
  );
  return filas.map((fila) => ({
    versionId: fila.version_id,
    moduloId: fila.modulo_id,
    numero: fila.numero,
    nombre: fila.nombre,
    sesiones: fila.sesiones,
    minutos: fila.minutos,
    capa: fila.capa,
    descripcion: fila.descripcion,
    pautas: fila.pautas,
    enviadaEn: fila.enviada_en,
    profesional: { id: fila.profesional_id, nombre: fila.profesional_nombre },
    anterior: fila.anterior === null ? null : { numero: fila.anterior },
  }));
}

export interface Decision {
  versionId: string;
  estado: "publicada" | "devuelta";
  capa: Capa | null;
  comentario: string | null;
}

interface FilaDecidida {
  id: string;
  modulo_id: string;
  numero: number;
  nombre: string;
  capa: Capa | null;
  comentario: string | null;
  enviada_en: Date | null;
}

/** Si no cambió nada, distingue «no existe» de «otra persona ya decidió». */
async function sinCambio(
  db: Contexto["db"],
  versionId: string,
): Promise<never> {
  const existe = await db.consultar(
    "select 1 from versiones_modulo where id = $1",
    [versionId],
  );
  throw existe.length ? yaRevisado() : noEncontrado();
}

/**
 * Lo pone en el catálogo tal como lo envió la profesional, capa incluida. La
 * versión publicada anterior sigue valiendo para quienes ya la eligieron.
 */
export async function publicar(
  { db, reloj, identidad }: ConIdentidad,
  versionId: string,
): Promise<Decision> {
  exigirId(versionId);
  const ahora = reloj();
  return db.transaccion(async (tx) => {
    // Solo cambia si sigue en revisión: así dos decisiones a la vez no se pisan.
    const [fila] = await tx.consultar<FilaDecidida>(
      `update versiones_modulo
       set estado = 'publicada', publicada_en = $2
       where id = $1 and estado = 'en_revision'
       returning id, modulo_id, numero, nombre, capa, comentario, enviada_en`,
      [versionId, ahora],
    );
    if (!fila) return sinCambio(tx, versionId);
    await registrarCambio(tx, {
      quien: identidad.id,
      rol: "administracion",
      accion: "modulo.publicar",
      objeto: `modulos/${fila.modulo_id}/versiones/${fila.numero}`,
      antes: { estado: "en_revision" },
      despues: { estado: "publicada", capa: fila.capa },
      en: ahora,
    });
    return {
      versionId: fila.id,
      estado: "publicada",
      capa: fila.capa,
      comentario: fila.comentario,
    };
  });
}

/** Valida el comentario de una devolución. Lanza `no_valido` con el motivo. */
export function leerComentario(cuerpo: unknown): string {
  const { comentario } = ((typeof cuerpo === "object" && cuerpo) ||
    {}) as Record<string, unknown>;
  const texto = typeof comentario === "string" ? comentario.trim() : "";
  if (!texto) throw noValido("Escribe qué debe corregir.");
  if (texto.length > MAXIMO_COMENTARIO)
    throw noValido(`Usa ${MAXIMO_COMENTARIO} caracteres o menos.`);
  return texto;
}

/** No se publica. La profesional ve el comentario y puede enviarlo otra vez. */
export async function devolver(
  { db, reloj, identidad }: ConIdentidad,
  versionId: string,
  comentario: string,
): Promise<Decision> {
  exigirId(versionId);
  const ahora = reloj();
  return db.transaccion(async (tx) => {
    const [fila] = await tx.consultar<FilaDecidida>(
      `update versiones_modulo
       set estado = 'devuelta', comentario = $2
       where id = $1 and estado = 'en_revision'
       returning id, modulo_id, numero, nombre, capa, comentario, enviada_en`,
      [versionId, comentario],
    );
    if (!fila) return sinCambio(tx, versionId);
    const [profesional] = await tx.consultar<{ persona_id: string | null }>(
      `select p.persona_id from modulos m
       join profesionales p on p.id = m.profesional_id
       where m.id = $1`,
      [fila.modulo_id],
    );
    // Una profesional que aún no entró no tiene dónde recibir avisos.
    if (profesional?.persona_id) {
      await encolarAviso(tx, {
        personaId: profesional.persona_id,
        tipo: "modulo_devuelto",
        datos: { moduloId: fila.modulo_id, modulo: fila.nombre },
        // Cada envío a revisión puede devolverse una vez.
        clave: `modulo_devuelto:${fila.id}:${fila.enviada_en?.toISOString() ?? "sin-envio"}`,
        programadoPara: ahora,
        ahora,
      });
    }
    await registrarCambio(tx, {
      quien: identidad.id,
      rol: "administracion",
      accion: "modulo.devolver",
      objeto: `modulos/${fila.modulo_id}/versiones/${fila.numero}`,
      antes: { estado: "en_revision" },
      despues: { estado: "devuelta", comentario },
      en: ahora,
    });
    return {
      versionId: fila.id,
      estado: "devuelta",
      capa: fila.capa,
      comentario: fila.comentario,
    };
  });
}

/* ---------- catálogo ---------- */

/** Lo que la app muestra de un módulo. Sin correo, sala ni versiones sin publicar. */
export interface ModuloDelCatalogo {
  id: string;
  versionId: string;
  numero: number;
  nombre: string;
  sesiones: number;
  minutos: number;
  capa: Capa;
  descripcion: string;
  pautas: string;
  publicadaEn: Date;
  profesional: {
    id: string;
    nombre: string | null;
    foto: string | null;
    biografia: string | null;
    idiomas: string[];
  };
}

interface FilaCatalogo {
  modulo_id: string;
  version_id: string;
  numero: number;
  nombre: string;
  sesiones: number;
  minutos: number;
  capa: Capa;
  descripcion: string;
  pautas: string;
  publicada_en: Date;
  profesional_id: string;
  profesional_nombre: string | null;
  foto: string | null;
  biografia: string | null;
  idiomas: string[];
}

// La última publicada de cada módulo, de profesionales activas.
const CATALOGO = `
  select distinct on (v.modulo_id)
         v.modulo_id, v.id as version_id, v.numero, v.nombre, v.sesiones,
         v.minutos, v.capa, v.descripcion, v.pautas, v.publicada_en,
         p.id as profesional_id, p.nombre as profesional_nombre, p.foto,
         p.biografia, p.idiomas
  from versiones_modulo v
  join modulos m on m.id = v.modulo_id
  join profesionales p on p.id = m.profesional_id
  where v.estado = 'publicada' and p.estado = 'activa'`;

const aModulo = (fila: FilaCatalogo): ModuloDelCatalogo => ({
  id: fila.modulo_id,
  versionId: fila.version_id,
  numero: fila.numero,
  nombre: fila.nombre,
  sesiones: fila.sesiones,
  minutos: fila.minutos,
  capa: fila.capa,
  descripcion: fila.descripcion,
  pautas: fila.pautas,
  publicadaEn: fila.publicada_en,
  profesional: {
    id: fila.profesional_id,
    nombre: fila.profesional_nombre,
    foto: fila.foto,
    biografia: fila.biografia,
    idiomas: fila.idiomas,
  },
});

export async function catalogo({ db }: Contexto): Promise<ModuloDelCatalogo[]> {
  const filas = await db.consultar<FilaCatalogo>(
    `select * from (${CATALOGO}
       order by v.modulo_id, v.numero desc) ultimas
     order by nombre, modulo_id`,
  );
  return filas.map(aModulo);
}

export async function moduloDelCatalogo(
  { db }: Contexto,
  moduloId: string,
): Promise<ModuloDelCatalogo> {
  exigirId(moduloId);
  const [fila] = await db.consultar<FilaCatalogo>(
    `${CATALOGO} and v.modulo_id = $1
     order by v.modulo_id, v.numero desc`,
    [moduloId],
  );
  if (!fila) throw noEncontrado();
  return aModulo(fila);
}
