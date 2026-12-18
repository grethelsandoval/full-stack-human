/** Perfil de la profesional: primer ingreso y edición posterior. */
import { validarMensaje } from "../compartido/contrato.ts";
import { encolarMensaje } from "./comun/cola.ts";
import { ArchivosNoDisponibles } from "./comun/conectores.ts";
import type { Db } from "./comun/db.ts";
import { ErrorApi, noValido, sinPermiso } from "./comun/errores.ts";
import { registrarCambio } from "./comun/historial.ts";
import type { Contexto, Identidad } from "./comun/tipos.ts";

type ConIdentidad = Contexto & { identidad: Identidad };

/** Los que muestra el prototipo. No hay matrícula: todavía no está definida. */
export const IDIOMAS = ["Español", "Inglés", "Portugués", "Francés"] as const;

export const LARGO_BIOGRAFIA = 400;
const LARGO_NOMBRE = 120;
/** Hasta 5 MB, como quedó aprobado. */
export const MAXIMO_FOTO = 5 * 1024 * 1024;

export const FOTO_NO_SIRVE =
  "Ese archivo no sirve: no es una imagen o pesa demasiado. Elige otro. Lo demás que escribiste sigue aquí.";
export const FOTO_NO_DISPONIBLE = "La foto no está disponible por ahora.";
const FALTA_FOTO = "Agrega tu foto para que te reconozcan.";
const SALA_INVALIDA =
  "La sala debe ser una dirección https://meet.google.com/.";

export type EstadoFoto = "sin_foto" | "lista" | "no_disponible";

export interface PerfilPublico {
  estado: "invitada" | "activa";
  nombre: string | null;
  biografia: string | null;
  idiomas: string[];
  zona: string | null;
  salaMeet: string | null;
  fotoUrl: string | null;
  fotoEstado: EstadoFoto;
}

interface FotoNueva {
  /** El nombre no decide el tipo: puede decir `.jpg` y no serlo. */
  nombre: string;
  /** Base64 del archivo. */
  contenido: string;
}

export interface CambiosPerfil {
  nombre: string;
  biografia: string;
  idiomas: string[];
  foto: FotoNueva | null;
  /** `undefined`: no vino en el cuerpo y se conserva. */
  zona: string | null | undefined;
  salaMeet: string | null | undefined;
}

interface Fila {
  estado: "invitada" | "activa" | "baja";
  nombre: string | null;
  biografia: string | null;
  idiomas: string[];
  foto: string | null;
  zona: string | null;
  sala_meet: string | null;
}

const texto = (valor: unknown) =>
  typeof valor === "string" ? valor.trim() : null;

const campos = (cuerpo: unknown) =>
  typeof cuerpo === "object" && cuerpo !== null
    ? (cuerpo as Record<string, unknown>)
    : {};

const tiene = (objeto: object, clave: string) =>
  Object.prototype.hasOwnProperty.call(objeto, clave);

const letras = (valor: string) => (valor.match(/\p{L}/gu) ?? []).length;

function idPropio({ identidad }: ConIdentidad) {
  if (identidad.rol !== "profesional" || !identidad.profesionalId) {
    throw sinPermiso();
  }
  return identidad.profesionalId;
}

function lista(valor: unknown): string[] {
  if (!Array.isArray(valor)) return [];
  return valor.filter((item): item is string => typeof item === "string");
}

function zonaValida(zona: string) {
  if (zona.length > 80 || !/^[\w/+-]+$/.test(zona)) return false;
  try {
    Intl.DateTimeFormat("es", { timeZone: zona });
    return true;
  } catch {
    return false;
  }
}

/** Solo el host `meet.google.com` por https, con un código de sala. */
function normalizarSala(valor: string) {
  let url: URL;
  try {
    url = new URL(valor);
  } catch {
    throw noValido(SALA_INVALIDA);
  }
  if (
    url.protocol !== "https:" ||
    url.hostname !== "meet.google.com" ||
    url.username !== "" ||
    url.password !== "" ||
    url.pathname.length <= 1
  ) {
    throw noValido(SALA_INVALIDA);
  }
  return `https://meet.google.com${url.pathname.replace(/\/+$/, "")}`;
}

function leerZona(valor: unknown): string | null {
  if (valor == null || valor === "") return null;
  const zona = texto(valor);
  if (!zona || !zonaValida(zona)) throw noValido("Elige una zona horaria válida.");
  return zona;
}

function leerSala(valor: unknown): string | null {
  if (valor == null || valor === "") return null;
  const sala = texto(valor);
  if (!sala) throw noValido(SALA_INVALIDA);
  return normalizarSala(sala);
}

function leerFoto(valor: unknown): FotoNueva | null {
  if (valor == null) return null;
  if (typeof valor !== "object") throw noValido(FOTO_NO_SIRVE);
  const { nombre, contenido } = valor as Record<string, unknown>;
  if (typeof contenido !== "string" || contenido.trim() === "") {
    throw noValido(FOTO_NO_SIRVE);
  }
  return {
    nombre: typeof nombre === "string" ? nombre : "",
    contenido,
  };
}

/** Valida el formulario. La foto se comprueba después, por sus bytes. */
export function leerCambios(cuerpo: unknown): CambiosPerfil {
  const datos = campos(cuerpo);
  const nombre = texto(datos.nombre);
  if (!nombre) throw noValido("Escribe tu nombre.");
  if (letras(nombre) < 2) {
    throw noValido("Escribe tu nombre con al menos 2 letras.");
  }
  if ([...nombre].length > LARGO_NOMBRE) {
    throw noValido("Tu nombre es demasiado largo.");
  }

  const biografia = texto(datos.biografia);
  if (!biografia) throw noValido("Cuenta algo sobre ti.");
  if ([...biografia].length > LARGO_BIOGRAFIA) {
    throw noValido("La biografía puede tener hasta 400 caracteres.");
  }

  const recibidos = datos.idiomas;
  if (!Array.isArray(recibidos) || recibidos.length === 0) {
    throw noValido("Elige al menos un idioma.");
  }
  if (
    !recibidos.every(
      (idioma): idioma is string =>
        typeof idioma === "string" &&
        (IDIOMAS as readonly string[]).includes(idioma),
    )
  ) {
    throw noValido("Elige un idioma de la lista.");
  }

  return {
    nombre,
    biografia,
    idiomas: IDIOMAS.filter((idioma) => recibidos.includes(idioma)),
    foto: leerFoto(datos.foto),
    zona: tiene(datos, "zona") ? leerZona(datos.zona) : undefined,
    salaMeet: tiene(datos, "salaMeet") ? leerSala(datos.salaMeet) : undefined,
  };
}

/** JPG o PNG según los primeros bytes. La extensión no cuenta. */
export function tipoDeImagen(bytes: Uint8Array): "image/jpeg" | "image/png" | null {
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return "image/jpeg";
  }
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length >= png.length && png.every((byte, i) => bytes[i] === byte)) {
    return "image/png";
  }
  return null;
}

function decodificarFoto(contenido: string): Uint8Array {
  const limpio = contenido.replace(/\s/g, "");
  const maximoTexto = Math.ceil(MAXIMO_FOTO / 3) * 4 + 4;
  if (
    limpio.length === 0 ||
    limpio.length > maximoTexto ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(limpio)
  ) {
    throw noValido(FOTO_NO_SIRVE);
  }
  const bytes = new Uint8Array(Buffer.from(limpio, "base64"));
  if (bytes.byteLength === 0 || bytes.byteLength > MAXIMO_FOTO) {
    throw noValido(FOTO_NO_SIRVE);
  }
  return bytes;
}

async function filaDe(db: Db, id: string) {
  const [fila] = await db.consultar<Fila>(
    `select estado, nombre, biografia, idiomas, foto, zona, sala_meet
     from profesionales where id = $1`,
    [id],
  );
  if (!fila || fila.estado === "baja") throw sinPermiso();
  return { ...fila, idiomas: lista(fila.idiomas) };
}

async function presentar(
  { archivos }: Contexto,
  fila: Fila,
): Promise<PerfilPublico> {
  let fotoUrl: string | null = null;
  let fotoEstado: EstadoFoto = "sin_foto";
  if (fila.foto) {
    try {
      fotoUrl = await archivos.enlace(fila.foto);
      fotoEstado = "lista";
    } catch {
      // El conector simulado pierde la foto al reiniciar, o no hay almacenamiento.
      fotoEstado = "no_disponible";
    }
  }
  return {
    estado: fila.estado === "activa" ? "activa" : "invitada",
    nombre: fila.nombre,
    biografia: fila.biografia,
    idiomas: lista(fila.idiomas),
    zona: fila.zona,
    salaMeet: fila.sala_meet,
    fotoUrl,
    fotoEstado,
  };
}

export async function verPerfil(contexto: ConIdentidad): Promise<PerfilPublico> {
  return presentar(contexto, await filaDe(contexto.db, idPropio(contexto)));
}

/**
 * Guarda el perfil de quien pide. Si la foto no se puede almacenar, no toca
 * la base y no dice que quedó guardada. Al pasar de invitada a activa, encola
 * el alta para el sitio de pacientes.
 */
export async function guardarPerfil(
  contexto: ConIdentidad,
  cambios: CambiosPerfil,
): Promise<PerfilPublico> {
  const id = idPropio(contexto);
  const { db, archivos, reloj, identidad } = contexto;
  const actual = await filaDe(db, id);

  let rutaFoto = actual.foto;
  if (cambios.foto) {
    const bytes = decodificarFoto(cambios.foto.contenido);
    const tipo = tipoDeImagen(bytes);
    if (!tipo) throw noValido(FOTO_NO_SIRVE);
    const extension = tipo === "image/png" ? "png" : "jpg";
    rutaFoto = `profesionales/${id}/foto.${extension}`;
    try {
      await archivos.guardar({ ruta: rutaFoto, contenido: bytes, tipo });
    } catch (error) {
      if (error instanceof ArchivosNoDisponibles) {
        throw new ErrorApi("no_disponible", 503, FOTO_NO_DISPONIBLE);
      }
      throw error;
    }
  }
  if (actual.estado === "invitada" && !rutaFoto) throw noValido(FALTA_FOTO);

  const zona = cambios.zona === undefined ? actual.zona : cambios.zona;
  const sala =
    cambios.salaMeet === undefined ? actual.sala_meet : cambios.salaMeet;
  const ahora = reloj();

  await db.transaccion(async (tx) => {
    const [bloqueada] = await tx.consultar<{ estado: string }>(
      "select estado from profesionales where id = $1 for update",
      [id],
    );
    if (!bloqueada || bloqueada.estado === "baja") throw sinPermiso();
    const eraInvitada = bloqueada.estado === "invitada";
    const filas = await tx.consultar(
      `update profesionales set
         nombre = $2,
         biografia = $3,
         idiomas = (
           select coalesce(array_agg(valor), '{}')
           from jsonb_array_elements_text($4::jsonb) as valor
         ),
         foto = $5,
         zona = $6,
         sala_meet = $7,
         estado = 'activa',
         activa_en = coalesce(activa_en, $8)
       where id = $1 and estado in ('invitada', 'activa')
       returning id`,
      [
        id,
        cambios.nombre,
        cambios.biografia,
        JSON.stringify(cambios.idiomas),
        rutaFoto,
        zona,
        sala,
        ahora,
      ],
    );
    if (filas.length === 0) throw sinPermiso();

    if (eraInvitada) {
      const mensaje = validarMensaje("a_pacientes", {
        tipo: "profesional_activa",
        profesional: id,
      });
      if (!mensaje.ok) throw new Error("El alta no cumple el contrato.");
      await encolarMensaje(tx, {
        destino: "pacientes",
        tipo: "profesional_activa",
        datos: mensaje.mensaje,
        // Cada vez que vuelve de una baja y completa sus datos es un alta nueva.
        clave: `profesional_activa:${id}:${ahora.toISOString()}`,
        ahora,
      });
    }

    await registrarCambio(tx, {
      quien: identidad.id,
      rol: "profesional",
      accion: eraInvitada ? "perfil.completar" : "perfil.editar",
      objeto: `profesionales/${id}`,
      en: ahora,
    });
  });

  return verPerfil(contexto);
}
