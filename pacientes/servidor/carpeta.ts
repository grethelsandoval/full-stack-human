// She only sees builders assigned to her. Opening the folder and recording
// the access share one transaction: if the access cannot be stored, nothing
// is returned.

import { esUuid } from "../../compartido/contrato.ts";
import { noEncontrado, sinPermiso, sinSesion } from "../../servidor/comun/errores.ts";
import type { Db } from "../../servidor/comun/db.ts";
import { registrarAcceso } from "./comun/accesos.ts";
import type { Contexto, Identidad } from "./comun/contexto.ts";
import { pedirNombres } from "./salida.ts";

const CAPAS = ["runtime", "api", "merge", "firewall", "fork"] as const;
const SIN_SEGUNDO_PASO = "Confirma que eres tú para continuar.";
type Capa = (typeof CAPAS)[number];
type Puntajes = Record<Capa, number>;

export interface PruebaCarpeta {
  prueba: "bessi" | "bigfive";
  estado: "pendiente" | "completado";
  completadaEn: string | null;
}

export interface NotaCarpeta {
  id: string;
  texto: string;
  en: string;
  anterior: string | null;
}

export type CheckCarpeta =
  | { estado: "pendiente" }
  | {
      estado: "completado";
      completadoEn: string;
      resultado: Puntajes | null;
    };

export interface Carpeta {
  nombre: string;
  compartida: boolean;
  check: CheckCarpeta;
  pruebas: PruebaCarpeta[];
  notas: NotaCarpeta[];
}

export interface BuilderLista {
  codigo: string;
  nombre: string;
  pruebas: "completas" | "pendientes";
}

function exigir(ctx: Contexto): Identidad {
  if (!ctx.identidad) throw sinSesion();
  if (!ctx.identidad.segundoFactor) throw sinPermiso(SIN_SEGUNDO_PASO);
  return ctx.identidad;
}

/** A value that is not a uuid gets the same 404 as a code that does not exist. */
function codigoDe(valor: string): string {
  const codigo = valor.trim().toLowerCase();
  if (!esUuid(codigo)) throw noEncontrado();
  return codigo;
}

function iso(valor: Date | string): string {
  const fecha = valor instanceof Date ? valor : new Date(valor);
  return fecha.toISOString();
}

function reserva(codigo: string) {
  return `Builder ${codigo.slice(-4)}`;
}

function puntajesDe(valor: unknown): Puntajes | null {
  let datos = valor;
  if (typeof datos === "string") {
    try {
      datos = JSON.parse(datos);
    } catch {
      return null;
    }
  }
  if (typeof datos !== "object" || datos === null || Array.isArray(datos)) {
    return null;
  }
  const fila = datos as Record<string, unknown>;
  const puntajes = {} as Puntajes;
  for (const capa of CAPAS) {
    const numero = fila[capa];
    if (typeof numero !== "number" || !Number.isFinite(numero)) return null;
    puntajes[capa] = numero;
  }
  return puntajes;
}

/**
 * Names from the connector. A missing one uses the same fallback as
 * `pedirNombres`, so an assigned builder is not hidden.
 */
async function nombresDe(
  ctx: Contexto,
  profesionalId: string,
  codigos: readonly string[],
): Promise<Map<string, string>> {
  const mapa = new Map<string, string>();
  if (codigos.length === 0) return mapa;
  try {
    const pedidos = await pedirNombres(ctx, profesionalId, codigos);
    for (const pedido of pedidos) {
      if (pedido.nombre.trim() !== "") mapa.set(pedido.codigo, pedido.nombre);
    }
  } catch {
    // A connector failure must not hide the list: the fallback name remains.
  }
  for (const codigo of codigos) {
    if (!mapa.has(codigo)) mapa.set(codigo, reserva(codigo));
  }
  return mapa;
}

interface FilaNota {
  id: string;
  numero: number;
  texto: string;
  escrita_en: Date;
}

function armarNotas(filas: FilaNota[]): NotaCarpeta[] {
  const grupos = new Map<string, FilaNota[]>();
  for (const fila of filas) {
    grupos.set(fila.id, [...(grupos.get(fila.id) ?? []), fila]);
  }
  return [...grupos.values()]
    .map((versiones) => {
      const ordenadas = [...versiones].sort((a, b) => a.numero - b.numero);
      const actual = ordenadas[ordenadas.length - 1];
      const previa = ordenadas.length > 1 ? ordenadas[ordenadas.length - 2] : undefined;
      return {
        id: actual.id,
        texto: actual.texto,
        en: iso(actual.escrita_en),
        anterior: previa?.texto ?? null,
        marca: new Date(actual.escrita_en).getTime(),
      };
    })
    .sort((a, b) => b.marca - a.marca || a.id.localeCompare(b.id))
    .map(({ id, texto, en, anterior }) => ({ id, texto, en, anterior }));
}

async function leerCarpeta(
  tx: Db,
  codigo: string,
  profesionalId: string,
): Promise<Omit<Carpeta, "nombre">> {
  const asignada = await tx.consultar<{ codigo: string }>(
    `select codigo from asignaciones
     where codigo = $1 and profesional_id = $2`,
    [codigo, profesionalId],
  );
  if (asignada.length !== 1) throw noEncontrado();

  const [compartidas] = await tx.consultar<{ n: number }>(
    "select count(*)::int as n from asignaciones where codigo = $1",
    [codigo],
  );
  const [check] = await tx.consultar<{
    resultado: unknown;
    completado_en: Date;
  }>(
    "select resultado, completado_en from checks where codigo = $1",
    [codigo],
  );
  const pruebas = await tx.consultar<{
    prueba: "bessi" | "bigfive";
    estado: "pendiente" | "completado";
    completada_en: Date | null;
  }>(
    "select prueba, estado, completada_en from pruebas where codigo = $1",
    [codigo],
  );
  const notas = await tx.consultar<FilaNota>(
    `select n.id, v.numero, v.texto, v.creada_en as escrita_en
     from notas n
     join versiones_nota v on v.nota_id = n.id
     where n.codigo = $1 and n.profesional_id = $2
     order by n.id, v.numero`,
    [codigo, profesionalId],
  );

  const porPrueba = new Map(pruebas.map((fila) => [fila.prueba, fila]));
  return {
    compartida: (compartidas?.n ?? 0) > 1,
    check: check
      ? {
          estado: "completado",
          completadoEn: iso(check.completado_en),
          resultado: puntajesDe(check.resultado),
        }
      : { estado: "pendiente" },
    pruebas: (["bessi", "bigfive"] as const).map((prueba) => {
      const fila = porPrueba.get(prueba);
      return {
        prueba,
        estado: fila?.estado === "completado" ? "completado" : "pendiente",
        completadaEn:
          fila?.estado === "completado" && fila.completada_en
            ? iso(fila.completada_en)
            : null,
      };
    }),
    notas: armarNotas(notas),
  };
}

/** Builders who booked with her. The name comes from the connector and is not stored. */
export async function listarBuilders(
  ctx: Contexto,
): Promise<{ builders: BuilderLista[] }> {
  const identidad = exigir(ctx);
  const filas = await ctx.db.consultar<{
    codigo: string;
    bessi: string | null;
    bigfive: string | null;
  }>(
    `select a.codigo,
       (select p.estado from pruebas p
        where p.codigo = a.codigo and p.prueba = 'bessi') as bessi,
       (select p.estado from pruebas p
        where p.codigo = a.codigo and p.prueba = 'bigfive') as bigfive
     from asignaciones a
     where a.profesional_id = $1
     order by a.desde, a.codigo`,
    [identidad.profesionalId],
  );
  const nombres = await nombresDe(
    ctx,
    identidad.profesionalId,
    filas.map((fila) => fila.codigo),
  );
  return {
    builders: filas.map((fila) => ({
      codigo: fila.codigo,
      nombre: nombres.get(fila.codigo) ?? reserva(fila.codigo),
      pruebas:
        fila.bessi === "completado" && fila.bigfive === "completado"
          ? "completas"
          : "pendientes",
    })),
  };
}

/**
 * Folder of a builder assigned to the caller. Without an assignment, the same
 * 404 as an invented code. The access is recorded in the transaction that
 * reads: if it cannot be stored, the read is rolled back and nothing is returned.
 */
export async function abrirCarpeta(
  ctx: Contexto,
  codigoBruto: string,
): Promise<Carpeta> {
  const identidad = exigir(ctx);
  const codigo = codigoDe(codigoBruto);
  const carpeta = await ctx.db.transaccion(async (tx) => {
    const leida = await leerCarpeta(tx, codigo, identidad.profesionalId);
    await registrarAcceso(tx, {
      profesionalId: identidad.profesionalId,
      codigo,
      accion: "abrir_carpeta",
      en: ctx.reloj(),
    });
    return leida;
  });
  const nombres = await nombresDe(ctx, identidad.profesionalId, [codigo]);
  return {
    ...carpeta,
    nombre: nombres.get(codigo) ?? reserva(codigo),
  };
}
