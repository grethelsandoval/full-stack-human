// La pantalla pide el registro a la app con `lista_accesos`. Lo que sigue en
// la cola de salida se muestra como «enviándose» y no lleva contenido.

import {
  esFechaUtc,
  esUuid,
  validarMensaje,
  type AccionAcceso,
} from "../../compartido/contrato.ts";
import { clavesDeFirma, firmarPeticion } from "../../compartido/firma.ts";
import { ErrorApi, noValido, sinPermiso } from "../../servidor/comun/errores.ts";
import type { Contexto } from "./comun/contexto.ts";
import { RUTA_ENTRADA } from "./entrada.ts";

const URL_APP = "FSH_URL_APP";
const ESPERA_MS = 5_000;

const ACCION: Record<string, AccionAcceso> = {
  abrir: "abrir",
  abrir_carpeta: "abrir",
  cambiar: "cambiar",
  escribir_nota: "cambiar",
  corregir_nota: "cambiar",
  crear_enlace: "cambiar",
};

export interface FilaAcceso {
  quien: string;
  codigo: string;
  accion: AccionAcceso;
  fecha: string;
  /** Solo mientras el mensaje no llegó a la app. */
  envio?: "enviándose";
}

export interface ListaVisible {
  accesos: FilaAcceso[];
  pagina: number;
  paginas: number;
}

const NO_LLEGO = new ErrorApi(
  "no_disponible",
  503,
  "No pudimos traer el registro. Inténtalo otra vez.",
);

function destino() {
  const url = process.env[URL_APP];
  if (!url) return null;
  try {
    return { url, clave: clavesDeFirma("a_app", process.env).actual };
  } catch {
    return null;
  }
}

function instante(valor: string | null) {
  if (!valor) return "";
  if (!esFechaUtc(valor)) throw noValido("Revisa las fechas e inténtalo otra vez.");
  return valor;
}

function paginaDe(valor: string | null) {
  if (!valor) return 1;
  if (!/^\d+$/.test(valor)) throw noValido("Revisa la página e inténtalo otra vez.");
  const n = Number(valor);
  if (n < 1 || n > 10_000) throw noValido("Revisa la página e inténtalo otra vez.");
  return n;
}

function leerLista(valor: unknown): ListaVisible | null {
  if (typeof valor !== "object" || valor === null) return null;
  const cuerpo = valor as { accesos?: unknown; pagina?: unknown; paginas?: unknown };
  if (!Array.isArray(cuerpo.accesos)) return null;
  if (typeof cuerpo.pagina !== "number" || typeof cuerpo.paginas !== "number") return null;
  const accesos: FilaAcceso[] = [];
  for (const item of cuerpo.accesos) {
    if (typeof item !== "object" || item === null) continue;
    const fila = item as { quien?: unknown; codigo?: unknown; accion?: unknown; fecha?: unknown };
    if (typeof fila.quien !== "string" || typeof fila.codigo !== "string") continue;
    if (fila.accion !== "abrir" && fila.accion !== "cambiar") continue;
    if (typeof fila.fecha !== "string" || !esFechaUtc(fila.fecha)) continue;
    if (!esUuid(fila.codigo)) continue;
    accesos.push({
      quien: fila.quien,
      codigo: fila.codigo,
      accion: fila.accion,
      fecha: fila.fecha,
    });
  }
  return { accesos, pagina: cuerpo.pagina, paginas: cuerpo.paginas };
}

async function pedirLista(
  { reloj }: Pick<Contexto, "reloj">,
  profesionalId: string,
  desde: string,
  hasta: string,
  pagina: number,
): Promise<ListaVisible> {
  const validado = validarMensaje("a_app", {
    tipo: "lista_accesos",
    profesional: profesionalId,
    desde,
    hasta,
    pagina,
  });
  const hacia = destino();
  if (!validado.ok || !hacia) throw NO_LLEGO;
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
      signal: AbortSignal.timeout(ESPERA_MS),
    });
    if (!respuesta.ok) {
      await respuesta.body?.cancel().catch(() => undefined);
      throw NO_LLEGO;
    }
    const lista = leerLista(await respuesta.json());
    if (!lista) throw NO_LLEGO;
    return lista;
  } catch (error) {
    if (error instanceof ErrorApi) throw error;
    throw NO_LLEGO;
  }
}

function pendienteDe(
  datos: unknown,
  propias: ReadonlySet<string>,
  desde: string,
  hasta: string,
): FilaAcceso | null {
  if (typeof datos !== "object" || datos === null || Array.isArray(datos)) return null;
  const campos = datos as Record<string, unknown>;
  const codigo = campos.codigo;
  const cruda = campos.accion;
  const fecha = typeof campos.fecha === "string" ? campos.fecha : campos.en;
  if (typeof codigo !== "string" || !esUuid(codigo) || !propias.has(codigo)) return null;
  if (typeof cruda !== "string" || !ACCION[cruda]) return null;
  if (typeof fecha !== "string" || !esFechaUtc(fecha)) return null;
  const ms = Date.parse(fecha);
  if (desde && ms < Date.parse(desde)) return null;
  if (hasta && ms > Date.parse(hasta)) return null;
  return {
    quien: "",
    codigo,
    accion: ACCION[cruda],
    fecha,
    envio: "enviándose",
  };
}

/** Lista para la profesional que mira: las suyas, y lo pendiente encima. */
export async function verAccesos(
  contexto: Contexto,
  consulta: URLSearchParams,
): Promise<ListaVisible> {
  const identidad = contexto.identidad;
  if (!identidad?.segundoFactor) throw sinPermiso();
  const desde = instante(consulta.get("desde"));
  const hasta = instante(consulta.get("hasta"));
  if (desde && hasta && Date.parse(desde) > Date.parse(hasta)) {
    throw noValido("La fecha inicial es posterior a la final.");
  }
  const pagina = paginaDe(consulta.get("pagina"));

  const asignadas = await contexto.db.consultar<{ codigo: string }>(
    "select codigo from asignaciones where profesional_id = $1",
    [identidad.profesionalId],
  );
  const propias = new Set(asignadas.map((fila) => fila.codigo));
  const crudas = await contexto.db.consultar<{ datos: unknown }>(
    `select datos from mensajes_salida
      where tipo = 'acceso' and entregado_en is null
      order by creado_en desc, id desc`,
  );
  const pendientes = crudas.flatMap((fila) => {
    const pendiente = pendienteDe(fila.datos, propias, desde, hasta);
    return pendiente ? [pendiente] : [];
  });

  const remota = await pedirLista(
    contexto,
    identidad.profesionalId,
    desde,
    hasta,
    pagina,
  );
  return {
    accesos: pagina === 1 ? [...pendientes, ...remota.accesos] : remota.accesos,
    pagina: remota.pagina,
    paginas: remota.paginas,
  };
}
