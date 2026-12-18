// Entrega lo pendiente a pacientes y aplica lo que pacientes envía de vuelta.
// Si el otro sitio no responde, la app sigue: el mensaje queda y se reintenta
// con más espera. Una baja no espera y sale antes que el resto.

import {
  validarMensaje,
  type MensajeAApp,
  type Prueba as PruebaContrato,
} from "../compartido/contrato.ts";
import {
  clavesDeFirma,
  ENCABEZADO_FECHA,
  ENCABEZADO_FIRMA,
  ENCABEZADO_ID,
  firmarPeticion,
  verificar,
} from "../compartido/firma.ts";
import type { Db } from "./comun/db.ts";
import { ErrorApi, noValido, sinSesion } from "./comun/errores.ts";
import type { Prueba } from "./comun/tablas.ts";
import type { Contexto } from "./comun/tipos.ts";

export const RUTA_ENTRADA = "/api/entrada";
const URL_PACIENTES = "FSH_URL_PACIENTES";
const ESPERA_RESPUESTA_MS = 5_000;
const PASOS_MS = [1_000, 5_000, 30_000, 120_000, 600_000, 3_600_000];

const A_BASE: Record<PruebaContrato, Prueba> = {
  check: "check",
  bessi: "bessi",
  big_five: "bigfive",
};
const A_CONTRATO: Record<Prueba, PruebaContrato> = {
  check: "check",
  bessi: "bessi",
  bigfive: "big_five",
};

export interface EstadoConsultado {
  prueba: PruebaContrato;
  estado: "pendiente" | "completado";
  /** Solo cuando está completado: la tabla no guarda fecha de un pendiente. */
  fecha: string | null;
}

export interface NombreDeBuilder {
  codigo: string;
  nombre: string;
}

interface Pendiente {
  id: string;
  tipo: string;
  datos: unknown;
  creado_en: Date;
  intentos: number;
}

interface PeticionFirmada {
  texto: string;
  cabeceras: Headers;
  consulta: URLSearchParams;
  cuerpo: unknown;
}

/** Espera acumulada desde que se creó el mensaje, después de tantos fallos. */
export function esperaReintento(intentos: number): number {
  let total = 0;
  for (let i = 0; i < intentos; i++) {
    total += PASOS_MS[Math.min(i, PASOS_MS.length - 1)];
  }
  return total;
}

function objeto(valor: unknown): Record<string, unknown> {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor)
    ? (valor as Record<string, unknown>)
    : {};
}

function sujeto(tipo: string, datos: unknown): string {
  const campos = objeto(datos);
  if (tipo === "profesional_activa" || tipo === "profesional_baja") {
    return `profesional:${String(campos.profesional ?? "")}`;
  }
  if (typeof campos.codigo === "string") return `codigo:${campos.codigo}`;
  return `profesional:${String(campos.profesional ?? "")}`;
}

function listo(fila: Pendiente, ahora: number) {
  if (fila.tipo === "profesional_baja") return true;
  return ahora >= fila.creado_en.getTime() + esperaReintento(fila.intentos);
}

function rutaDe(consulta: URLSearchParams) {
  const qs = consulta.toString();
  return qs ? `${RUTA_ENTRADA}?${qs}` : RUTA_ENTRADA;
}

function destino() {
  const url = process.env[URL_PACIENTES];
  if (!url) return null;
  try {
    return { url, clave: clavesDeFirma("a_pacientes", process.env).actual };
  } catch {
    return null;
  }
}

async function postear(
  url: string,
  clave: string,
  id: string,
  cuerpo: string,
  ahora: number,
) {
  const encabezados = await firmarPeticion(
    { metodo: "POST", ruta: RUTA_ENTRADA, cuerpo, id },
    clave,
    ahora,
  );
  const respuesta = await fetch(new URL(RUTA_ENTRADA, url), {
    method: "POST",
    headers: { "content-type": "application/json", ...encabezados },
    body: cuerpo,
    redirect: "error",
    signal: AbortSignal.timeout(ESPERA_RESPUESTA_MS),
  });
  await respuesta.body?.cancel().catch(() => undefined);
  return respuesta.ok;
}

async function anotarFallo(db: Db, id: string) {
  await db.consultar(
    `update mensajes_salida set intentos = intentos + 1
     where id = $1 and entregado_en is null`,
    [id],
  );
}

/**
 * Envía lo pendiente, en orden por builder o profesional. Si uno falla, los
 * siguientes de esa persona esperan y los demás siguen. La baja se intenta
 * en el momento, aunque le toque esperar a las otras.
 */
export async function entregarAPacientes({ db, reloj }: Contexto) {
  const hacia = destino();
  if (!hacia) return;
  const filas = await db.consultar<Pendiente>(
    `select id, tipo, datos, creado_en, intentos from mensajes_salida
     where destino = 'pacientes' and entregado_en is null
     order by creado_en, id`,
  );
  const ahora = reloj().getTime();
  const grupos = new Map<string, Pendiente[]>();
  for (const fila of filas) {
    const clave = sujeto(fila.tipo, fila.datos);
    grupos.set(clave, [...(grupos.get(clave) ?? []), fila]);
  }
  const cabezas = [...grupos.values()].flatMap((lista) =>
    lista[0] ? [lista[0]] : [],
  );
  cabezas.sort((a, b) => {
    const prioridad =
      Number(b.tipo === "profesional_baja") -
      Number(a.tipo === "profesional_baja");
    if (prioridad !== 0) return prioridad;
    return a.creado_en.getTime() - b.creado_en.getTime();
  });

  for (const cabeza of cabezas) {
    const lista = grupos.get(sujeto(cabeza.tipo, cabeza.datos)) ?? [];
    for (const fila of lista) {
      if (!listo(fila, ahora)) break;
      const validado = validarMensaje(
        "a_pacientes",
        objeto(fila.datos).tipo === fila.tipo
          ? fila.datos
          : { tipo: fila.tipo, ...objeto(fila.datos) },
      );
      if (!validado.ok) {
        await anotarFallo(db, fila.id);
        break;
      }
      const cuerpo = JSON.stringify(validado.mensaje);
      const ok = await postear(hacia.url, hacia.clave, fila.id, cuerpo, ahora).catch(
        () => false,
      );
      if (!ok) {
        await anotarFallo(db, fila.id);
        break;
      }
      await db.consultar(
        `update mensajes_salida set entregado_en = $2
         where id = $1 and entregado_en is null`,
        [fila.id, new Date(ahora)],
      );
    }
  }
}

/** Firma de pacientes hacia la app. Sin ella no se lee el mensaje. */
export async function comprobarFirmaDePacientes(
  ahora: Date,
  peticion: Omit<PeticionFirmada, "cuerpo">,
) {
  const fecha = peticion.cabeceras.get(ENCABEZADO_FECHA);
  const id = peticion.cabeceras.get(ENCABEZADO_ID);
  const firma = peticion.cabeceras.get(ENCABEZADO_FIRMA);
  if (!fecha || !id || !firma) return false;
  let claves: string[];
  try {
    claves = clavesDeFirma("a_app", process.env).validas;
  } catch {
    return false;
  }
  const resultado = await verificar(
    {
      metodo: "POST",
      ruta: rutaDe(peticion.consulta),
      fecha,
      id,
      cuerpo: peticion.texto,
      firma,
    },
    claves,
    ahora.getTime(),
  );
  return resultado.ok;
}

async function esNuevo(tx: Db, id: string, en: Date) {
  const filas = await tx.consultar(
    `insert into mensajes_recibidos (id, en) values ($1, $2)
     on conflict do nothing returning id`,
    [id, en],
  );
  return filas.length === 1;
}

async function guardarEstado(
  tx: Db,
  mensaje: Extract<MensajeAApp, { tipo: "estado_prueba" }>,
) {
  const [persona] = await tx.consultar<{ id: string }>(
    "select id from personas where codigo_paciente = $1 and borrada_en is null",
    [mensaje.codigo],
  );
  if (!persona) {
    throw new ErrorApi(
      "no_disponible",
      503,
      "Todavía no podemos guardar este estado.",
    );
  }
  const completado = mensaje.estado === "completado";
  await tx.consultar(
    `insert into estado_pruebas (persona_id, prueba, estado, completada_en)
     values ($1, $2, $3, $4)
     on conflict (persona_id, prueba) do update
     set estado = excluded.estado, completada_en = excluded.completada_en`,
    [
      persona.id,
      A_BASE[mensaje.prueba],
      completado ? "completada" : "sin_empezar",
      completado ? new Date(mensaje.fecha) : null,
    ],
  );
}

async function guardarAcceso(
  tx: Db,
  mensaje: Extract<MensajeAApp, { tipo: "acceso" }>,
) {
  await tx.consultar(
    `insert into accesos_pacientes (profesional_id, codigo_paciente, accion, en)
     select $1, $2, $3, $4
     where not exists (
       select 1 from accesos_pacientes
       where profesional_id = $1 and codigo_paciente = $2 and accion = $3 and en = $4
     )`,
    [mensaje.profesional, mensaje.codigo, mensaje.accion, new Date(mensaje.fecha)],
  );
}

/** Nombres de los builders de esa profesional. Los demás códigos no salen. */
export async function nombresDe(
  db: Db,
  profesionalId: string,
  codigos: readonly string[],
): Promise<NombreDeBuilder[]> {
  if (codigos.length === 0) return [];
  const marcas = codigos.map((_, i) => `$${i + 2}`).join(", ");
  return db.consultar<NombreDeBuilder>(
    `select p.codigo_paciente as codigo, p.nombre
     from personas p
     where p.borrada_en is null
       and p.nombre is not null
       and p.codigo_paciente in (${marcas})
       and exists (
         select 1 from sesiones s
         where s.persona_id = p.id and s.profesional_id = $1
       )
     order by p.codigo_paciente`,
    [profesionalId, ...codigos],
  );
}

/**
 * Estado que la app puede mostrar. Nunca incluye respuestas, puntajes ni notas:
 * eso no está en esta base.
 */
export async function consultarEstadoPruebas(
  db: Db,
  personaId: string,
): Promise<EstadoConsultado[]> {
  const filas = await db.consultar<{
    prueba: Prueba;
    estado: string;
    completada_en: Date | null;
  }>(
    `select prueba, estado, completada_en from estado_pruebas
     where persona_id = $1 order by prueba`,
    [personaId],
  );
  return filas.map((fila) => ({
    prueba: A_CONTRATO[fila.prueba],
    estado: fila.estado === "completada" ? "completado" : "pendiente",
    fecha: fila.completada_en ? new Date(fila.completada_en).toISOString() : null,
  }));
}

/** Aplica un mensaje firmado de pacientes, o responde los nombres pedidos. */
export async function recibirDePacientes(
  { db, reloj }: Contexto,
  peticion: PeticionFirmada,
): Promise<{ nombres: NombreDeBuilder[] } | undefined> {
  const id = peticion.cabeceras.get(ENCABEZADO_ID);
  if (!id) throw sinSesion();
  const validado = validarMensaje("a_app", peticion.cuerpo);
  if (!validado.ok) throw noValido();
  const ahora = reloj();
  const mensaje = validado.mensaje;

  if (mensaje.tipo === "nombres") {
    let nombres: NombreDeBuilder[] = [];
    const primero = await db.transaccion(async (tx) => {
      if (!(await esNuevo(tx, id, ahora))) return false;
      nombres = await nombresDe(tx, mensaje.profesional, mensaje.codigos);
      return true;
    });
    if (!primero) throw sinSesion("Esta petición ya se recibió.");
    return { nombres };
  }

  await db.transaccion(async (tx) => {
    if (!(await esNuevo(tx, id, ahora))) return;
    if (mensaje.tipo === "estado_prueba") await guardarEstado(tx, mensaje);
    else if (mensaje.tipo === "acceso") await guardarAcceso(tx, mensaje);
    else throw noValido();
  });
  return undefined;
}
