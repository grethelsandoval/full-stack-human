/** Formulario público de empresas. Los mensajes quedan en «Por resolver», sin correo (P9). */
import { createHash } from "node:crypto";
import { ErrorApi, noEncontrado, noValido } from "./comun/errores.ts";
import type { Db } from "./comun/db.ts";
import type { Contexto, Identidad } from "./comun/tipos.ts";

/**
 * Envíos que acepta una misma conexión durante una hora. El issue pide un
 * máximo y no fija el número: cinco deja corregir el mensaje y corta una ráfaga.
 */
export const MAXIMO_POR_HORA = 5;
const HORA_MS = 60 * 60 * 1000;

/** Los mismos topes que el formulario: 120 como el resto de los nombres, 600 en el prototipo. */
export const LARGO = {
  nombre: 120,
  organizacion: 120,
  correo: 254,
  necesidad: 600,
} as const;

export const TAMANOS = [
  "1 a 10",
  "11 a 50",
  "51 a 200",
  "más de 200",
] as const;

type Tamano = (typeof TAMANOS)[number];

const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MENSAJE_CORREO = "Escribe un correo válido, como nombre@empresa.com.";
const MENSAJE_TRAMPA = "Revisa los datos e inténtalo otra vez.";

export interface SolicitudEmpresa {
  nombre: string;
  organizacion: string;
  correo: string;
  tamano: Tamano;
  necesidad: string | null;
}

export interface MensajeEmpresa {
  id: string;
  nombre: string;
  organizacion: string;
  correo: string;
  tamano: string;
  necesidad: string | null;
  creadoEn: string;
}

const texto = (valor: unknown) =>
  typeof valor === "string" ? valor.trim() : null;

const campos = (cuerpo: unknown) =>
  typeof cuerpo === "object" && cuerpo !== null
    ? (cuerpo as Record<string, unknown>)
    : {};

const esTamano = (valor: unknown): valor is Tamano =>
  typeof valor === "string" &&
  (TAMANOS as readonly string[]).includes(valor);

/** Un robot suele llenar el campo oculto. Vacío, ausente o en blanco no cuenta. */
const esTrampa = (valor: unknown) => {
  if (valor == null || valor === "") return false;
  if (typeof valor !== "string") return true;
  return valor.trim() !== "";
};

const iso = (valor: Date | string) => new Date(valor).toISOString();

/** Confirmación con el nombre, sin un plazo: P9 no define cuándo se responde. */
export function confirmacionDe({ nombre, correo }: SolicitudEmpresa) {
  return `Gracias, ${nombre}. Te escribiremos a ${correo}.`;
}

export function leerSolicitud(cuerpo: unknown): {
  solicitud: SolicitudEmpresa;
  trampa: boolean;
} {
  const datos = campos(cuerpo);
  const nombre = texto(datos.nombre);
  if (!nombre) throw noValido("Escribe tu nombre.");
  if (nombre.length > LARGO.nombre) {
    throw noValido("Tu nombre es demasiado largo.");
  }

  const organizacion = texto(datos.organizacion);
  if (!organizacion) {
    throw noValido("Escribe el nombre de tu empresa o comunidad.");
  }
  if (organizacion.length > LARGO.organizacion) {
    throw noValido("El nombre de la empresa o comunidad es demasiado largo.");
  }

  const correo = texto(datos.correo)?.toLowerCase() ?? "";
  if (!correo || correo.length > LARGO.correo || !CORREO.test(correo)) {
    throw noValido(MENSAJE_CORREO);
  }

  if (!esTamano(datos.tamano)) throw noValido("Elige el tamaño del equipo.");

  let necesidad: string | null = null;
  if (datos.necesidad != null && datos.necesidad !== "") {
    const limpia = texto(datos.necesidad);
    if (limpia === null) throw noValido(MENSAJE_TRAMPA);
    if (limpia.length > LARGO.necesidad) {
      throw noValido("El mensaje es demasiado largo.");
    }
    necesidad = limpia || null;
  }

  return {
    solicitud: {
      nombre,
      organizacion,
      correo,
      tamano: datos.tamano,
      necesidad,
    },
    trampa: esTrampa(datos.sitio),
  };
}

/**
 * Huella de la conexión. Entra la dirección o el agente solo para calcularla:
 * en la base se guarda el resultado, nunca esos valores.
 */
export function huellaDe(cabeceras: Headers) {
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
    "demasiados_envios",
    429,
    "Recibimos varios mensajes desde esta conexión. Espera una hora e inténtalo otra vez.",
  );

async function ocuparCupo(tx: Db, huella: string, ahora: Date) {
  await tx.consultar(
    `insert into empresas_cupo (huella, ventana_en, envios)
     values ($1, $2, 0)
     on conflict (huella) do nothing`,
    [huella, ahora],
  );
  const [cupo] = await tx.consultar<{
    envios: number;
    ventana_en: Date | string;
  }>(
    `select envios, ventana_en from empresas_cupo where huella = $1 for update`,
    [huella],
  );
  if (!cupo) throw new Error("No quedó registrado el cupo de la conexión.");
  const inicio = new Date(cupo.ventana_en).getTime();
  const vencida = ahora.getTime() - inicio >= HORA_MS;
  const envios = vencida ? 0 : Number(cupo.envios);
  if (envios >= MAXIMO_POR_HORA) throw demasiado();
  await tx.consultar(
    `update empresas_cupo set envios = $2, ventana_en = $3 where huella = $1`,
    [huella, envios + 1, vencida ? ahora : new Date(inicio)],
  );
}

/** Guarda el mensaje, o solo gasta un envío si el campo trampa vino lleno. */
export async function recibir(
  { db, reloj }: Contexto,
  cuerpo: unknown,
  cabeceras: Headers,
): Promise<{ confirmacion: string }> {
  const { solicitud, trampa } = leerSolicitud(cuerpo);
  const ahora = reloj();
  const guardado = await db.transaccion(async (tx) => {
    await ocuparCupo(tx, huellaDe(cabeceras), ahora);
    if (trampa) return false;
    await tx.consultar(
      `insert into empresas
         (nombre, organizacion, correo, tamano, necesidad, creado_en)
       values ($1, $2, $3, $4, $5, $6)`,
      [
        solicitud.nombre,
        solicitud.organizacion,
        solicitud.correo,
        solicitud.tamano,
        solicitud.necesidad,
        ahora,
      ],
    );
    return true;
  });
  if (!guardado) throw noValido(MENSAJE_TRAMPA);
  return { confirmacion: confirmacionDe(solicitud) };
}

/** Lo que administración ve en «Por resolver»: todavía sin responder. */
export async function pendientes({
  db,
}: Contexto): Promise<MensajeEmpresa[]> {
  const filas = await db.consultar<{
    id: string;
    nombre: string;
    organizacion: string;
    correo: string;
    tamano: string;
    necesidad: string | null;
    creado_en: Date | string;
  }>(
    `select id, nombre, organizacion, correo, tamano, necesidad, creado_en
     from empresas
     where respondido_en is null
     order by creado_en asc, id`,
  );
  return filas.map((fila) => ({
    id: fila.id,
    nombre: fila.nombre,
    organizacion: fila.organizacion,
    correo: fila.correo,
    tamano: fila.tamano,
    necesidad: fila.necesidad,
    creadoEn: iso(fila.creado_en),
  }));
}

/** Marca el mensaje como respondido. Repetirlo no cambia la hora. */
export async function responder(
  { db, reloj, identidad }: Contexto & { identidad: Identidad },
  id: string,
): Promise<{ id: string; respondidoEn: string }> {
  if (!UUID.test(id)) throw noEncontrado();
  const ahora = reloj();
  const [actualizado] = await db.consultar<{ respondido_en: Date | string }>(
    `update empresas
       set respondido_en = $2, respondido_por = $3
     where id = $1 and respondido_en is null
     returning respondido_en`,
    [id, ahora, identidad.id],
  );
  if (actualizado) return { id, respondidoEn: iso(actualizado.respondido_en) };

  const [existe] = await db.consultar<{ respondido_en: Date | string }>(
    "select respondido_en from empresas where id = $1",
    [id],
  );
  if (!existe) throw noEncontrado();
  return { id, respondidoEn: iso(existe.respondido_en) };
}
