/**
 * La profesional crea su módulo, lo guarda en borrador y lo envía a revisión.
 * Una versión publicada no se toca: se copia en una versión nueva.
 */
import {
  CAPAS,
  CambioNoPermitido,
  type Capa,
  type Contenido,
  editar,
  enviar,
  MAXIMO_DESCRIPCION,
  nuevaVersion,
  validar,
  type EstadoVersion,
  type Version,
} from "../src/dominio/modulos.ts";
import { conflicto, noEncontrado, noValido, sinPermiso } from "./comun/errores.ts";
import { registrarCambio } from "./comun/historial.ts";
import type { Contexto, Identidad } from "./comun/tipos.ts";

type ConIdentidad = Contexto & { identidad: Identidad };

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Un id mal escrito es lo mismo que uno que no existe. */
function exigirId(id: string) {
  if (!UUID.test(id)) throw noEncontrado();
  return id;
}

interface ProfesionalVisible {
  id: string;
  nombre: string | null;
  foto: string | null;
  biografia: string | null;
  idiomas: string[];
}

/** Lo que la pantalla muestra de una versión. Sin datos de otra profesional. */
export interface VersionDeProfesional extends Contenido {
  id: string;
  moduloId: string;
  numero: number;
  estado: EstadoVersion;
  comentario: string | null;
}

export interface ModuloDeProfesional {
  id: string;
  versiones: VersionDeProfesional[];
}

export interface ListaDeModulos {
  profesional: Omit<ProfesionalVisible, "id">;
  modulos: ModuloDeProfesional[];
}

interface FilaVersion {
  id: string;
  modulo_id: string;
  numero: number;
  nombre: string;
  sesiones: number | null;
  minutos: number | null;
  capa: Capa | null;
  descripcion: string;
  pautas: string;
  estado: EstadoVersion;
  comentario: string | null;
}

const COLUMNAS = `v.id, v.modulo_id, v.numero, v.nombre, v.sesiones, v.minutos,
  v.capa, v.descripcion, v.pautas, v.estado, v.comentario`;

function aVersion(fila: FilaVersion): VersionDeProfesional {
  return {
    id: fila.id,
    moduloId: fila.modulo_id,
    numero: fila.numero,
    estado: fila.estado,
    nombre: fila.nombre,
    sesiones: fila.sesiones,
    minutos: fila.minutos,
    capa: fila.capa,
    descripcion: fila.descripcion,
    pautas: fila.pautas,
    comentario: fila.comentario,
  };
}

/** La versión del dominio, sin columnas que el cuerpo de la petición pudiera colar. */
function aDominio(fila: FilaVersion): Version {
  return {
    numero: fila.numero,
    estado: fila.estado,
    nombre: fila.nombre,
    sesiones: fila.sesiones,
    minutos: fila.minutos,
    capa: fila.capa,
    descripcion: fila.descripcion,
    pautas: fila.pautas,
    comentario: fila.comentario,
  };
}

/**
 * Solo estos seis campos llegan a `editar`. El resto del cuerpo (estado,
 * número, comentario, enviar) se ignora: si no, un cliente podría publicar
 * o cambiar de versión por su cuenta.
 */
function soloContenido(contenido: Contenido): Contenido {
  return {
    nombre: contenido.nombre,
    sesiones: contenido.sesiones,
    minutos: contenido.minutos,
    capa: contenido.capa,
    descripcion: contenido.descripcion,
    pautas: contenido.pautas,
  };
}

function traducir<T>(hacer: () => T): T {
  try {
    return hacer();
  } catch (error) {
    if (error instanceof CambioNoPermitido) {
      if (error.message === "Corrige los campos marcados.")
        throw noValido(error.message);
      throw conflicto(error.message);
    }
    throw error;
  }
}

const objeto = (cuerpo: unknown) =>
  ((typeof cuerpo === "object" && cuerpo) || {}) as Record<string, unknown>;

function leerTexto(valor: unknown): string {
  if (valor === undefined || valor === null) return "";
  if (typeof valor !== "string")
    throw noValido("Revisa los datos e inténtalo otra vez.");
  return valor;
}

function leerNumero(valor: unknown): number | null {
  if (valor === undefined || valor === null || valor === "") return null;
  if (typeof valor !== "number" || !Number.isFinite(valor))
    throw noValido("Escribe 1 o más.");
  return valor;
}

function leerCapa(valor: unknown): Capa | null {
  if (valor === undefined || valor === null || valor === "") return null;
  if (typeof valor !== "string") throw noValido("Elige una capa.");
  return valor as Capa;
}

/** Lee el módulo y descarta cualquier otro campo del cuerpo. */
export function leerContenido(cuerpo: unknown): Contenido {
  const datos = objeto(cuerpo);
  return soloContenido({
    nombre: leerTexto(datos.nombre),
    sesiones: leerNumero(datos.sesiones),
    minutos: leerNumero(datos.minutos),
    capa: leerCapa(datos.capa),
    descripcion: leerTexto(datos.descripcion),
    pautas: leerTexto(datos.pautas),
  });
}

/** Enviar a revisión es aparte de los campos: no entra en `editar`. */
export function quiereEnviar(cuerpo: unknown): boolean {
  return objeto(cuerpo).enviar === true;
}

/** Un borrador puede ir vacío, pero no con valores que la base rechaza. */
function exigirGuardable(contenido: Contenido) {
  const guardable = (n: number | null) =>
    n === null || (Number.isInteger(n) && n >= 1);
  if (!guardable(contenido.sesiones) || !guardable(contenido.minutos))
    throw noValido("Escribe 1 o más.");
  if (contenido.descripcion.length > MAXIMO_DESCRIPCION)
    throw noValido(`Usa ${MAXIMO_DESCRIPCION} caracteres o menos.`);
  if (contenido.capa !== null && !CAPAS.includes(contenido.capa))
    throw noValido("Elige una capa.");
}

function exigirEnviable(contenido: Contenido) {
  if (Object.keys(validar(contenido)).length > 0)
    throw noValido("Corrige los campos marcados.");
}

async function profesionalDe({
  db,
  identidad,
}: ConIdentidad): Promise<ProfesionalVisible> {
  if (!identidad.profesionalId) throw sinPermiso();
  const [fila] = await db.consultar<ProfesionalVisible>(
    `select id, nombre, foto, biografia, idiomas
     from profesionales where id = $1`,
    [identidad.profesionalId],
  );
  if (!fila) throw sinPermiso();
  return fila;
}

export async function listar(ctx: ConIdentidad): Promise<ListaDeModulos> {
  const profesional = await profesionalDe(ctx);
  const filas = await ctx.db.consultar<FilaVersion & { creado_en: Date }>(
    `select ${COLUMNAS}
     from modulos m
     join versiones_modulo v on v.modulo_id = m.id
     where m.profesional_id = $1
     order by m.creado_en asc, v.numero asc`,
    [profesional.id],
  );
  const modulos: ModuloDeProfesional[] = [];
  for (const fila of filas) {
    let modulo = modulos.find((item) => item.id === fila.modulo_id);
    if (!modulo) {
      modulo = { id: fila.modulo_id, versiones: [] };
      modulos.push(modulo);
    }
    modulo.versiones.push(aVersion(fila));
  }
  return {
    profesional: {
      nombre: profesional.nombre,
      foto: profesional.foto,
      biografia: profesional.biografia,
      idiomas: profesional.idiomas,
    },
    modulos,
  };
}

async function insertarVersion(
  tx: Contexto["db"],
  moduloId: string,
  version: Version,
  enviadaEn: Date | null,
): Promise<VersionDeProfesional> {
  const [fila] = await tx.consultar<FilaVersion>(
    `insert into versiones_modulo
       (modulo_id, numero, nombre, sesiones, minutos, capa, descripcion,
        pautas, estado, enviada_en)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     returning ${COLUMNAS.replaceAll("v.", "")}`,
    [
      moduloId,
      version.numero,
      version.nombre,
      version.sesiones,
      version.minutos,
      version.capa,
      version.descripcion,
      version.pautas,
      version.estado,
      enviadaEn,
    ],
  );
  return aVersion(fila);
}

export async function crear(
  ctx: ConIdentidad,
  contenido: Contenido,
  enviarAhora: boolean,
): Promise<VersionDeProfesional> {
  const profesional = await profesionalDe(ctx);
  const campos = soloContenido(contenido);
  if (enviarAhora) exigirEnviable(campos);
  else exigirGuardable(campos);
  const ahora = ctx.reloj();
  const base: Version = {
    numero: 1,
    estado: "borrador",
    ...campos,
  };
  const version = enviarAhora ? traducir(() => enviar(base)) : base;
  return ctx.db.transaccion(async (tx) => {
    const [modulo] = await tx.consultar<{ id: string }>(
      "insert into modulos (profesional_id, creado_en) values ($1, $2) returning id",
      [profesional.id, ahora],
    );
    const guardada = await insertarVersion(
      tx,
      modulo.id,
      version,
      enviarAhora ? ahora : null,
    );
    await registrarCambio(tx, {
      quien: ctx.identidad.id,
      rol: "profesional",
      accion: enviarAhora ? "modulo.enviar" : "modulo.crear",
      objeto: `modulos/${modulo.id}/versiones/${guardada.numero}`,
      despues: { estado: guardada.estado, numero: guardada.numero },
      en: ahora,
    });
    return guardada;
  });
}

async function filaDe(
  tx: Contexto["db"],
  profesionalId: string,
  versionId: string,
): Promise<FilaVersion> {
  const [fila] = await tx.consultar<FilaVersion>(
    `select ${COLUMNAS}
     from versiones_modulo v
     join modulos m on m.id = v.modulo_id
     where v.id = $1 and m.profesional_id = $2
     for update`,
    [versionId, profesionalId],
  );
  if (!fila) throw noEncontrado();
  return fila;
}

export async function guardarCambios(
  ctx: ConIdentidad,
  versionId: string,
  contenido: Contenido,
): Promise<VersionDeProfesional> {
  const profesional = await profesionalDe(ctx);
  const campos = soloContenido(contenido);
  exigirGuardable(campos);
  const ahora = ctx.reloj();
  return ctx.db.transaccion(async (tx) => {
    const fila = await filaDe(tx, profesional.id, exigirId(versionId));
    const editada = traducir(() => editar(aDominio(fila), campos));
    const [actualizada] = await tx.consultar<FilaVersion>(
      `update versiones_modulo
       set nombre = $2, sesiones = $3, minutos = $4, capa = $5,
           descripcion = $6, pautas = $7
       where id = $1
       returning ${COLUMNAS.replaceAll("v.", "")}`,
      [
        fila.id,
        editada.nombre,
        editada.sesiones,
        editada.minutos,
        editada.capa,
        editada.descripcion,
        editada.pautas,
      ],
    );
    await registrarCambio(tx, {
      quien: ctx.identidad.id,
      rol: "profesional",
      accion: "modulo.editar",
      objeto: `modulos/${fila.modulo_id}/versiones/${fila.numero}`,
      antes: { estado: fila.estado },
      despues: { estado: fila.estado },
      en: ahora,
    });
    return aVersion(actualizada);
  });
}

export async function enviarVersion(
  ctx: ConIdentidad,
  versionId: string,
): Promise<VersionDeProfesional> {
  const profesional = await profesionalDe(ctx);
  const ahora = ctx.reloj();
  return ctx.db.transaccion(async (tx) => {
    const fila = await filaDe(tx, profesional.id, exigirId(versionId));
    const enviada = traducir(() => enviar(aDominio(fila)));
    const [actualizada] = await tx.consultar<FilaVersion>(
      `update versiones_modulo
       set estado = 'en_revision', enviada_en = $2
       where id = $1
       returning ${COLUMNAS.replaceAll("v.", "")}`,
      [fila.id, ahora],
    );
    await registrarCambio(tx, {
      quien: ctx.identidad.id,
      rol: "profesional",
      accion: "modulo.enviar",
      objeto: `modulos/${fila.modulo_id}/versiones/${fila.numero}`,
      antes: { estado: fila.estado },
      despues: { estado: enviada.estado },
      en: ahora,
    });
    return aVersion(actualizada);
  });
}

export async function nuevaVersionDe(
  ctx: ConIdentidad,
  moduloId: string,
): Promise<VersionDeProfesional> {
  const profesional = await profesionalDe(ctx);
  const ahora = ctx.reloj();
  return ctx.db.transaccion(async (tx) => {
    const [modulo] = await tx.consultar<{ id: string }>(
      `select id from modulos
       where id = $1 and profesional_id = $2
       for update`,
      [exigirId(moduloId), profesional.id],
    );
    if (!modulo) throw noEncontrado();
    const filas = await tx.consultar<FilaVersion>(
      `select ${COLUMNAS}
       from versiones_modulo v
       where v.modulo_id = $1
       order by v.numero`,
      [modulo.id],
    );
    const borrador = traducir(() => nuevaVersion(filas.map(aDominio)));
    const guardada = await insertarVersion(tx, modulo.id, borrador, null);
    await registrarCambio(tx, {
      quien: ctx.identidad.id,
      rol: "profesional",
      accion: "modulo.version",
      objeto: `modulos/${modulo.id}/versiones/${guardada.numero}`,
      despues: { estado: "borrador", numero: guardada.numero },
      en: ahora,
    });
    return guardada;
  });
}
