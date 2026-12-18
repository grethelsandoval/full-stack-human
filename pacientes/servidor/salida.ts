// Lo que pacientes le cuenta a la app: estado de una prueba y registro de
// acceso. Misma cola, misma espera creciente y el mismo orden por builder.
// Los nombres se piden al abrir la lista y no se guardan.

import { validarMensaje, type AccionAcceso } from "../../compartido/contrato.ts";
import { clavesDeFirma, firmarPeticion } from "../../compartido/firma.ts";
import type { Contexto } from "./comun/contexto.ts";
import { RUTA_ENTRADA } from "./entrada.ts";

const URL_APP = "FSH_URL_APP";
const ESPERA_RESPUESTA_MS = 5_000;
const PASOS_MS = [1_000, 5_000, 30_000, 120_000, 600_000, 3_600_000];

const ACCION: Record<string, AccionAcceso> = {
  abrir: "abrir",
  abrir_carpeta: "abrir",
  cambiar: "cambiar",
  escribir_nota: "cambiar",
  corregir_nota: "cambiar",
  crear_enlace: "cambiar",
};

export interface NombrePedido {
  codigo: string;
  nombre: string;
}

interface Pendiente {
  id: number;
  tipo: string;
  datos: unknown;
  creado_en: Date;
  intentos: number;
}

/** La misma espera que en la app: acumulada desde el alta del mensaje. */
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

function sujeto(datos: unknown) {
  const campos = objeto(datos);
  if (typeof campos.codigo === "string") return `codigo:${campos.codigo}`;
  return `profesional:${String(campos.profesional ?? campos.profesional_id ?? "")}`;
}

function listo(fila: Pendiente, ahora: number) {
  return ahora >= fila.creado_en.getTime() + esperaReintento(fila.intentos);
}

function alContrato(tipo: string, datos: unknown) {
  const campos = objeto(datos);
  if (tipo === "estado_prueba") {
    return validarMensaje("a_app", {
      tipo,
      codigo: campos.codigo,
      prueba: campos.prueba === "bigfive" ? "big_five" : campos.prueba,
      estado: campos.estado,
      fecha: campos.fecha,
    });
  }
  if (tipo === "acceso") {
    const cruda = typeof campos.accion === "string" ? campos.accion : "";
    return validarMensaje("a_app", {
      tipo,
      profesional: campos.profesional ?? campos.profesional_id,
      codigo: campos.codigo,
      accion: ACCION[cruda],
      fecha: campos.fecha ?? campos.en,
    });
  }
  return validarMensaje(
    "a_app",
    campos.tipo === tipo ? campos : { tipo, ...campos },
  );
}

function destino() {
  const url = process.env[URL_APP];
  if (!url) return null;
  try {
    return { url, clave: clavesDeFirma("a_app", process.env).actual };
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

/** Envía estados y accesos pendientes, en orden por builder. */
export async function entregarAApp({ db, reloj }: Pick<Contexto, "db" | "reloj">) {
  const hacia = destino();
  if (!hacia) return;
  const filas = await db.consultar<Pendiente>(
    `select id, tipo, datos, creado_en, intentos from mensajes_salida
     where entregado_en is null
     order by creado_en, id`,
  );
  const ahora = reloj().getTime();
  const grupos = new Map<string, Pendiente[]>();
  for (const fila of filas) {
    const clave = sujeto(fila.datos);
    grupos.set(clave, [...(grupos.get(clave) ?? []), fila]);
  }
  const cabezas = [...grupos.values()]
    .map((lista) => lista[0])
    .sort((a, b) => a.creado_en.getTime() - b.creado_en.getTime());

  for (const cabeza of cabezas) {
    const lista = grupos.get(sujeto(cabeza.datos)) ?? [];
    for (const fila of lista) {
      if (!listo(fila, ahora)) break;
      const validado = alContrato(fila.tipo, fila.datos);
      if (!validado.ok) {
        await db.consultar(
          `update mensajes_salida set intentos = intentos + 1
           where id = $1 and entregado_en is null`,
          [fila.id],
        );
        break;
      }
      const cuerpo = JSON.stringify(validado.mensaje);
      const ok = await postear(
        hacia.url,
        hacia.clave,
        String(fila.id),
        cuerpo,
        ahora,
      ).catch(() => false);
      if (!ok) {
        await db.consultar(
          `update mensajes_salida set intentos = intentos + 1
           where id = $1 and entregado_en is null`,
          [fila.id],
        );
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

function reserva(codigo: string): NombrePedido {
  return { codigo, nombre: `Builder ${codigo.slice(-4)}` };
}

function leerNombres(valor: unknown, pedidos: readonly string[]) {
  const lista =
    typeof valor === "object" &&
    valor !== null &&
    Array.isArray((valor as { nombres?: unknown }).nombres)
      ? (valor as { nombres: unknown[] }).nombres
      : [];
  const porCodigo = new Map<string, string>();
  for (const item of lista) {
    if (typeof item !== "object" || item === null) continue;
    const { codigo, nombre } = item as { codigo?: unknown; nombre?: unknown };
    if (typeof codigo !== "string" || typeof nombre !== "string" || nombre === "") {
      continue;
    }
    porCodigo.set(codigo, nombre);
  }
  return pedidos
    .filter((codigo) => porCodigo.has(codigo))
    .map((codigo) => ({ codigo, nombre: porCodigo.get(codigo) ?? "" }));
}

/**
 * Pide los nombres al abrir la lista. Si la app no responde, cada código se
 * ve como «Builder» y sus 4 últimos caracteres. No se escribe nada.
 */
export async function pedirNombres(
  { reloj }: Pick<Contexto, "db" | "reloj">,
  profesionalId: string,
  codigos: readonly string[],
): Promise<NombrePedido[]> {
  const fallback = () => codigos.map(reserva);
  if (codigos.length === 0) return [];
  const validado = validarMensaje("a_app", {
    tipo: "nombres",
    profesional: profesionalId,
    codigos: [...codigos],
  });
  const hacia = destino();
  if (!validado.ok || !hacia) return fallback();
  const cuerpo = JSON.stringify(validado.mensaje);
  try {
    const encabezados = await firmarPeticion(
      { metodo: "POST", ruta: RUTA_ENTRADA, cuerpo },
      hacia.clave,
      reloj().getTime(),
    );
    const respuesta = await fetch(new URL(RUTA_ENTRADA, hacia.url), {
      method: "POST",
      headers: { "content-type": "application/json", ...encabezados },
      body: cuerpo,
      redirect: "error",
      signal: AbortSignal.timeout(ESPERA_RESPUESTA_MS),
    });
    if (!respuesta.ok) {
      await respuesta.body?.cancel().catch(() => undefined);
      return fallback();
    }
    return leerNombres(await respuesta.json(), codigos);
  } catch {
    return fallback();
  }
}
