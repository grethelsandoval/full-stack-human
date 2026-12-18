import {
  ErrorApi,
  noEncontrado,
  noValido,
  sinPermiso,
  sinSesion,
} from "./errores.ts";
import type { Contexto, Rol } from "./tipos.ts";

export type Metodo = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/** Lo que el enrutador necesita de un contexto. El sitio de pacientes usa el suyo. */
export interface ContextoMinimo {
  identidad: { rol: Rol } | null;
}

export interface Peticion {
  /** Partes variables de la ruta: en `/api/pagos/:id`, `parametros.id`. */
  parametros: Record<string, string>;
  consulta: URLSearchParams;
  /** Cuerpo JSON sin validar, o `undefined` si no hay. */
  cuerpo: unknown;
  /** Cuerpo tal como llegó, para comprobar firmas. */
  texto: string;
  cabeceras: Headers;
}

type ConIdentidad<C extends ContextoMinimo> = C & {
  identidad: NonNullable<C["identidad"]>;
};

/**
 * Lo que devuelve es la respuesta: un valor sale como JSON con 200; nada, como
 * 204. Para otro estado devuelve una `Response`.
 */
type Manejador<C> = (contexto: C, peticion: Peticion) => unknown;

/** Comprueba la firma o la clave de otro sistema. Recibe el cuerpo sin leer como JSON. */
export type Verificar<C> = (
  contexto: C,
  peticion: Omit<Peticion, "cuerpo">,
) => boolean | Promise<boolean>;

export interface Ruta<C extends ContextoMinimo = Contexto> {
  metodo: Metodo;
  patron: string;
  acceso: "publica" | "sistema" | readonly Rol[];
  verificar?: Verificar<C>;
  manejador: Manejador<C>;
}

/**
 * Declara una ruta con quién puede usarla: `"publica"`, un rol, varios roles o
 * `"sistema"`. Las de sistema las llama otro servicio, sin persona, y exigen
 * la función que comprueba su firma o clave.
 */
export function ruta<C extends ContextoMinimo = Contexto>(
  metodo: Metodo,
  patron: string,
  rol: "publica",
  manejador: Manejador<C>,
): Ruta<C>;
export function ruta<C extends ContextoMinimo = Contexto>(
  metodo: Metodo,
  patron: string,
  rol: Rol | readonly [Rol, ...Rol[]],
  manejador: Manejador<ConIdentidad<C>>,
): Ruta<C>;
export function ruta<C extends ContextoMinimo = Contexto>(
  metodo: Metodo,
  patron: string,
  rol: "sistema",
  manejador: Manejador<C>,
  verificar: Verificar<C>,
): Ruta<C>;
export function ruta<C extends ContextoMinimo = Contexto>(
  metodo: Metodo,
  patron: string,
  rol: "publica" | "sistema" | Rol | readonly Rol[],
  manejador: Manejador<ConIdentidad<C>>,
  verificar?: Verificar<C>,
): Ruta<C> {
  return {
    metodo,
    patron,
    acceso:
      rol === "publica" || rol === "sistema"
        ? rol
        : typeof rol === "string"
          ? [rol]
          : rol,
    verificar,
    // El enrutador comprueba la identidad antes de llamarlo.
    manejador: manejador as Manejador<C>,
  };
}

const partir = (camino: string) => camino.split("/").filter(Boolean);

function decodificar(parte: string): string | null {
  try {
    return decodeURIComponent(parte);
  } catch {
    return null;
  }
}

function comparar(patron: string[], camino: string[]) {
  if (patron.length !== camino.length) return null;
  const parametros: Record<string, string> = {};
  for (const [i, parte] of patron.entries()) {
    if (parte.startsWith(":")) {
      const valor = decodificar(camino[i]);
      if (valor === null) return null;
      parametros[parte.slice(1)] = valor;
    } else if (parte !== camino[i]) return null;
  }
  return parametros;
}

function exigirRol(roles: readonly Rol[], { identidad }: ContextoMinimo) {
  if (!identidad) throw sinSesion();
  if (!roles.includes(identidad.rol)) throw sinPermiso();
}

function leerJson(texto: string): unknown {
  if (texto.trim() === "") return undefined;
  try {
    return JSON.parse(texto);
  } catch {
    throw noValido("No pudimos leer los datos enviados.");
  }
}

const SIN_CACHE = { "cache-control": "no-store" };

const responderError = (codigo: string, estado: number, mensaje: string) =>
  Response.json(
    { error: { codigo, mensaje } },
    { status: estado, headers: SIN_CACHE },
  );

/**
 * Los parámetros que envió quien pide. Vercel reenvía `/api/:ruta*` a una sola
 * función y agrega `ruta` con el camino; con él no coincide ninguna firma.
 */
function consultaDe(url: URL): URLSearchParams {
  const consulta = new URLSearchParams(url.searchParams);
  const camino = partir(url.pathname).slice(1).map(decodificar).join("/");
  if (consulta.getAll("ruta").join("/") === camino) consulta.delete("ruta");
  return consulta;
}

/** Para el registro: dónde falló, sin el mensaje, que puede traer datos personales. */
function describirFallo(error: unknown) {
  if (!(error instanceof Error)) return { tipo: typeof error };
  const codigo = (error as { code?: unknown }).code;
  return {
    tipo: error.name,
    codigo: typeof codigo === "string" ? codigo : undefined,
    lugar: error.stack
      ?.split("\n")
      .filter((linea) => /^\s+at /.test(linea))
      .slice(0, 8)
      .map((linea) => linea.trim()),
  };
}

/**
 * Reúne las rutas en una función `(Request) => Response`. `crearContexto` se
 * llama solo cuando la ruta existe.
 */
export function crearEnrutador<C extends ContextoMinimo>(
  rutas: readonly Ruta<C>[],
  crearContexto: (solicitud: Request) => C | Promise<C>,
): (solicitud: Request) => Promise<Response> {
  const vistas = new Set<string>();
  const preparadas = rutas.map((r) => {
    const forma = `${r.metodo} ${r.patron.replace(/:[^/]+/g, ":")}`;
    if (vistas.has(forma)) {
      throw new Error(`Ruta repetida: ${r.metodo} ${r.patron}`);
    }
    vistas.add(forma);
    return { ruta: r, partes: partir(r.patron) };
  });
  // Una parte fija gana a una variable: `/modulos/nuevo` antes que `/modulos/:id`.
  const peso = (partes: string[]) =>
    partes.map((p) => (p.startsWith(":") ? "1" : "0")).join("");
  preparadas.sort((a, b) => peso(a.partes).localeCompare(peso(b.partes)));

  return async (solicitud) => {
    const url = new URL(solicitud.url);
    // La app usa esta hora en los botones. No la del navegador.
    let ahora: string | null = null;
    const marcar = (respuesta: Response) => conHora(respuesta, ahora);
    const camino = partir(url.pathname);
    let elegida: Ruta<C> | undefined;
    try {
      let parametros: Record<string, string> | null = null;
      for (const { ruta: candidata, partes } of preparadas) {
        if (candidata.metodo !== solicitud.method) continue;
        parametros = comparar(partes, camino);
        if (parametros) {
          elegida = candidata;
          break;
        }
      }
      if (!elegida || !parametros) throw noEncontrado();

      const contexto = await crearContexto(solicitud);
      ahora = horaDelContexto(contexto);
      const { acceso, verificar } = elegida;
      // Sin sesión o sin permiso se responde antes de leer el cuerpo.
      if (typeof acceso !== "string") exigirRol(acceso, contexto);
      const peticion = {
        parametros,
        consulta: consultaDe(url),
        texto: await solicitud.text(),
        cabeceras: solicitud.headers,
      };
      if (
        acceso === "sistema" &&
        (await verificar?.(contexto, peticion)) !== true
      ) {
        throw sinSesion("No se pudo comprobar quién envía la petición.");
      }
      const resultado = await elegida.manejador(contexto, {
        ...peticion,
        cuerpo: leerJson(peticion.texto),
      });
      if (resultado instanceof Response) return marcar(resultado);
      if (resultado === undefined) {
        return marcar(new Response(null, { status: 204, headers: SIN_CACHE }));
      }
      return marcar(Response.json(resultado, { headers: SIN_CACHE }));
    } catch (error) {
      if (error instanceof ErrorApi) {
        return marcar(responderError(error.codigo, error.estado, error.message));
      }
      console.error(
        `Error interno en ${elegida?.metodo ?? solicitud.method} ${elegida?.patron ?? "(sin ruta)"}`,
        describirFallo(error),
      );
      return marcar(
        responderError(
          "interno",
          500,
          "Algo salió mal de nuestro lado. Inténtalo otra vez.",
        ),
      );
    }
  };
}

/** Hora del servidor, si el contexto tiene reloj. El de pacientes también lo tiene. */
function horaDelContexto(contexto: ContextoMinimo): string | null {
  const reloj = (contexto as { reloj?: unknown }).reloj;
  if (typeof reloj !== "function") return null;
  const ahora = (reloj as () => unknown)();
  return ahora instanceof Date ? ahora.toISOString() : null;
}

function conHora(respuesta: Response, ahora: string | null): Response {
  if (!ahora) return respuesta;
  const headers = new Headers(respuesta.headers);
  headers.set("x-ahora", ahora);
  return new Response(respuesta.body, {
    status: respuesta.status,
    statusText: respuesta.statusText,
    headers,
  });
}
