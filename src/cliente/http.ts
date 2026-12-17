/**
 * Peticiones a `/api` con la sesión de la persona. Los errores llegan en
 * español y dicen si tiene sentido reintentar.
 */
import * as sesion from "./sesion.ts";

export class ErrorHttp extends Error {
  constructor(
    /** Código estable del servidor, o `sin_conexion`. */
    readonly codigo: string,
    /** Estado HTTP; 0 si no hubo respuesta. */
    readonly estado: number,
    mensaje: string,
    /** Vale la pena ofrecer «Reintentar». */
    readonly reintentable: boolean,
  ) {
    super(mensaje);
    this.name = "ErrorHttp";
  }
}

export type MetodoHttp = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface OpcionesHttp {
  /** Por defecto, el `fetch` del navegador. */
  fetch?: typeof fetch;
  /** El token de la sesión, o `null` sin sesión. */
  token: () => Promise<string | null>;
  /** Se llama cuando el servidor dice que la sesión ya no vale. */
  alCerrarSesion: () => Promise<void> | void;
}

const SIN_CONEXION =
  "No pudimos conectarnos. Revisa tu conexión e inténtalo otra vez.";
const GENERICO = "Algo salió mal de nuestro lado. Inténtalo otra vez.";

async function leerError(respuesta: Response): Promise<ErrorHttp> {
  let codigo = "interno";
  let mensaje = GENERICO;
  try {
    const { error } = (await respuesta.json()) as {
      error?: { codigo?: unknown; mensaje?: unknown };
    };
    if (typeof error?.codigo === "string") codigo = error.codigo;
    if (typeof error?.mensaje === "string") mensaje = error.mensaje;
  } catch {
    // Sin cuerpo legible: queda el mensaje genérico.
  }
  const reintentable = respuesta.status >= 500 || respuesta.status === 429;
  return new ErrorHttp(codigo, respuesta.status, mensaje, reintentable);
}

export function crearHttp({
  fetch: pedirAlServidor = (...args) => globalThis.fetch(...args),
  token,
  alCerrarSesion,
}: OpcionesHttp) {
  return {
    /** Devuelve el JSON de la respuesta, o `undefined` si no tiene cuerpo. */
    async pedir<T = unknown>(
      metodo: MetodoHttp,
      ruta: string,
      cuerpo?: unknown,
    ): Promise<T> {
      const cabeceras: Record<string, string> = {};
      const vigente = await token();
      if (vigente) cabeceras.authorization = `Bearer ${vigente}`;
      if (cuerpo !== undefined) cabeceras["content-type"] = "application/json";

      let respuesta: Response;
      try {
        respuesta = await pedirAlServidor(ruta, {
          method: metodo,
          headers: cabeceras,
          body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
        });
      } catch {
        throw new ErrorHttp("sin_conexion", 0, SIN_CONEXION, true);
      }

      if (respuesta.status === 401) {
        const error = await leerError(respuesta);
        await alCerrarSesion();
        throw error;
      }
      if (!respuesta.ok) throw await leerError(respuesta);
      if (respuesta.status === 204) return undefined as T;
      const texto = await respuesta.text();
      return (texto === "" ? undefined : JSON.parse(texto)) as T;
    },
  };
}

/** Las peticiones de la app, con la sesión de Supabase. */
export const http = crearHttp({
  token: sesion.token,
  alCerrarSesion: sesion.salir,
});
