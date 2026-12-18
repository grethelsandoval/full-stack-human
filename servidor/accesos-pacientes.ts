// Registro de quién abrió o cambió una carpeta. Vive en la base de la app,
// sin contenido clínico. La tabla no admite cambios ni borrados.

import type { MensajeAApp, AccionAcceso } from "../compartido/contrato.ts";
import type { Db } from "./comun/db.ts";
import { noValido, sinSesion } from "./comun/errores.ts";

/** Cuántos accesos trae cada página del registro. */
export const POR_PAGINA = 20;

export interface FilaAcceso {
  quien: string;
  codigo: string;
  accion: AccionAcceso;
  fecha: string;
}

export interface ListaAccesos {
  accesos: FilaAcceso[];
  pagina: number;
  paginas: number;
}

type Pedido = Extract<MensajeAApp, { tipo: "lista_accesos" }>;

interface Fila {
  quien: string | null;
  codigo: string;
  accion: string;
  fecha: Date;
}

const FILTRO = `
  from accesos_pacientes a
  where a.accion in ('abrir', 'cambiar')
    and exists (
      select 1 from personas p
      join sesiones s on s.persona_id = p.id
      where p.codigo_paciente = a.codigo_paciente
        and s.profesional_id = $1
    )
    and ($2::timestamptz is null or a.en >= $2)
    and ($3::timestamptz is null or a.en <= $3)
`;

function limites(pedido: Pedido) {
  if (
    pedido.desde !== "" &&
    pedido.hasta !== "" &&
    Date.parse(pedido.desde) > Date.parse(pedido.hasta)
  ) {
    throw noValido("La fecha inicial es posterior a la final.");
  }
  return {
    desde: pedido.desde === "" ? null : new Date(pedido.desde),
    hasta: pedido.hasta === "" ? null : new Date(pedido.hasta),
  };
}

async function consultar(db: Db, pedido: Pedido): Promise<ListaAccesos> {
  const { desde, hasta } = limites(pedido);
  const valores = [pedido.profesional, desde, hasta];
  const [{ total }] = await db.consultar<{ total: number }>(
    `select count(*)::int as total ${FILTRO}`,
    valores,
  );
  const filas = await db.consultar<Fila>(
    `select pr.nombre as quien, a.codigo_paciente as codigo, a.accion, a.en as fecha
     from accesos_pacientes a
     join profesionales pr on pr.id = a.profesional_id
     where a.accion in ('abrir', 'cambiar')
       and exists (
         select 1 from personas p
         join sesiones s on s.persona_id = p.id
         where p.codigo_paciente = a.codigo_paciente
           and s.profesional_id = $1
       )
       and ($2::timestamptz is null or a.en >= $2)
       and ($3::timestamptz is null or a.en <= $3)
     order by a.en desc, a.id desc
     limit $4 offset $5`,
    [...valores, POR_PAGINA, (pedido.pagina - 1) * POR_PAGINA],
  );
  const cantidad = Number(total);
  return {
    accesos: filas.flatMap((fila) =>
      fila.accion === "abrir" || fila.accion === "cambiar"
        ? [
            {
              quien: fila.quien ?? "",
              codigo: fila.codigo,
              accion: fila.accion,
              fecha: new Date(fila.fecha).toISOString(),
            },
          ]
        : [],
    ),
    pagina: pedido.pagina,
    paginas: cantidad === 0 ? 0 : Math.ceil(cantidad / POR_PAGINA),
  };
}

/**
 * Responde un `lista_accesos` firmado. Solo entran las carpetas de los
 * builders de esa profesional. Un id repetido no se vuelve a leer.
 */
export async function listarAccesos(
  db: Db,
  idMensaje: string,
  ahora: Date,
  pedido: Pedido,
): Promise<ListaAccesos> {
  limites(pedido);
  return db.transaccion(async (tx) => {
    const nuevos = await tx.consultar(
      `insert into mensajes_recibidos (id, en) values ($1, $2)
       on conflict do nothing returning id`,
      [idMensaje, ahora],
    );
    if (nuevos.length !== 1) throw sinSesion("Esta petición ya se recibió.");
    return consultar(tx, pedido);
  });
}
