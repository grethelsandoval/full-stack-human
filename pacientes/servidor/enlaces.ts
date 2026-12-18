import { createHash, randomBytes } from "node:crypto";
import { esUuid, validarMensaje } from "../../compartido/contrato.ts";
import type { Db } from "../../servidor/comun/db.ts";
import {
  ErrorApi,
  conflicto,
  noEncontrado,
  noValido,
  sinPermiso,
} from "../../servidor/comun/errores.ts";
import { registrarAcceso } from "./comun/accesos.ts";
import type { Contexto } from "./comun/contexto.ts";

/** A question the builder answers. The licensed wording is not in this build. */
export interface Pregunta {
  id: string;
  texto: string;
}

/** One choice on the scale shared by every question of an instrument. */
export interface Opcion {
  id: string;
  texto: string;
}

/**
 * A test the builder walks through. `id` is `bessi` or `bigfive`: those are
 * the only values the patients database can store. The questions themselves
 * stay out of this build until the license arrives.
 */
export interface Instrumento {
  id: string;
  preguntas: readonly Pregunta[];
  opciones: readonly Opcion[];
}

/** No licensed questions ship here. Tests pass an invented instrument. */
const SIN_INSTRUMENTOS: readonly Instrumento[] = [];

let configurados: readonly Instrumento[] = SIN_INSTRUMENTOS;

/** Replaces the configured instruments. An empty list disables new links. */
export function usarInstrumentos(lista: readonly Instrumento[]): void {
  configurados = lista;
}

export function instrumentosConfigurados(): readonly Instrumento[] {
  return configurados;
}

/** The link is valid until this many milliseconds after it was created. */
export const VIGENCIA_MS = 24 * 60 * 60 * 1000;

/**
 * Public attempts one connection may make in an hour. The issue requires a
 * cap and does not set the number: five matches the companies form, enough
 * to open the link and send the answers, and it stops a burst.
 */
export const MAXIMO_INTENTOS_POR_HORA = 5;
const HORA_MS = 60 * 60 * 1000;

const MENSAJE_LICENCIA =
  "Falta la licencia de las pruebas. Todavía no se puede crear el enlace.";
const MENSAJE_RESPUESTAS =
  "Revisa tus respuestas: falta alguna o no corresponde a la pregunta.";
const MENSAJE_CONFIRMA = "Confirma que eres tú para continuar.";
const MENSAJE_COMPLETAS =
  "Este builder ya completó las pruebas. No hace falta otro enlace.";

const AVISOS = {
  vencido: {
    titulo: "Este enlace ya venció",
    mensaje:
      "Pide uno nuevo a tu profesional. Puedes hacerlo en el chat de tu sesión.",
  },
  usado: {
    titulo: "Ya respondiste con este enlace",
    mensaje:
      "Se usa una sola vez y no muestra tus respuestas. Tu profesional te dará la devolución en las sesiones.",
  },
  no_valido: {
    titulo: "Este enlace no es válido",
    mensaje:
      "Pide uno nuevo a tu profesional. Puedes hacerlo en el chat de tu sesión.",
  },
} as const;

export type EstadoAlAbrir = "bienvenida" | "vencido" | "usado" | "no_valido";

const AL_CONTRATO = { bessi: "bessi", bigfive: "big_five" } as const;
type IdPrueba = keyof typeof AL_CONTRATO;

export interface EnlaceAbierto {
  venceEn: Date;
  usadoEn: Date | null;
  anuladoEn: Date | null;
}

/**
 * Welcome, expired, already used, or not valid. An annulled link is not
 * valid: that screen does not say whose it was. Used wins over expired.
 */
export function clasificarEnlace(
  enlace: EnlaceAbierto | null,
  ahora: Date,
): EstadoAlAbrir {
  if (!enlace || enlace.anuladoEn) return "no_valido";
  if (enlace.usadoEn) return "usado";
  if (ahora.getTime() >= enlace.venceEn.getTime()) return "vencido";
  return "bienvenida";
}

/** SHA-256 of the secret the person sees. The secret itself is never stored. */
export function huellaDe(secreto: string): string {
  return createHash("sha256").update(secreto).digest("hex");
}

/** 256 bits, URL-safe, shown once. */
export function generarSecreto(): string {
  return randomBytes(32).toString("base64url");
}

interface Ventana {
  inicio: number;
  intentos: number;
}

const ventanas = new Map<string, Ventana>();

/** Clears the in-memory attempt windows. Each server process keeps its own. */
export function reiniciarIntentos(): void {
  ventanas.clear();
}

/**
 * Fingerprint of the connection. The address and the user agent are only
 * used to compute it: nothing else stores them, and the link is not part
 * of the material.
 */
export function huellaDeConexion(cabeceras: Headers): string {
  const reenviada =
    cabeceras.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";
  const real = cabeceras.get("x-real-ip")?.trim() ?? "";
  const agente = cabeceras.get("user-agent")?.trim() ?? "";
  const material = [reenviada || real, agente].filter(Boolean).join("\n");
  return createHash("sha256")
    .update(material || "sin-conexion")
    .digest("hex");
}

const demasiado = () =>
  new ErrorApi(
    "demasiados_intentos",
    429,
    "Recibimos varios intentos desde esta conexión. Espera una hora e inténtalo otra vez.",
  );

/** Counts one public attempt. At the exact hour the window starts over. */
export function consumirIntento(cabeceras: Headers, ahora: Date): void {
  const clave = huellaDeConexion(cabeceras);
  const momento = ahora.getTime();
  const previa = ventanas.get(clave);
  if (!previa || momento - previa.inicio >= HORA_MS) {
    ventanas.set(clave, { inicio: momento, intentos: 1 });
    if (ventanas.size > 1000) {
      for (const [id, ventana] of ventanas) {
        if (momento - ventana.inicio >= HORA_MS) ventanas.delete(id);
      }
    }
    return;
  }
  if (previa.intentos >= MAXIMO_INTENTOS_POR_HORA) throw demasiado();
  previa.intentos += 1;
}

export const ENCABEZADO_ENLACE = "fsh-enlace";

function secretoDe(cabeceras: Headers): string {
  return cabeceras.get(ENCABEZADO_ENLACE)?.trim() ?? "";
}

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

function exigirProfesional(contexto: Contexto) {
  const quien = contexto.identidad;
  if (!quien?.segundoFactor) throw sinPermiso(MENSAJE_CONFIRMA);
  return quien;
}

function esIdPrueba(id: string): id is IdPrueba {
  return id === "bessi" || id === "bigfive";
}

function instrumentosParaCrear(): readonly Instrumento[] {
  const lista = instrumentosConfigurados();
  if (lista.length === 0) throw noValido(MENSAJE_LICENCIA);
  const vistos = new Set<string>();
  for (const item of lista) {
    if (!esIdPrueba(item.id) || vistos.has(item.id)) {
      throw noValido("Esas pruebas no están disponibles.");
    }
    vistos.add(item.id);
    if (item.preguntas.length === 0 || item.opciones.length === 0) {
      throw noValido("Esas pruebas no están disponibles.");
    }
    const preguntas = new Set<string>();
    for (const pregunta of item.preguntas) {
      if (pregunta.id === "" || preguntas.has(pregunta.id)) {
        throw noValido("Esas pruebas no están disponibles.");
      }
      preguntas.add(pregunta.id);
    }
    const opciones = new Set<string>();
    for (const opcion of item.opciones) {
      if (opcion.id === "" || opciones.has(opcion.id)) {
        throw noValido("Esas pruebas no están disponibles.");
      }
      opciones.add(opcion.id);
    }
  }
  return lista;
}

/**
 * The configured tests this builder has not completed. Each test is answered
 * once: a link only asks for the ones still missing.
 */
async function pendientes(db: Db, codigo: string): Promise<readonly Instrumento[]> {
  const lista = instrumentosParaCrear();
  const hechas = await db.consultar<{ prueba: string }>(
    `select prueba from pruebas where codigo = $1 and estado = 'completado'`,
    [codigo],
  );
  const completas = new Set(hechas.map((fila) => fila.prueba));
  return lista.filter((item) => !completas.has(item.id));
}

function leerCodigo(cuerpo: unknown): string {
  if (!esObjeto(cuerpo) || Object.keys(cuerpo).join(",") !== "codigo") {
    throw noValido();
  }
  const codigo = cuerpo.codigo;
  if (typeof codigo !== "string" || !esUuid(codigo)) throw noValido();
  return codigo;
}

export interface EnlaceCreado {
  secreto: string;
  venceEn: string;
}

/**
 * Creates a one-time link for a builder this professional attends.
 * Only the fingerprint is stored. A new link annuls the previous unused one.
 */
export async function crearEnlace(
  contexto: Contexto,
  cuerpo: unknown,
): Promise<EnlaceCreado> {
  instrumentosParaCrear();
  const codigo = leerCodigo(cuerpo);
  const quien = exigirProfesional(contexto);
  const ahora = contexto.reloj();
  const secreto = generarSecreto();
  const vence = new Date(ahora.getTime() + VIGENCIA_MS);

  await contexto.db.transaccion(async (tx) => {
    const asignada = await tx.consultar(
      `select 1 as ok from asignaciones a
         join profesionales p on p.id = a.profesional_id
        where a.codigo = $1 and a.profesional_id = $2 and p.estado = 'activa'`,
      [codigo, quien.profesionalId],
    );
    if (asignada.length !== 1) throw noEncontrado();
    if ((await pendientes(tx, codigo)).length === 0) {
      throw conflicto(MENSAJE_COMPLETAS);
    }
    await tx.consultar(
      `update enlaces set anulado_en = $2
        where codigo = $1 and anulado_en is null and usado_en is null`,
      [codigo, ahora],
    );
    await tx.consultar(
      `insert into enlaces
         (codigo, profesional_id, huella, creado_en, vence_en)
       values ($1, $2, $3, $4, $5)`,
      [codigo, quien.profesionalId, huellaDe(secreto), ahora, vence],
    );
    await registrarAcceso(tx, {
      profesionalId: quien.profesionalId,
      codigo,
      accion: "crear_enlace",
      en: ahora,
    });
  });

  return { secreto, venceEn: vence.toISOString() };
}

interface FilaEnlace {
  id: string;
  codigo: string;
  vence_en: Date;
  usado_en: Date | null;
  anulado_en: Date | null;
}

function copiarInstrumentos(lista: readonly Instrumento[]) {
  return lista.map((item) => ({
    id: item.id,
    preguntas: item.preguntas.map((pregunta) => ({
      id: pregunta.id,
      texto: pregunta.texto,
    })),
    opciones: item.opciones.map((opcion) => ({
      id: opcion.id,
      texto: opcion.texto,
    })),
  }));
}

async function buscar(
  db: Db,
  secreto: string,
  bloquear: boolean,
): Promise<FilaEnlace | null> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(secreto)) return null;
  const [fila] = await db.consultar<FilaEnlace>(
    `select id, codigo, vence_en, usado_en, anulado_en
       from enlaces where huella = $1${bloquear ? " for update" : ""}`,
    [huellaDe(secreto)],
  );
  return fila ?? null;
}

function vista(
  fila: FilaEnlace | null,
  ahora: Date,
  faltan: readonly Instrumento[],
) {
  let estado = clasificarEnlace(
    fila
      ? {
          venceEn: fila.vence_en,
          usadoEn: fila.usado_en,
          anuladoEn: fila.anulado_en,
        }
      : null,
    ahora,
  );
  // Nada que responder: las pruebas se completaron con otro enlace.
  if (estado === "bienvenida" && faltan.length === 0) estado = "usado";
  if (estado === "bienvenida" && fila) {
    return {
      estado,
      venceEn: fila.vence_en.toISOString(),
      instrumentos: copiarInstrumentos(faltan),
    };
  }
  const aviso = AVISOS[estado === "bienvenida" ? "no_valido" : estado];
  return { estado, titulo: aviso.titulo, mensaje: aviso.mensaje };
}

/** Opens a link without an account. The three failures carry no answers. */
export async function abrirEnlace(contexto: Contexto, cabeceras: Headers) {
  const ahora = contexto.reloj();
  const fila = await buscar(contexto.db, secretoDe(cabeceras), false);
  const faltan = fila ? await pendientes(contexto.db, fila.codigo) : [];
  return vista(fila, ahora, faltan);
}

function leerRespuestas(
  cuerpo: unknown,
  instrumentos: readonly Instrumento[],
): Record<string, Record<string, string>> {
  if (!esObjeto(cuerpo) || Object.keys(cuerpo).join(",") !== "respuestas") {
    throw noValido(MENSAJE_RESPUESTAS);
  }
  const respuestas = cuerpo.respuestas;
  if (!esObjeto(respuestas)) throw noValido(MENSAJE_RESPUESTAS);
  const esperados = instrumentos.map((item) => item.id).sort().join(",");
  if (Object.keys(respuestas).sort().join(",") !== esperados) {
    throw noValido(MENSAJE_RESPUESTAS);
  }
  const limpio: Record<string, Record<string, string>> = {};
  for (const instrumento of instrumentos) {
    const parte = respuestas[instrumento.id];
    if (!esObjeto(parte)) throw noValido(MENSAJE_RESPUESTAS);
    const preguntas = instrumento.preguntas.map((pregunta) => pregunta.id);
    if (Object.keys(parte).sort().join(",") !== [...preguntas].sort().join(",")) {
      throw noValido(MENSAJE_RESPUESTAS);
    }
    const opciones = new Set(instrumento.opciones.map((opcion) => opcion.id));
    const fila: Record<string, string> = {};
    for (const pregunta of instrumento.preguntas) {
      const valor = parte[pregunta.id];
      if (typeof valor !== "string" || !opciones.has(valor)) {
        throw noValido(MENSAJE_RESPUESTAS);
      }
      fila[pregunta.id] = valor;
    }
    limpio[instrumento.id] = fila;
  }
  return limpio;
}

function esUnico(error: unknown) {
  const actual = error as { code?: unknown; cause?: { code?: unknown } };
  return actual.code === "23505" || actual.cause?.code === "23505";
}

/**
 * Saves the answers, marks the link used, and queues `estado_prueba`.
 * All three happen in one transaction: the second of two races saves nothing.
 */
export async function responderEnlace(
  contexto: Contexto,
  cabeceras: Headers,
  cuerpo: unknown,
): Promise<{ estado: "terminado" }> {
  instrumentosParaCrear();
  const ahora = contexto.reloj();
  const secreto = secretoDe(cabeceras);

  await contexto.db.transaccion(async (tx) => {
    const fila = await buscar(tx, secreto, true);
    const estado = clasificarEnlace(
      fila
        ? {
            venceEn: fila.vence_en,
            usadoEn: fila.usado_en,
            anuladoEn: fila.anulado_en,
          }
        : null,
      ahora,
    );
    if (!fila || estado !== "bienvenida") {
      throw conflicto(AVISOS[estado === "bienvenida" ? "no_valido" : estado].mensaje);
    }
    const instrumentos = await pendientes(tx, fila.codigo);
    if (instrumentos.length === 0) throw conflicto(AVISOS.usado.mensaje);
    const respuestas = leerRespuestas(cuerpo, instrumentos);

    for (const instrumento of instrumentos) {
      if (!esIdPrueba(instrumento.id)) {
        throw noValido("Esas pruebas no están disponibles.");
      }
      let guardadas: { codigo: string }[];
      try {
        guardadas = await tx.consultar<{ codigo: string }>(
          `insert into pruebas
             (codigo, prueba, estado, respuestas, completada_en)
           values ($1, $2, 'completado', $3, $4)
           on conflict (codigo, prueba) do update
             set estado = 'completado',
                 respuestas = excluded.respuestas,
                 completada_en = excluded.completada_en
           where pruebas.estado <> 'completado'
           returning codigo`,
          [fila.codigo, instrumento.id, respuestas[instrumento.id], ahora],
        );
      } catch (error) {
        if (esUnico(error)) throw conflicto(AVISOS.usado.mensaje);
        throw error;
      }
      if (guardadas.length !== 1) throw conflicto(AVISOS.usado.mensaje);

      const aviso = validarMensaje("a_app", {
        tipo: "estado_prueba",
        codigo: fila.codigo,
        prueba: AL_CONTRATO[instrumento.id],
        estado: "completado",
        fecha: ahora.toISOString(),
      });
      if (!aviso.ok) throw new Error("Aviso a la app no válido.");
      const { tipo, ...datos } = aviso.mensaje;
      await tx.consultar(
        `insert into mensajes_salida (tipo, datos, creado_en)
         values ($1, $2, $3)`,
        [tipo, datos, ahora],
      );
    }

    const marcados = await tx.consultar(
      `update enlaces set usado_en = $2
        where id = $1 and usado_en is null and anulado_en is null
        returning id`,
      [fila.id, ahora],
    );
    if (marcados.length !== 1) throw conflicto(AVISOS.usado.mensaje);
  });

  return { estado: "terminado" };
}
