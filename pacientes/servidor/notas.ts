import { esUuid } from "../../compartido/contrato.ts";
import { conflicto, noEncontrado, noValido, sinSesion } from "../../servidor/comun/errores.ts";
import type { Db } from "../../servidor/comun/db.ts";
import { registrarAcceso } from "./comun/accesos.ts";
import type { Contexto, Identidad } from "./comun/contexto.ts";

/** What the author sees: the latest version and, if it changed, the previous one. */
export interface NotaVisible {
  id: string;
  sesion_id: string;
  autora: string;
  creada_en: string;
  /** When it was last corrected. `null` if it was never corrected. */
  corregida_en: string | null;
  numero: number;
  texto: string;
  anterior: string | null;
}

const AVISO_VACIO = "Escribe algo antes de guardar.";

function exigir(ctx: Contexto): Identidad {
  if (!ctx.identidad) throw sinSesion();
  return ctx.identidad;
}

function uuid(valor: unknown): string | null {
  if (typeof valor !== "string") return null;
  const normal = valor.toLowerCase();
  return esUuid(normal) ? normal : null;
}

function idDeRuta(valor: string): string {
  const id = uuid(valor);
  if (!id) throw noEncontrado();
  return id;
}

function campos(cuerpo: unknown, esperados: string): Record<string, unknown> {
  if (typeof cuerpo !== "object" || cuerpo === null || Array.isArray(cuerpo)) {
    throw noValido();
  }
  if (Object.keys(cuerpo).sort().join(",") !== esperados) throw noValido();
  return cuerpo as Record<string, unknown>;
}

function leerTexto(valor: unknown): string {
  if (typeof valor !== "string") throw noValido(AVISO_VACIO);
  const texto = valor.trim();
  if (texto === "") throw noValido(AVISO_VACIO);
  return texto;
}

function leerNumero(valor: unknown): number {
  if (typeof valor !== "number" || !Number.isInteger(valor) || valor < 1) {
    throw noValido();
  }
  return valor;
}

export function leerEntradaNueva(cuerpo: unknown): {
  sesionId: string;
  texto: string;
} {
  const datos = campos(cuerpo, "sesion_id,texto");
  const sesionId = uuid(datos.sesion_id);
  if (!sesionId) throw noValido();
  return { sesionId, texto: leerTexto(datos.texto) };
}

export function leerEntradaCorreccion(cuerpo: unknown): {
  texto: string;
  numero: number;
} {
  const datos = campos(cuerpo, "numero,texto");
  return { texto: leerTexto(datos.texto), numero: leerNumero(datos.numero) };
}

function iso(valor: Date | string): string {
  return (valor instanceof Date ? valor : new Date(valor)).toISOString();
}

interface FilaVisible {
  id: string;
  sesion_id: string;
  creada_en: Date | string;
  numero: number | string;
  texto: string;
  version_en: Date | string;
  anterior: string | null;
}

function visible(fila: FilaVisible, autora: string): NotaVisible {
  const numero = Number(fila.numero);
  return {
    id: fila.id,
    sesion_id: fila.sesion_id,
    autora,
    creada_en: iso(fila.creada_en),
    corregida_en: numero > 1 ? iso(fila.version_en) : null,
    numero,
    texto: fila.texto,
    anterior: numero > 1 ? fila.anterior : null,
  };
}

const SELECT_VISIBLE = `
  select n.id, n.sesion_id, n.creada_en,
         v.numero, v.texto, v.creada_en as version_en,
         ant.texto as anterior
    from notas n
    cross join lateral (
      select numero, texto, creada_en
        from versiones_nota
       where nota_id = n.id
       order by numero desc
       limit 1
    ) v
    left join lateral (
      select texto
        from versiones_nota
       where nota_id = n.id and numero = v.numero - 1
    ) ant on true
`;

async function asignada(db: Db, codigo: string, profesionalId: string) {
  const filas = await db.consultar(
    `select 1 as ok from asignaciones
      where codigo = $1 and profesional_id = $2`,
    [codigo, profesionalId],
  );
  if (filas.length === 0) throw noEncontrado();
}

/** This professional's notes in the folder. Another author's note is absent. */
export async function listarNotas(ctx: Contexto, codigoRuta: string) {
  const identidad = exigir(ctx);
  const codigo = idDeRuta(codigoRuta);
  await asignada(ctx.db, codigo, identidad.profesionalId);
  const filas = await ctx.db.consultar<FilaVisible>(
    `${SELECT_VISIBLE}
      where n.codigo = $1 and n.profesional_id = $2
      order by v.creada_en desc, n.id desc`,
    [codigo, identidad.profesionalId],
  );
  return {
    autora: identidad.correo,
    notas: filas.map((fila) => visible(fila, identidad.correo)),
  };
}

/**
 * One note, only when its author asks. Anyone else gets the same answer
 * as a missing id.
 */
export async function leerNota(ctx: Contexto, idRuta: string) {
  const identidad = exigir(ctx);
  const id = idDeRuta(idRuta);
  const [fila] = await ctx.db.consultar<FilaVisible>(
    `${SELECT_VISIBLE}
      where n.id = $1 and n.profesional_id = $2`,
    [id, identidad.profesionalId],
  );
  if (!fila) throw noEncontrado();
  return { nota: visible(fila, identidad.correo) };
}

/**
 * Creates the note and its first version. The access record is written in
 * the same transaction and does not include the text.
 */
export async function crearNota(
  ctx: Contexto,
  codigoRuta: string,
  entrada: { sesionId: string; texto: string },
) {
  const identidad = exigir(ctx);
  const codigo = idDeRuta(codigoRuta);
  await asignada(ctx.db, codigo, identidad.profesionalId);
  const ahora = ctx.reloj();
  const id = await ctx.db.transaccion(async (tx) => {
    const [fila] = await tx.consultar<{ id: string }>(
      `insert into notas (codigo, profesional_id, sesion_id, creada_en)
       values ($1, $2, $3, $4)
       returning id`,
      [codigo, identidad.profesionalId, entrada.sesionId, ahora],
    );
    await tx.consultar(
      `insert into versiones_nota (nota_id, numero, texto, creada_en)
       values ($1, 1, $2, $3)`,
      [fila.id, entrada.texto, ahora],
    );
    await registrarAcceso(tx, {
      profesionalId: identidad.profesionalId,
      codigo,
      accion: "escribir_nota",
      en: ahora,
    });
    return fila.id;
  });
  return {
    nota: {
      id,
      sesion_id: entrada.sesionId,
      autora: identidad.correo,
      creada_en: ahora.toISOString(),
      corregida_en: null,
      numero: 1,
      texto: entrada.texto,
      anterior: null,
    } satisfies NotaVisible,
  };
}

/**
 * Correcting appends a version. If `numero` is not the latest, another tab
 * already saved: nothing is written, and the warning does not repeat the text.
 */
export async function corregirNota(
  ctx: Contexto,
  idRuta: string,
  entrada: { texto: string; numero: number },
) {
  const identidad = exigir(ctx);
  const id = idDeRuta(idRuta);
  const ahora = ctx.reloj();
  const nota = await ctx.db.transaccion(async (tx) => {
    const [fila] = await tx.consultar<{
      id: string;
      codigo: string;
      profesional_id: string;
      sesion_id: string;
      creada_en: Date | string;
    }>(
      `select id, codigo, profesional_id, sesion_id, creada_en
         from notas
        where id = $1
        for update`,
      [id],
    );
    const autora = identidad.profesionalId.toLowerCase();
    if (!fila || fila.profesional_id.toLowerCase() !== autora) {
      throw noEncontrado();
    }
    const [ultima] = await tx.consultar<{ numero: number | string; texto: string }>(
      `select numero, texto from versiones_nota
        where nota_id = $1
        order by numero desc
        limit 1`,
      [id],
    );
    if (!ultima) throw noEncontrado();
    if (Number(ultima.numero) !== entrada.numero) throw conflicto();
    const numero = Number(ultima.numero) + 1;
    await tx.consultar(
      `insert into versiones_nota (nota_id, numero, texto, creada_en)
       values ($1, $2, $3, $4)`,
      [id, numero, entrada.texto, ahora],
    );
    await registrarAcceso(tx, {
      profesionalId: identidad.profesionalId,
      codigo: fila.codigo,
      accion: "corregir_nota",
      en: ahora,
    });
    return {
      id: fila.id,
      sesion_id: fila.sesion_id,
      autora: identidad.correo,
      creada_en: iso(fila.creada_en),
      corregida_en: ahora.toISOString(),
      numero,
      texto: entrada.texto,
      anterior: ultima.texto,
    } satisfies NotaVisible;
  });
  return { nota };
}
