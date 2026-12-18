import { useCallback, useEffect, useState } from "react";

export type Metodo = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/** Error de una petición a `/api`, con el código estable y el mensaje del servidor. */
export class ErrorDePeticion extends Error {
  readonly codigo: string;
  /** Estado HTTP; 0 si no hubo respuesta. */
  readonly estado: number;
  /** Cuerpo JSON de la respuesta, cuando el error trae más que el mensaje. */
  readonly cuerpo: unknown;

  constructor(
    mensaje: string,
    codigo: string,
    estado: number,
    cuerpo?: unknown,
  ) {
    super(mensaje);
    this.name = "ErrorDePeticion";
    this.codigo = codigo;
    this.estado = estado;
    this.cuerpo = cuerpo;
  }
}

/** Pide algo a `/api`. Devuelve el JSON de la respuesta o lanza `ErrorDePeticion`. */
export type Pedir = <T = unknown>(
  ruta: string,
  opciones?: { metodo?: Metodo; cuerpo?: unknown },
) => Promise<T>;

const SIN_CONEXION =
  "No pudimos conectarnos. Revisa tu conexión e inténtalo otra vez.";
const INESPERADO = "No pudimos cargar los datos. Inténtalo otra vez.";

function leerError(cuerpo: unknown): { codigo?: unknown; mensaje?: unknown } {
  if (typeof cuerpo !== "object" || cuerpo === null) return {};
  const error = (cuerpo as { error?: unknown }).error;
  return typeof error === "object" && error !== null ? error : {};
}

/**
 * Crea `pedir` sobre quien atiende la petición: `fetch` en el navegador o el
 * servidor en memoria en las pruebas. La sesión la añade quien envía.
 */
export function crearPedir(
  enviar: (solicitud: Request) => Promise<Response>,
  origen: string = window.location.origin,
): Pedir {
  return async <T>(
    ruta: string,
    { metodo = "GET", cuerpo }: { metodo?: Metodo; cuerpo?: unknown } = {},
  ) => {
    let respuesta: Response;
    try {
      respuesta = await enviar(
        new Request(new URL(ruta, origen), {
          method: metodo,
          headers:
            cuerpo === undefined
              ? undefined
              : { "content-type": "application/json" },
          body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
        }),
      );
    } catch {
      throw new ErrorDePeticion(SIN_CONEXION, "sin_conexion", 0);
    }
    const texto = await respuesta.text().catch(() => "");
    let datos: unknown;
    try {
      datos = texto === "" ? undefined : JSON.parse(texto);
    } catch {
      datos = undefined;
    }
    if (!respuesta.ok) {
      const { codigo, mensaje } = leerError(datos);
      throw new ErrorDePeticion(
        typeof mensaje === "string" && mensaje !== "" ? mensaje : INESPERADO,
        typeof codigo === "string" ? codigo : "inesperado",
        respuesta.status,
        datos,
      );
    }
    return datos as T;
  };
}

export type Datos<T> = (
  | { estado: "cargando" }
  | { estado: "error"; mensaje: string; error: unknown }
  | { estado: "listo"; datos: T }
) & {
  /** Vuelve a pedir. Mientras tanto conserva lo que ya tenía. */
  recargar: () => void;
  /** Hay una petición en curso además de lo que se muestra. */
  recargando: boolean;
};

type Resultado<T> =
  | { estado: "cargando" }
  | { estado: "error"; mensaje: string; error: unknown }
  | { estado: "listo"; datos: T };

const mensajeDe = (error: unknown) =>
  error instanceof ErrorDePeticion ? error.message : INESPERADO;

/**
 * Pide `ruta` con GET al montar y cuando cambia. Con `null` no pide nada.
 * Una respuesta que llega tarde, de una ruta anterior, se descarta.
 */
export function useDatos<T>(pedir: Pedir, ruta: string | null): Datos<T> {
  const [vez, setVez] = useState(0);
  const [resultado, setResultado] = useState<{
    clave: string | null;
    vez: number;
    valor: Resultado<T>;
  }>({ clave: null, vez: 0, valor: { estado: "cargando" } });

  useEffect(() => {
    if (ruta === null) return;
    let vigente = true;
    pedir<T>(ruta).then(
      (datos) => {
        if (vigente)
          setResultado({ clave: ruta, vez, valor: { estado: "listo", datos } });
      },
      (error: unknown) => {
        if (vigente)
          setResultado({
            clave: ruta,
            vez,
            valor: { estado: "error", mensaje: mensajeDe(error), error },
          });
      },
    );
    return () => {
      vigente = false;
    };
  }, [pedir, ruta, vez]);

  const recargar = useCallback(() => setVez((v) => v + 1), []);
  // Lo de otra ruta no se muestra: sería un dato ajeno a lo que se pidió.
  const valor: Resultado<T> =
    resultado.clave === ruta && ruta !== null
      ? resultado.valor
      : { estado: "cargando" };
  const recargando =
    ruta !== null && resultado.clave === ruta && resultado.vez !== vez;
  // Al reintentar tras un error se vuelve a «cargando».
  if (valor.estado === "error" && recargando)
    return { estado: "cargando", recargar, recargando };
  return { ...valor, recargar, recargando };
}
