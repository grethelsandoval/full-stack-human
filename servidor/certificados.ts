import {
  datosPublicos,
  enlace,
  esIdValido,
  faltan,
  formatoId,
  puedeEmitir,
  textoFaltan,
  type EstadoSesion,
} from "../src/dominio/certificados.ts";
import { enZona } from "../src/dominio/horarios.ts";
import { encolarAviso } from "./comun/cola.ts";
import type { Db } from "./comun/db.ts";
import { conflicto, noEncontrado, noValido } from "./comun/errores.ts";
import { registrarCambio } from "./comun/historial.ts";
import type { Contexto, Identidad } from "./comun/tipos.ts";

/** El año del ID y la fecha pública se cuentan en la hora de La Paz. */
const ZONA = "America/La_Paz";
const MOTIVO_MAXIMO = 500;
export const NO_EXISTE = "No existe un certificado con este ID.";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface FilaCertificado {
  id: string;
  numero: number;
  anio: number;
  codigo: string;
  persona_id: string | null;
  nombre: string;
  habilidad: string;
  capa: string;
  profesional: string;
  emitido_en: Date;
  anulado_en: Date | null;
  modulo_id: string;
  sesiones: number;
}

/** Lo que ve su dueño, en cualquier dispositivo. */
export interface CertificadoPropio {
  id: string;
  moduloId: string;
  nombre: string;
  habilidad: string;
  capa: string;
  profesional: string;
  sesiones: number;
  emitidoEn: string;
  anulado: boolean;
  enlace: string;
}

const COLUMNAS = `c.id, c.numero, c.anio, c.codigo, c.persona_id, c.nombre,
  c.habilidad, c.capa, c.profesional, c.emitido_en, c.anulado_en,
  v.modulo_id, v.sesiones`;
const DESDE = `from certificados c
  join inscripciones i on i.id = c.inscripcion_id
  join versiones_modulo v on v.id = i.version_id`;

function propio(fila: FilaCertificado): CertificadoPropio {
  const id = formatoId(fila.anio, fila.numero);
  return {
    id,
    moduloId: fila.modulo_id,
    nombre: fila.nombre,
    habilidad: fila.habilidad,
    capa: fila.capa,
    profesional: fila.profesional,
    sesiones: fila.sesiones,
    emitidoEn: fila.emitido_en.toISOString(),
    anulado: fila.anulado_en !== null,
    enlace: enlace(id, fila.codigo),
  };
}

/** 128 bits al azar, en hexadecimal. */
function codigoNuevo() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Compara sin cortar en la primera diferencia, para no dar pistas por el tiempo. */
function mismoCodigo(a: string, b: string) {
  let diferencia = a.length ^ b.length;
  for (let i = 0; i < b.length; i++) {
    diferencia |= (a.charCodeAt(i) || 0) ^ b.charCodeAt(i);
  }
  return diferencia === 0;
}

/** El mayor número que cabe en la columna (`integer`). */
const NUMERO_MAXIMO = 2 ** 31 - 1;

/** Año y número de un ID, o `null` si no puede existir. */
function partesDe(id: string) {
  if (!esIdValido(id)) return null;
  const [, anio, numero] = id.split("-").map(Number);
  return numero <= NUMERO_MAXIMO ? { anio, numero } : null;
}

async function suyo(tx: Db, inscripcionId: string) {
  const [fila] = await tx.consultar<FilaCertificado>(
    `select ${COLUMNAS} ${DESDE} where c.inscripcion_id = $1`,
    [inscripcionId],
  );
  return fila;
}

/**
 * Emite el certificado del módulo si el builder cumplió todas sus sesiones.
 * Repetirlo, desde cualquier dispositivo, devuelve el mismo.
 */
export async function emitir(
  { db, reloj }: Contexto,
  identidad: Identidad,
  moduloId: unknown,
): Promise<CertificadoPropio> {
  if (typeof moduloId !== "string") throw noValido("Falta el módulo.");
  if (!UUID.test(moduloId)) throw noEncontrado();
  const ahora = reloj();

  return db.transaccion(async (tx) => {
    // Bloquea la inscripción: dos pedidos del mismo módulo van uno tras otro.
    const [inscripcion] = await tx.consultar<{
      id: string;
      persona: string | null;
      habilidad: string;
      capa: string | null;
      sesiones: number | null;
      profesional: string | null;
    }>(
      `select i.id, p.nombre as persona, v.nombre as habilidad, v.capa,
              v.sesiones, pr.nombre as profesional
         from inscripciones i
         join personas p on p.id = i.persona_id
         join versiones_modulo v on v.id = i.version_id
         join modulos m on m.id = v.modulo_id
         join profesionales pr on pr.id = m.profesional_id
        where i.persona_id = $1 and v.modulo_id = $2
        order by i.creada_en desc
        limit 1
        for update of i`,
      [identidad.id, moduloId],
    );
    if (!inscripcion) throw noEncontrado();

    const existente = await suyo(tx, inscripcion.id);
    if (existente) return propio(existente);

    const sesiones = await tx.consultar<{
      numero: number;
      estado: EstadoSesion;
    }>("select numero, estado from sesiones where inscripcion_id = $1", [
      inscripcion.id,
    ]);
    const total = inscripcion.sesiones ?? 0;
    if (!puedeEmitir(sesiones, total)) {
      throw conflicto(textoFaltan(faltan(sesiones, total)));
    }
    const nombre = inscripcion.persona?.trim();
    if (!nombre) {
      throw noValido(
        "Escribe tu nombre en tu perfil: es el que va en el certificado.",
      );
    }
    if (!inscripcion.capa || !inscripcion.profesional?.trim()) {
      throw conflicto(
        "No pudimos preparar tu certificado. Escríbenos y lo revisamos.",
      );
    }

    const anio = Number(enZona(ahora, ZONA).dia.slice(0, 4));
    // Un número por año: los que emiten a la vez esperan su turno.
    await tx.consultar(
      "select pg_advisory_xact_lock(hashtext('certificados'), $1)",
      [anio],
    );
    const [{ numero }] = await tx.consultar<{ numero: number }>(
      "select coalesce(max(numero), 0) + 1 as numero from certificados where anio = $1",
      [anio],
    );
    await tx.consultar(
      `insert into certificados (numero, anio, codigo, persona_id, inscripcion_id,
         nombre, habilidad, capa, profesional, emitido_en)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        numero,
        anio,
        codigoNuevo(),
        identidad.id,
        inscripcion.id,
        nombre,
        inscripcion.habilidad,
        inscripcion.capa,
        inscripcion.profesional.trim(),
        ahora,
      ],
    );
    await registrarCambio(tx, {
      quien: identidad.id,
      rol: identidad.rol,
      accion: "certificado.emitir",
      objeto: `certificados/${formatoId(anio, numero)}`,
      despues: { estado: "valido" },
      en: ahora,
    });
    return propio((await suyo(tx, inscripcion.id))!);
  });
}

/** Los certificados del builder, también los anulados. */
export async function listar(
  { db }: Contexto,
  identidad: Identidad,
): Promise<CertificadoPropio[]> {
  const filas = await db.consultar<FilaCertificado>(
    `select ${COLUMNAS} ${DESDE}
      where c.persona_id = $1
      order by c.emitido_en, c.anio, c.numero`,
    [identidad.id],
  );
  return filas.map(propio);
}

export type Verificacion =
  | ({ estado: "valido"; fecha: string } & Omit<
      ReturnType<typeof datosPublicos>,
      "fecha"
    >)
  | { estado: "anulado"; id: string };

/**
 * Lo que ve cualquiera con el enlace. Sin el código correcto, o si la cuenta
 * se borró, responde `null`: igual que si el ID no existiera.
 */
export async function verificar(
  { db }: Contexto,
  id: string,
  codigo: string | null,
): Promise<Verificacion | null> {
  const partes = partesDe(id);
  if (!partes || !codigo) return null;
  const { anio, numero } = partes;
  const [fila] = await db.consultar<
    Pick<
      FilaCertificado,
      "codigo" | "nombre" | "habilidad" | "capa" | "emitido_en" | "anulado_en"
    >
  >(
    `select c.codigo, c.nombre, c.habilidad, c.capa, c.emitido_en, c.anulado_en
       from certificados c
       join personas p on p.id = c.persona_id
      where c.anio = $1 and c.numero = $2 and p.borrada_en is null`,
    [anio, numero],
  );
  if (!fila || !mismoCodigo(fila.codigo, codigo)) return null;
  if (fila.anulado_en) return { estado: "anulado", id };
  return {
    estado: "valido",
    ...datosPublicos({
      id,
      nombre: fila.nombre,
      habilidad: fila.habilidad,
      capa: fila.capa,
      emitidoEn: fila.emitido_en,
    }),
    fecha: enZona(fila.emitido_en, ZONA).dia,
  };
}

/** Administración lo anula con un motivo. No se deshace. */
export async function anular(
  { db, reloj }: Contexto,
  identidad: Identidad,
  id: string,
  motivo: unknown,
): Promise<{ id: string; anulado: true; anuladoEn: string }> {
  const texto = typeof motivo === "string" ? motivo.trim() : "";
  if (!texto || texto.length > MOTIVO_MAXIMO) {
    throw noValido(
      `Escribe el motivo, en ${MOTIVO_MAXIMO} caracteres o menos.`,
    );
  }
  const partes = partesDe(id);
  if (!partes) throw noEncontrado(NO_EXISTE);
  const { anio, numero } = partes;
  const ahora = reloj();

  return db.transaccion(async (tx) => {
    const [fila] = await tx.consultar<{
      id: string;
      persona_id: string | null;
      borrada: boolean;
      habilidad: string;
      anulado_en: Date | null;
    }>(
      `select c.id, c.persona_id, c.habilidad, c.anulado_en,
              coalesce(p.borrada_en is not null, false) as borrada
         from certificados c
         left join personas p on p.id = c.persona_id
        where c.anio = $1 and c.numero = $2
        for update of c`,
      [anio, numero],
    );
    if (!fila) throw noEncontrado(NO_EXISTE);
    if (fila.anulado_en) throw conflicto("Este certificado ya estaba anulado.");

    await tx.consultar(
      "update certificados set anulado_en = $2, motivo = $3 where id = $1",
      [fila.id, ahora, texto],
    );
    // El motivo va al builder, no al historial.
    await registrarCambio(tx, {
      quien: identidad.id,
      rol: identidad.rol,
      accion: "certificado.anular",
      objeto: `certificados/${id}`,
      antes: { estado: "valido" },
      despues: { estado: "anulado" },
      en: ahora,
    });
    // Una cuenta borrada no recibe avisos.
    if (fila.persona_id && !fila.borrada) {
      await encolarAviso(tx, {
        personaId: fila.persona_id,
        tipo: "certificado_anulado",
        datos: { certificado: id, modulo: fila.habilidad, motivo: texto },
        clave: `certificado_anulado:${fila.id}`,
        programadoPara: ahora,
        ahora,
      });
    }
    return { id, anulado: true, anuladoEn: ahora.toISOString() };
  });
}
