/**
 * Administración de profesionales: listar, invitar por correo de Google
 * y dar de baja sin dejar sesiones pagadas sin atender.
 */
import { validarMensaje } from "../compartido/contrato.ts";
import { encolarMensaje } from "./comun/cola.ts";
import type { Db } from "./comun/db.ts";
import { conflicto, noEncontrado, noValido } from "./comun/errores.ts";
import { registrarCambio } from "./comun/historial.ts";
import type { EstadoProfesional } from "./comun/tablas.ts";
import type { Contexto, Identidad } from "./comun/tipos.ts";

type ConIdentidad = Contexto & { identidad: Identidad };

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** El mismo criterio que el prototipo: tiene @ y un punto en el dominio. */
const CORREO = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export const CORREO_INVALIDO =
  "Revisa el correo: le falta una parte, como «.com».";
export const CORREO_REPETIDO =
  "Este correo ya está registrado como profesional.";
export const CORREO_ADMIN = "Este correo ya es de administración.";
export const SESIONES_PENDIENTES = "Todavía tiene sesiones pagadas.";
const RESERVA_EN_CURSO =
  "Alguien está reservando un horario con ella. Espera un momento e inténtalo otra vez.";
const YA_DE_BAJA = "Ya está de baja.";

/** La administración mira las horas en America/La_Paz, como las métricas. */
const CUANDO = new Intl.DateTimeFormat("es", {
  weekday: "long",
  day: "numeric",
  month: "long",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "America/La_Paz",
  hourCycle: "h23",
});

export interface ProfesionalVista {
  id: string;
  correo: string;
  nombre: string | null;
  estado: EstadoProfesional;
}

export interface SesionPendiente {
  id: string;
  builder: string;
  numero: number;
  total: number;
  iniciaEn: string;
  /** Hora ya escrita para mostrarla, en America/La_Paz. */
  cuando: string;
}

interface FilaPendiente {
  id: string;
  builder: string;
  numero: number;
  total: number;
  inicia_en: Date;
}

function esUnico(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === "23505"
  );
}

function leerCorreo(cuerpo: unknown): string {
  const crudo =
    typeof cuerpo === "object" && cuerpo !== null
      ? (cuerpo as { correo?: unknown }).correo
      : undefined;
  const correo = typeof crudo === "string" ? crudo.trim().toLowerCase() : "";
  if (!CORREO.test(correo) || correo.length > 254) throw noValido(CORREO_INVALIDO);
  return correo;
}

async function vistaDe(db: Db, id: string): Promise<ProfesionalVista> {
  const [fila] = await db.consultar<ProfesionalVista>(
    "select id, correo, nombre, estado from profesionales where id = $1",
    [id],
  );
  return fila;
}

export async function listar({ db }: Contexto): Promise<ProfesionalVista[]> {
  return db.consultar<ProfesionalVista>(
    `select id, correo, nombre, estado from profesionales
     order by case estado when 'activa' then 0 when 'invitada' then 1 else 2 end,
              coalesce(nombre, correo), id`,
  );
}

/**
 * Invita por correo de Google. Si ya está de baja, vuelve como invitada.
 * Un correo de administración o de otra profesional no se guarda.
 */
export async function agregar(
  ctx: ConIdentidad,
  cuerpo: unknown,
): Promise<ProfesionalVista> {
  const correo = leerCorreo(cuerpo);
  const { db, identidad, reloj } = ctx;
  const ahora = reloj();

  return db.transaccion(async (tx) => {
    if (await esAdministracion(tx, correo)) throw noValido(CORREO_ADMIN);

    const [existente] = await tx.consultar<{ id: string; estado: string }>(
      "select id, estado from profesionales where correo = $1 for update",
      [correo],
    );
    if (existente?.estado === "baja") {
      await tx.consultar(
        `update profesionales
         set estado = 'invitada', invitada_en = $2, baja_en = null
         where id = $1 and estado = 'baja'`,
        [existente.id, ahora],
      );
      await registrarCambio(tx, {
        quien: identidad.id,
        rol: "administracion",
        accion: "profesional.reactivar",
        objeto: `profesionales/${existente.id}`,
        antes: { estado: "baja" },
        despues: { estado: "invitada" },
        en: ahora,
      });
      return vistaDe(tx, existente.id);
    }
    if (existente) throw noValido(CORREO_REPETIDO);

    let id: string;
    try {
      id = await tx.transaccion(async (punto) => {
        const [creada] = await punto.consultar<{ id: string }>(
          `insert into profesionales (correo, estado, invitada_en)
           values ($1, 'invitada', $2)
           returning id`,
          [correo, ahora],
        );
        return creada.id;
      });
    } catch (error) {
      if (!esUnico(error)) throw error;
      throw noValido(
        (await esAdministracion(tx, correo)) ? CORREO_ADMIN : CORREO_REPETIDO,
      );
    }

    await registrarCambio(tx, {
      quien: identidad.id,
      rol: "administracion",
      accion: "profesional.invitar",
      objeto: `profesionales/${id}`,
      despues: { estado: "invitada" },
      en: ahora,
    });
    return vistaDe(tx, id);
  });
}

async function esAdministracion(db: Db, correo: string) {
  const [fila] = await db.consultar(
    "select 1 from administradores where correo = $1",
    [correo],
  );
  return Boolean(fila);
}

async function sesionesPagadas(
  tx: Db,
  profesionalId: string,
  ahora: Date,
): Promise<SesionPendiente[]> {
  const filas = await tx.consultar<FilaPendiente>(
    `select s.id, s.numero, s.inicia_en,
            coalesce(nullif(btrim(pe.nombre), ''), 'Builder') as builder,
            v.sesiones as total
     from sesiones s
     join personas pe on pe.id = s.persona_id
     join inscripciones i on i.id = s.inscripcion_id
     join versiones_modulo v on v.id = i.version_id
     where s.profesional_id = $1
       and s.estado = 'reservada'
       and s.inicia_en > $2
     order by s.inicia_en, s.id`,
    [profesionalId, ahora],
  );
  return filas.map((fila) => ({
    id: fila.id,
    builder: fila.builder,
    numero: fila.numero,
    total: fila.total,
    iniciaEn: fila.inicia_en.toISOString(),
    cuando: CUANDO.format(fila.inicia_en),
  }));
}

function responderPendientes(sesiones: SesionPendiente[]) {
  return Response.json(
    {
      error: {
        codigo: "sesiones_pendientes",
        mensaje: SESIONES_PENDIENTES,
        sesiones,
      },
    },
    { status: 409, headers: { "cache-control": "no-store" } },
  );
}

/**
 * Da de baja en la misma transacción que comprueba las sesiones pagadas.
 * Bloquea la agenda: una reserva que entre a la vez o se guarda o se hace
 * la baja, nunca las dos. Cierra horarios, quita el acceso (el rol se lee
 * del estado) y deja el aviso para el sitio de pacientes. El historial de
 * sesiones no se toca; el catálogo deja de mostrarla porque exige activa.
 */
export async function darDeBaja(
  ctx: ConIdentidad,
  profesionalId: string,
): Promise<Response | undefined> {
  if (!UUID.test(profesionalId)) throw noEncontrado();
  const { db, identidad, reloj } = ctx;
  const ahora = reloj();

  return db.transaccion(async (tx) => {
    const [profesional] = await tx.consultar<{ estado: string }>(
      "select estado from profesionales where id = $1 for update",
      [profesionalId],
    );
    if (!profesional) throw noEncontrado();
    if (profesional.estado === "baja") throw conflicto(YA_DE_BAJA);

    // La reserva toma sus casillas con FOR UPDATE. Este candado la hace
    // esperar, o nos hace esperar a ella, hasta que una de las dos termine.
    await tx.consultar("lock table casillas in share row exclusive mode");
    await tx.consultar(
      `select id from sesiones
       where profesional_id = $1
         and estado in ('retenida', 'reservada', 'iniciada')
       order by id
       for update`,
      [profesionalId],
    );

    const pagadas = await sesionesPagadas(tx, profesionalId, ahora);
    if (pagadas.length > 0) return responderPendientes(pagadas);

    const [enCurso] = await tx.consultar(
      `select id from sesiones
       where profesional_id = $1
         and estado = 'retenida'
         and retenida_hasta > $2
       limit 1`,
      [profesionalId, ahora],
    );
    if (enCurso) throw conflicto(RESERVA_EN_CURSO);

    await tx.consultar("delete from casillas where profesional_id = $1", [
      profesionalId,
    ]);
    const filas = await tx.consultar(
      `update profesionales
       set estado = 'baja', baja_en = $2
       where id = $1 and estado in ('invitada', 'activa')
       returning id`,
      [profesionalId, ahora],
    );
    if (filas.length === 0) throw conflicto(YA_DE_BAJA);

    const mensaje = validarMensaje("a_pacientes", {
      tipo: "profesional_baja",
      profesional: profesionalId,
    });
    if (!mensaje.ok) throw new Error("La baja no cumple el contrato.");
    await encolarMensaje(tx, {
      destino: "pacientes",
      tipo: "profesional_baja",
      datos: mensaje.mensaje,
      clave: `profesional_baja:${profesionalId}:${ahora.toISOString()}`,
      ahora,
    });
    await registrarCambio(tx, {
      quien: identidad.id,
      rol: "administracion",
      accion: "profesional.baja",
      objeto: `profesionales/${profesionalId}`,
      antes: { estado: profesional.estado },
      despues: { estado: "baja" },
      en: ahora,
    });
    return undefined;
  });
}
