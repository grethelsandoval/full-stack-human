/**
 * El Human Stack Check desde el navegador. Las respuestas van directo al
 * sitio de pacientes con un pase que da la app: nunca pasan por el servidor
 * de la app ni viajan en la dirección. Si el sitio no responde, se conservan
 * en este navegador para enviarlas después.
 */
import { CHECK_VERSION, type CheckScores } from "../dapp/humanStackCheck.ts";
import { http } from "./http.ts";

export const ESPERA_CHECK_MS = 5_000;
const NO_DISPONIBLE = "El check no está disponible por ahora.";

export interface CheckGuardado {
  version: string;
  respuestas: number[];
  resultado: CheckScores;
  completado_en: string;
}

export interface CheckPendiente {
  version: string;
  respuestas: number[];
}

export type ResultadoEnvio =
  | { estado: "guardado"; check: CheckGuardado }
  | { estado: "no_disponible"; mensaje: string }
  /** El sitio no acepta estas respuestas; no tiene sentido reintentar. */
  | { estado: "rechazado"; mensaje: string };

export type ResultadoLectura =
  | { estado: "ok"; check: CheckGuardado | null }
  | { estado: "no_disponible"; mensaje: string };

type Almacen = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export interface OpcionesClienteCheck {
  /** Dirección del sitio de pacientes, sin `/` al final. */
  urlPacientes: string;
  /** La cuenta de la sesión: el borrador es solo suyo. */
  cuenta: string;
  /** Pide a la app un pase nuevo (`POST /api/pase-check`). */
  pedirPase: () => Promise<{ pase: string }>;
  /** Por defecto, el `fetch` del navegador. */
  fetch?: typeof fetch;
  /** Por defecto, `localStorage`. */
  almacen?: Almacen;
  esperaMs?: number;
}

type Llamada =
  | { tipo: "ok"; cuerpo: unknown }
  | { tipo: "vencido" }
  | { tipo: "rechazado"; mensaje: string }
  | { tipo: "caido" };

async function mensajeDe(respuesta: Response): Promise<string> {
  try {
    const { error } = (await respuesta.json()) as {
      error?: { mensaje?: unknown };
    };
    if (typeof error?.mensaje === "string") return error.mensaje;
  } catch {
    // Sin cuerpo legible.
  }
  return NO_DISPONIBLE;
}

export function crearClienteCheck({
  urlPacientes,
  cuenta,
  pedirPase,
  fetch: pedirAlSitio = (...args) => globalThis.fetch(...args),
  almacen = globalThis.localStorage,
  esperaMs = ESPERA_CHECK_MS,
}: OpcionesClienteCheck) {
  const clave = `fsh-hub:check-pendiente:${cuenta}`;
  const direccion = `${urlPacientes}/api/check`;

  function pendiente(): CheckPendiente | null {
    try {
      const texto = almacen.getItem(clave);
      const leido: unknown = texto ? JSON.parse(texto) : null;
      if (
        typeof leido === "object" &&
        leido !== null &&
        (leido as CheckPendiente).version === CHECK_VERSION &&
        Array.isArray((leido as CheckPendiente).respuestas)
      ) {
        return leido as CheckPendiente;
      }
    } catch {
      // Sin almacenamiento o con algo ilegible: no hay borrador.
    }
    return null;
  }

  function guardarPendiente(datos: CheckPendiente) {
    try {
      almacen.setItem(clave, JSON.stringify(datos));
    } catch {
      // Si el navegador no deja guardar, solo se pierde el reintento.
    }
  }

  function borrarPendiente() {
    try {
      almacen.removeItem(clave);
    } catch {
      // Nada que borrar.
    }
  }

  /** Una llamada al sitio, con pase nuevo y un límite de espera. */
  async function llamar(
    metodo: "GET" | "PUT",
    cuerpo?: unknown,
  ): Promise<Llamada> {
    let pase: string;
    try {
      ({ pase } = await pedirPase());
    } catch {
      return { tipo: "caido" };
    }
    const cancelar = new AbortController();
    const reloj = setTimeout(() => cancelar.abort(), esperaMs);
    try {
      const respuesta = await pedirAlSitio(direccion, {
        method: metodo,
        headers: {
          authorization: `Bearer ${pase}`,
          ...(cuerpo === undefined
            ? {}
            : { "content-type": "application/json" }),
        },
        body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
        signal: cancelar.signal,
        // Sin cookies ni dirección de origen: solo el pase.
        credentials: "omit",
        referrerPolicy: "no-referrer",
      });
      if (respuesta.ok) return { tipo: "ok", cuerpo: await respuesta.json() };
      if (respuesta.status === 401) {
        const { error } = (await respuesta.json().catch(() => ({}))) as {
          error?: { codigo?: unknown };
        };
        return error?.codigo === "pase_vencido"
          ? { tipo: "vencido" }
          : { tipo: "caido" };
      }
      if (respuesta.status === 422) {
        return { tipo: "rechazado", mensaje: await mensajeDe(respuesta) };
      }
      return { tipo: "caido" };
    } catch {
      return { tipo: "caido" };
    } finally {
      clearTimeout(reloj);
    }
  }

  /** Reintenta una vez si el pase venció en el camino. */
  async function llamarConPase(metodo: "GET" | "PUT", cuerpo?: unknown) {
    const primera = await llamar(metodo, cuerpo);
    return primera.tipo === "vencido" ? llamar(metodo, cuerpo) : primera;
  }

  async function enviarDatos(datos: CheckPendiente): Promise<ResultadoEnvio> {
    guardarPendiente(datos);
    const resultado = await llamarConPase("PUT", datos);
    if (resultado.tipo === "ok") {
      borrarPendiente();
      return { estado: "guardado", check: resultado.cuerpo as CheckGuardado };
    }
    if (resultado.tipo === "rechazado") {
      borrarPendiente();
      return { estado: "rechazado", mensaje: resultado.mensaje };
    }
    return { estado: "no_disponible", mensaje: NO_DISPONIBLE };
  }

  return {
    /** Envía el check terminado. Si el sitio no responde, queda pendiente. */
    enviar: (respuestas: number[]) =>
      enviarDatos({ version: CHECK_VERSION, respuestas: [...respuestas] }),

    /** Envía el check que quedó pendiente, si lo hay. */
    async enviarPendiente(): Promise<ResultadoEnvio | null> {
      const datos = pendiente();
      return datos ? enviarDatos(datos) : null;
    },

    pendiente,

    /** El check guardado del builder, o `null` si aún no lo hizo. */
    async leer(): Promise<ResultadoLectura> {
      const resultado = await llamarConPase("GET");
      if (resultado.tipo === "ok") {
        return {
          estado: "ok",
          check: (resultado.cuerpo as { check: CheckGuardado | null }).check,
        };
      }
      return { estado: "no_disponible", mensaje: NO_DISPONIBLE };
    },
  };
}

/** El pase de la app, con la sesión del builder. */
export const paseDeLaApp = () =>
  http.pedir<{ pase: string }>("POST", "/api/pase-check");
