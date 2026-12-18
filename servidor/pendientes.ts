/**
 * «Por resolver» de administración: reportes, pagos fallidos, sesiones que
 * nadie inició, módulos en revisión y mensajes de empresas. Los retiros no
 * entran en este build. No lee pruebas ni el check.
 */
import { esIdValido, formatoId } from "../src/dominio/certificados.ts";
import { NO_EXISTE } from "./certificados.ts";
import { noEncontrado, noValido } from "./comun/errores.ts";
import type { Contexto, Identidad } from "./comun/tipos.ts";
import { pendientes as mensajesPendientes } from "./empresas.ts";
import { enRevision } from "./modulos-revision.ts";

type Quien = Contexto & { identidad: Identidad };

const TIPOS = ["reporte", "pago", "sesion", "modulo", "empresa"] as const;
type Tipo = (typeof TIPOS)[number];

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NUMERO_MAXIMO = 2 ** 31 - 1;

const iso = (fecha: Date | string) => new Date(fecha).toISOString();

function nombreDe(valor: string | null | undefined, falta = "Sin nombre") {
  const limpio = typeof valor === "string" ? valor.trim() : "";
  return limpio || falta;
}

function leerTipo(valor: string | null): Tipo | null {
  if (valor === null || valor === "" || valor === "todo") return null;
  if ((TIPOS as readonly string[]).includes(valor)) return valor as Tipo;
  throw noValido("Ese filtro no existe.");
}

export interface PagoPendiente {
  tipo: "pago";
  id: string;
  de: string;
  monto: number;
  moneda: "BOB" | "ARS";
  motivo: string;
}

export interface SesionPendiente {
  tipo: "sesion";
  id: string;
  builder: string;
  profesional: string;
  modulo: string;
  numero: number;
  total: number;
  iniciaEn: string;
}

export interface ReportePendiente {
  tipo: "reporte";
  id: string;
  motivo: string;
  sesionId: string;
  numero: number;
  modulo: string;
  builder: string;
  pagoEstado: string;
  monto: number;
  moneda: string;
}

export interface ModuloPendiente {
  tipo: "modulo";
  id: string;
  nombre: string;
  profesional: string;
}

export interface EmpresaPendiente {
  tipo: "empresa";
  id: string;
  nombre: string;
  organizacion: string;
  correo: string;
  tamano: string;
  necesidad: string | null;
  creadoEn: string;
}

export type Pendiente =
  | PagoPendiente
  | SesionPendiente
  | ReportePendiente
  | ModuloPendiente
  | EmpresaPendiente;

export interface ReporteDetalle {
  id: string;
  motivo: string;
  comentario: string | null;
  sesion: {
    id: string;
    numero: number;
    total: number;
    modulo: string;
    iniciaEn: string;
    estado: string;
    builder: string;
    profesional: string;
  };
  pago: {
    id: string;
    estado: string;
    monto: number;
    moneda: "BOB" | "ARS";
    alcance: "sesion" | "completo";
  };
}

export interface CertificadoBuscado {
  id: string;
  habilidad: string;
  nombre: string;
  profesional: string;
  anulado: boolean;
}

interface FilaPago {
  id: string;
  monto: number;
  moneda: "BOB" | "ARS";
  motivo: string;
  nombre: string | null;
}

interface FilaSesion {
  id: string;
  numero: number;
  inicia_en: Date | string;
  modulo: string;
  total: number;
  builder: string | null;
  profesional: string | null;
}

interface FilaReporte {
  id: string;
  motivo: string;
  comentario: string | null;
  sesion_id: string;
  numero: number;
  inicia_en: Date | string;
  sesion_estado: string;
  modulo: string;
  total: number;
  builder: string | null;
  profesional: string | null;
  pago_id: string;
  pago_estado: string;
  monto: number;
  moneda: "BOB" | "ARS";
  alcance: "sesion" | "completo";
}

const PAGO_VIGENTE = `
  select id, estado, monto, moneda, alcance from pagos
  where (alcance = 'sesion' and sesion_id = s.id)
     or (alcance = 'completo' and inscripcion_id = s.inscripcion_id)
  order by (estado = 'devuelto'), creado_en desc
  limit 1
`;

async function pagosFallidos(ctx: Quien): Promise<PagoPendiente[]> {
  const filas = await ctx.db.consultar<FilaPago>(
    `select p.id, p.monto, p.moneda, p.error as motivo, pe.nombre
     from pagos p
     left join personas pe on pe.id = p.persona_id
     where p.estado = 'creado' and btrim(p.error) <> ''
     order by p.creado_en, p.id`,
  );
  return filas.map((fila) => ({
    tipo: "pago",
    id: fila.id,
    de: nombreDe(fila.nombre),
    monto: Number(fila.monto),
    moneda: fila.moneda,
    motivo: fila.motivo,
  }));
}

async function sesionesSinIniciar(ctx: Quien): Promise<SesionPendiente[]> {
  const filas = await ctx.db.consultar<FilaSesion>(
    `select s.id, s.numero, s.inicia_en, v.nombre as modulo, v.sesiones as total,
            b.nombre as builder, pr.nombre as profesional
     from sesiones s
     join inscripciones i on i.id = s.inscripcion_id
     join versiones_modulo v on v.id = i.version_id
     join personas b on b.id = s.persona_id
     join profesionales pr on pr.id = s.profesional_id
     where s.estado = 'no_iniciada'
     order by s.inicia_en, s.id`,
  );
  return filas.map((fila) => ({
    tipo: "sesion",
    id: fila.id,
    builder: nombreDe(fila.builder),
    profesional: nombreDe(fila.profesional),
    modulo: fila.modulo,
    numero: Number(fila.numero),
    total: Number(fila.total),
    iniciaEn: iso(fila.inicia_en),
  }));
}

async function reportes(ctx: Quien): Promise<ReportePendiente[]> {
  const filas = await ctx.db.consultar<FilaReporte>(
    `select c.id, c.motivo, s.id as sesion_id, s.numero,
            v.nombre as modulo, v.sesiones as total, b.nombre as builder,
            p.estado as pago_estado, p.monto, p.moneda
     from casos c
     join sesiones s on s.id = c.sesion_id
     join inscripciones i on i.id = s.inscripcion_id
     join versiones_modulo v on v.id = i.version_id
     join personas b on b.id = s.persona_id
     join lateral (${PAGO_VIGENTE}) p on true
     where c.estado <> 'cerrado'
     order by c.abierto_en, c.id`,
  );
  return filas.map((fila) => ({
    tipo: "reporte",
    id: fila.id,
    motivo: fila.motivo,
    sesionId: fila.sesion_id,
    numero: Number(fila.numero),
    modulo: fila.modulo,
    builder: nombreDe(fila.builder),
    pagoEstado: fila.pago_estado,
    monto: Number(fila.monto),
    moneda: fila.moneda,
  }));
}

async function modulos(ctx: Quien): Promise<ModuloPendiente[]> {
  const lista = await enRevision(ctx);
  return lista.map((modulo) => ({
    tipo: "modulo",
    id: modulo.versionId,
    nombre: modulo.nombre,
    profesional: nombreDe(modulo.profesional.nombre),
  }));
}

async function empresas(ctx: Quien): Promise<EmpresaPendiente[]> {
  const lista = await mensajesPendientes(ctx);
  return lista.map((mensaje) => ({
    tipo: "empresa",
    id: mensaje.id,
    nombre: mensaje.nombre,
    organizacion: mensaje.organizacion,
    correo: mensaje.correo,
    tamano: mensaje.tamano,
    necesidad: mensaje.necesidad,
    creadoEn: mensaje.creadoEn,
  }));
}

/** Todo lo que administración tiene pendiente, o solo un tipo. */
export async function listar(
  ctx: Quien,
  tipoTexto: string | null,
): Promise<{ pendientes: Pendiente[] }> {
  const tipo = leerTipo(tipoTexto);
  const pedidos: Promise<Pendiente[]>[] = [];
  if (tipo === null || tipo === "reporte") pedidos.push(reportes(ctx));
  if (tipo === null || tipo === "pago") pedidos.push(pagosFallidos(ctx));
  if (tipo === null || tipo === "sesion") pedidos.push(sesionesSinIniciar(ctx));
  if (tipo === null || tipo === "modulo") pedidos.push(modulos(ctx));
  if (tipo === null || tipo === "empresa") pedidos.push(empresas(ctx));
  const grupos = await Promise.all(pedidos);
  return { pendientes: grupos.flat() };
}

/** Lo que la pantalla de decisión necesita: motivo, sesión y pago. */
export async function verReporte(
  ctx: Quien,
  casoId: string,
): Promise<ReporteDetalle> {
  if (!UUID.test(casoId)) throw noEncontrado("No encontramos ese reporte.");
  const [fila] = await ctx.db.consultar<FilaReporte>(
    `select c.id, c.motivo, c.comentario, s.id as sesion_id, s.numero, s.inicia_en,
            s.estado as sesion_estado, v.nombre as modulo, v.sesiones as total,
            b.nombre as builder, pr.nombre as profesional,
            p.id as pago_id, p.estado as pago_estado, p.monto, p.moneda, p.alcance
     from casos c
     join sesiones s on s.id = c.sesion_id
     join inscripciones i on i.id = s.inscripcion_id
     join versiones_modulo v on v.id = i.version_id
     join personas b on b.id = s.persona_id
     join profesionales pr on pr.id = s.profesional_id
     join lateral (${PAGO_VIGENTE}) p on true
     where c.id = $1 and c.estado <> 'cerrado'`,
    [casoId],
  );
  if (!fila) throw noEncontrado("No encontramos ese reporte.");
  return {
    id: fila.id,
    motivo: fila.motivo,
    comentario: fila.comentario,
    sesion: {
      id: fila.sesion_id,
      numero: Number(fila.numero),
      total: Number(fila.total),
      modulo: fila.modulo,
      iniciaEn: iso(fila.inicia_en),
      estado: fila.sesion_estado,
      builder: nombreDe(fila.builder),
      profesional: nombreDe(fila.profesional),
    },
    pago: {
      id: fila.pago_id,
      estado: fila.pago_estado,
      monto: Number(fila.monto),
      moneda: fila.moneda,
      alcance: fila.alcance,
    },
  };
}

function partesDe(id: string) {
  const normal = id.trim().toUpperCase();
  if (!esIdValido(normal)) return null;
  const [, anio, numero] = normal.split("-").map(Number);
  if (numero > NUMERO_MAXIMO) return null;
  return { anio, numero };
}

/** Busca un certificado por su ID público. El código secreto no sale. */
export async function buscarCertificado(
  ctx: Quien,
  id: string,
): Promise<CertificadoBuscado> {
  const partes = partesDe(id);
  if (!partes) throw noEncontrado(NO_EXISTE);
  const [fila] = await ctx.db.consultar<{
    anio: number;
    numero: number;
    nombre: string;
    habilidad: string;
    profesional: string;
    anulado_en: Date | string | null;
  }>(
    `select anio, numero, nombre, habilidad, profesional, anulado_en
     from certificados
     where anio = $1 and numero = $2`,
    [partes.anio, partes.numero],
  );
  if (!fila) throw noEncontrado(NO_EXISTE);
  return {
    id: formatoId(Number(fila.anio), Number(fila.numero)),
    habilidad: fila.habilidad,
    nombre: fila.nombre,
    profesional: fila.profesional,
    anulado: fila.anulado_en !== null,
  };
}
