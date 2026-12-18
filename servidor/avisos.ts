/**
 * Avisos del builder y de la profesional: la lista, los leídos, las
 * preferencias de correo y el trabajo que los programa y los envía.
 *
 * Cada aviso tiene una clave única: correr el trabajo dos veces no lo repite.
 * Antes de enviarlo se comprueba que siga teniendo sentido. Llega siempre a la
 * app; por correo, según las preferencias (P10) y solo si hay proveedor.
 */
import {
  armarAviso,
  CATEGORIAS,
  llegaPorCorreo,
  type Aviso as AvisoDominio,
  type IdCategoria,
  type PreferenciasCorreo,
  type TipoAviso,
} from "../src/dominio/avisos.ts";
import { encolarAviso } from "./comun/cola.ts";
import type { Db } from "./comun/db.ts";
import { noValido } from "./comun/errores.ts";
import type { EstadoSesion } from "../src/dominio/certificados.ts";
import type { Aviso } from "./comun/tablas.ts";
import type { Contexto, Identidad } from "./comun/tipos.ts";

const MINUTO = 60_000;
const HORA = 60 * MINUTO;

/** Intentos de correo por aviso. Después queda solo en la app. */
export const MAXIMO_INTENTOS_CORREO = 5;
/** Zona si la persona no tiene una guardada. */
const ZONA_POR_DEFECTO = "America/La_Paz";
/** Espera antes de cada reintento de correo: 5, 10, 15… minutos tras el primero. */
const ESPERA_REINTENTO = 5 * MINUTO;
/** Cuántos avisos procesa cada vuelta del trabajo. */
const POR_VUELTA = 500;

/**
 * Recordatorios antes de la sesión. `vigencia`: cuánto después de su hora se
 * puede enviar todavía; más tarde ya no dice la verdad («mañana», «en una
 * hora») y se descarta.
 */
const ANTES_DE_LA_SESION = [
  {
    tipo: "sesion_proxima",
    antes: "24h",
    adelanto: 24 * HORA,
    vigencia: 30 * MINUTO,
  },
  {
    tipo: "sesion_proxima",
    antes: "1h",
    adelanto: HORA,
    vigencia: 15 * MINUTO,
  },
  {
    tipo: "hora_de_entrar",
    antes: "10min",
    adelanto: 10 * MINUTO,
    vigencia: 10 * MINUTO,
  },
] as const;

/** El pago se libera solo 48 h después de que la profesional inicia (D-55). */
const LIBERACION = 48 * HORA;
/** El aviso «antes de la liberación» llega cuando faltan 24 h. */
const AVISO_LIBERACION = 24 * HORA;

/* ---------- Lista y leídos ---------- */

/** Las fechas del aviso, que en la base son texto ISO. */
const FECHAS = ["iniciaEn", "liberaEn", "reponerHasta"] as const;

function avisoDeFila(fila: Pick<Aviso, "tipo" | "datos">): AvisoDominio {
  const aviso: Record<string, unknown> = { ...fila.datos, tipo: fila.tipo };
  for (const campo of FECHAS) {
    if (typeof aviso[campo] === "string")
      aviso[campo] = new Date(aviso[campo] as string);
  }
  return aviso as unknown as AvisoDominio;
}

export interface AvisoRecibido {
  id: string;
  aviso: AvisoDominio;
  creadoEn: Date;
  leido: boolean;
}

/** Los avisos que ya le llegaron, del más nuevo al más antiguo. */
export async function listar(
  { db }: Contexto,
  quien: Identidad,
): Promise<AvisoRecibido[]> {
  const filas = await db.consultar<Aviso>(
    `select * from avisos
     where persona_id = $1 and enviado_en is not null
     order by enviado_en desc, id
     limit 200`,
    [quien.id],
  );
  return filas.map((fila) => ({
    id: fila.id,
    aviso: avisoDeFila(fila),
    creadoEn: fila.enviado_en!,
    leido: fila.leido_en !== null,
  }));
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `{ ids: [...] }` o `{ todos: true }`. Solo toca los suyos. */
export async function marcarLeidos(
  { db, reloj }: Contexto,
  quien: Identidad,
  cuerpo: unknown,
): Promise<void> {
  const datos = (cuerpo ?? {}) as { ids?: unknown; todos?: unknown };
  if (datos.todos === true) {
    await db.consultar(
      `update avisos set leido_en = $1
       where persona_id = $2 and enviado_en is not null and leido_en is null`,
      [reloj(), quien.id],
    );
    return;
  }
  const ids = datos.ids;
  if (
    !Array.isArray(ids) ||
    ids.length === 0 ||
    ids.length > 200 ||
    !ids.every((id) => typeof id === "string" && UUID.test(id))
  )
    throw noValido("Indica qué avisos marcar como leídos.");
  await db.consultar(
    `update avisos set leido_en = $1
     where persona_id = $2 and id = any($3::uuid[])
       and enviado_en is not null and leido_en is null`,
    [reloj(), quien.id, ids],
  );
}

/* ---------- Preferencias ---------- */

async function leerPreferencias(
  db: Db,
  personaId: string,
): Promise<PreferenciasCorreo> {
  const filas = await db.consultar<{
    categoria: IdCategoria;
    correo: boolean;
  }>("select categoria, correo from preferencias_aviso where persona_id = $1", [
    personaId,
  ]);
  const preferencias: PreferenciasCorreo = {};
  for (const { categoria, correo } of filas) {
    if (!correo) preferencias[categoria] = false;
  }
  return preferencias;
}

export function preferencias({ db }: Contexto, quien: Identidad) {
  return leerPreferencias(db, quien.id);
}

/** Guarda lo que apagó. Las categorías obligatorias no se pueden apagar. */
export async function guardarPreferencias(
  { db }: Contexto,
  quien: Identidad,
  cuerpo: unknown,
): Promise<PreferenciasCorreo> {
  if (typeof cuerpo !== "object" || cuerpo === null || Array.isArray(cuerpo))
    throw noValido("Indica qué avisos quieres por correo.");
  const elegidas = Object.entries(cuerpo);
  for (const [id, valor] of elegidas) {
    const categoria = CATEGORIAS.find((c) => c.id === id);
    if (!categoria || typeof valor !== "boolean")
      throw noValido("Indica qué avisos quieres por correo.");
    if (categoria.obligatoria && !valor)
      throw noValido(`«${categoria.titulo}» siempre llega por correo.`);
  }
  await db.transaccion(async (tx) => {
    for (const [categoria, correo] of elegidas) {
      await tx.consultar(
        `insert into preferencias_aviso (persona_id, categoria, correo)
         values ($1, $2, $3)
         on conflict (persona_id, categoria) do update set correo = excluded.correo`,
        [quien.id, categoria, correo],
      );
    }
  });
  return leerPreferencias(db, quien.id);
}

/* ---------- Programar ---------- */

interface SesionAvisable {
  id: string;
  persona_id: string;
  numero: number;
  total: number;
  inicia_en: Date;
  minutos: number;
  estado: EstadoSesion;
  iniciada_en: Date | null;
}

/** Deja en la cola los avisos que tocan. La clave evita repetirlos. */
export async function programar({ db, reloj }: Contexto): Promise<void> {
  const ahora = reloj();
  const sesiones = await db.consultar<SesionAvisable>(
    `select s.id, s.persona_id, s.numero, v.sesiones as total, s.inicia_en,
            s.minutos, s.estado, s.iniciada_en
     from sesiones s
     join inscripciones i on i.id = s.inscripcion_id
     join versiones_modulo v on v.id = i.version_id
     join personas p on p.id = s.persona_id
     where p.borrada_en is null
       and ((s.estado = 'reservada' and s.inicia_en > $1 and s.inicia_en <= $2)
            or s.estado = 'iniciada')`,
    // Solo las que tienen algún recordatorio en las próximas horas.
    [ahora, new Date(ahora.getTime() + ANTES_DE_LA_SESION[0].adelanto + HORA)],
  );

  for (const sesion of sesiones) {
    const base = {
      sesionId: sesion.id,
      numero: sesion.numero,
      total: sesion.total,
    };
    const encolar = (
      tipo: TipoAviso,
      clave: string,
      programadoPara: Date,
      datos: Record<string, unknown>,
    ) =>
      encolarAviso(db, {
        personaId: sesion.persona_id,
        tipo,
        datos,
        clave,
        programadoPara,
        ahora,
      });

    if (sesion.estado === "reservada") {
      const iniciaEn = sesion.inicia_en.toISOString();
      for (const r of ANTES_DE_LA_SESION) {
        const programadoPara = new Date(
          sesion.inicia_en.getTime() - r.adelanto,
        );
        if (ahora.getTime() > programadoPara.getTime() + r.vigencia) continue;
        // La fecha va en la clave: si se reprograma, son avisos nuevos.
        await encolar(
          r.tipo,
          `${r.tipo}:${sesion.id}:${iniciaEn}:${r.antes}`,
          programadoPara,
          r.tipo === "sesion_proxima"
            ? { ...base, iniciaEn, antes: r.antes }
            : { sesionId: sesion.id, iniciaEn },
        );
      }
      continue;
    }

    // Iniciada: confirmar al terminar y avisar antes de la liberación. La
    // hora de inicio va en la clave: si la sesión se repone y vuelve a
    // iniciarse, son avisos nuevos.
    if (!sesion.iniciada_en) continue;
    const iniciadaEn = sesion.iniciada_en.toISOString();
    const termina = new Date(
      sesion.inicia_en.getTime() + sesion.minutos * MINUTO,
    );
    await encolar(
      "confirmar_sesion",
      `confirmar_sesion:${sesion.id}:${iniciadaEn}`,
      termina,
      { ...base, iniciadaEn },
    );
    const liberaEn = new Date(sesion.iniciada_en.getTime() + LIBERACION);
    if (ahora < liberaEn)
      await encolar(
        "liberacion_proxima",
        `liberacion_proxima:${sesion.id}:${iniciadaEn}`,
        new Date(liberaEn.getTime() - AVISO_LIBERACION),
        {
          sesionId: sesion.id,
          iniciaEn: sesion.inicia_en.toISOString(),
          liberaEn: liberaEn.toISOString(),
          iniciadaEn,
        },
      );
  }
}

/* ---------- Enviar ---------- */

interface Pendiente extends Aviso {
  para: string | null;
  zona: string | null;
}

/** ¿Sigue teniendo sentido? Si la sesión cambió de fecha o se confirmó, no. */
async function sigueVigente(
  db: Db,
  aviso: Aviso,
  ahora: Date,
): Promise<boolean> {
  const datos = aviso.datos as {
    sesionId?: unknown;
    iniciaEn?: unknown;
    iniciadaEn?: unknown;
    liberaEn?: unknown;
  };
  const recordatorio = ANTES_DE_LA_SESION.find(
    (r) =>
      r.tipo === aviso.tipo &&
      (r.tipo === "hora_de_entrar" ||
        (aviso.datos as { antes?: unknown }).antes === r.antes),
  );
  if (
    recordatorio &&
    ahora.getTime() > aviso.programado_para.getTime() + recordatorio.vigencia
  )
    return false;
  // Una fecha límite que ya pasó no se anuncia.
  if (
    aviso.tipo === "liberacion_proxima" &&
    (typeof datos.liberaEn !== "string" ||
      ahora.getTime() >= Date.parse(datos.liberaEn))
  )
    return false;

  if (
    ![
      "sesion_proxima",
      "hora_de_entrar",
      "confirmar_sesion",
      "liberacion_proxima",
    ].includes(aviso.tipo)
  )
    return true;
  if (typeof datos.sesionId !== "string") return false;

  const [sesion] = await db.consultar<{
    estado: EstadoSesion;
    inicia_en: Date;
    iniciada_en: Date | null;
    persona_id: string;
    caso_abierto: boolean;
  }>(
    `select s.estado, s.inicia_en, s.iniciada_en, s.persona_id,
            exists (select 1 from casos c
                    where c.sesion_id = s.id and c.estado <> 'cerrado') as caso_abierto
     from sesiones s where s.id = $1`,
    [datos.sesionId],
  );
  if (!sesion || sesion.persona_id !== aviso.persona_id) return false;
  const mismaIniciada =
    sesion.estado === "iniciada" &&
    sesion.iniciada_en?.toISOString() === datos.iniciadaEn;
  switch (aviso.tipo) {
    case "sesion_proxima":
    case "hora_de_entrar":
      return (
        sesion.estado === "reservada" &&
        sesion.inicia_en.toISOString() === datos.iniciaEn
      );
    case "confirmar_sesion":
      return mismaIniciada;
    default:
      return mismaIniciada && !sesion.caso_abierto;
  }
}

function armarCorreo(aviso: Pendiente) {
  const texto = armarAviso(avisoDeFila(aviso), aviso.zona ?? ZONA_POR_DEFECTO);
  return {
    clave: aviso.clave,
    para: aviso.para!,
    asunto: texto.asunto,
    // Sin resultados, notas ni la sala: el correo lleva a la app.
    texto: `${texto.texto}\n\n${texto.boton}: entra a la app de Full Stack Human.`,
  };
}

async function intentarCorreo(
  { db, reloj, correo }: Contexto,
  aviso: Pendiente,
) {
  try {
    await correo.enviar(armarCorreo(aviso));
  } catch (error) {
    // Queda para una vuelta siguiente, hasta el límite de intentos. El
    // registro no lleva la dirección ni el texto.
    console.warn("No se pudo enviar el correo de un aviso", {
      aviso: aviso.id,
      tipo: aviso.tipo,
      intento: aviso.intentos_correo + 1,
      error: error instanceof Error ? error.name : typeof error,
    });
    return;
  }
  await db.consultar("update avisos set correo_en = $1 where id = $2", [
    reloj(),
    aviso.id,
  ]);
}

const SELECCION = `
  select a.*, p.correo as para, coalesce(pr.zona, p.zona) as zona
  from avisos a
  join personas p on p.id = a.persona_id
  left join profesionales pr on pr.persona_id = p.id`;

/** Entrega en la app lo que ya tocaba y envía o reintenta los correos. */
export async function enviar(contexto: Contexto): Promise<void> {
  const { db, reloj, correo } = contexto;
  const ahora = reloj();
  const conCorreo = !correo.sinProveedor;
  const preferenciasDe = new Map<string, PreferenciasCorreo>();
  const quiereCorreo = async (aviso: Pendiente) => {
    if (!conCorreo || !aviso.para) return false;
    if (!preferenciasDe.has(aviso.persona_id))
      preferenciasDe.set(
        aviso.persona_id,
        await leerPreferencias(db, aviso.persona_id),
      );
    const armado = armarAviso(
      avisoDeFila(aviso),
      aviso.zona ?? ZONA_POR_DEFECTO,
    );
    return (
      armado.asunto !== "" &&
      llegaPorCorreo(aviso.tipo, preferenciasDe.get(aviso.persona_id)!)
    );
  };

  const nuevos = await db.consultar<Pendiente>(
    `${SELECCION}
     where a.enviado_en is null and a.descartado_en is null
       and a.programado_para <= $1
     order by a.programado_para, a.id
     limit ${POR_VUELTA}`,
    [ahora],
  );
  // Un correo que falló se reintenta en la vuelta siguiente, no en esta.
  const intentados = new Set<string>();
  for (const aviso of nuevos) {
    if (!(await sigueVigente(db, aviso, ahora))) {
      await db.consultar(
        `update avisos set descartado_en = $1
         where id = $2 and enviado_en is null and descartado_en is null`,
        [ahora, aviso.id],
      );
      continue;
    }
    const porCorreo = await quiereCorreo(aviso);
    // Lo toma una sola vuelta: si otra ya lo envió, no se repite.
    const tomado = await db.consultar(
      `update avisos set enviado_en = $1, intentos_correo = $3
       where id = $2 and enviado_en is null and descartado_en is null
       returning id`,
      [ahora, aviso.id, porCorreo ? 1 : 0],
    );
    if (tomado.length === 1 && porCorreo) {
      intentados.add(aviso.id);
      await intentarCorreo(contexto, aviso);
    }
  }

  if (!conCorreo) return;
  const reintentos = await db.consultar<Pendiente>(
    `${SELECCION}
     where a.enviado_en is not null and a.correo_en is null
       and a.intentos_correo between 1 and $1
       and a.enviado_en + a.intentos_correo * $2 * interval '1 millisecond' <= $3
     order by a.programado_para, a.id
     limit ${POR_VUELTA}`,
    [MAXIMO_INTENTOS_CORREO - 1, ESPERA_REINTENTO, ahora],
  );
  for (const aviso of reintentos) {
    if (intentados.has(aviso.id)) continue;
    if (!aviso.para || !(await sigueVigente(db, aviso, ahora))) {
      await db.consultar(
        "update avisos set intentos_correo = $1 where id = $2 and correo_en is null",
        [MAXIMO_INTENTOS_CORREO, aviso.id],
      );
      continue;
    }
    const tomado = await db.consultar(
      `update avisos set intentos_correo = intentos_correo + 1
       where id = $1 and correo_en is null and intentos_correo = $2
       returning id`,
      [aviso.id, aviso.intentos_correo],
    );
    if (tomado.length === 1) await intentarCorreo(contexto, aviso);
  }
}
