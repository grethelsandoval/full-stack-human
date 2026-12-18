// Lo que llega de la app: se comprueba la firma y el contrato, se ignora si
// el id ya se aplicó y, si no, se guarda. Una asignación no necesita que el
// alta haya llegado antes. `borrar_builder` vacía la carpeta.

import { validarMensaje, type MensajeAPacientes } from "../../compartido/contrato.ts";
import {
  clavesDeFirma,
  ENCABEZADO_FECHA,
  ENCABEZADO_FIRMA,
  ENCABEZADO_ID,
  verificar,
} from "../../compartido/firma.ts";
import type { Db } from "../../servidor/comun/db.ts";
import { noValido, sinSesion } from "../../servidor/comun/errores.ts";
import type { Contexto } from "./comun/contexto.ts";

export const RUTA_ENTRADA = "/api/entrada";

interface PeticionFirmada {
  texto: string;
  cabeceras: Headers;
  consulta: URLSearchParams;
  cuerpo: unknown;
}

function rutaDe(consulta: URLSearchParams) {
  const qs = consulta.toString();
  return qs ? `${RUTA_ENTRADA}?${qs}` : RUTA_ENTRADA;
}

/** Firma de la app. Sin ella, o con una que no cierra, no se toca nada. */
export async function comprobarFirmaDeLaApp(
  ahora: Date,
  peticion: Omit<PeticionFirmada, "cuerpo">,
) {
  const fecha = peticion.cabeceras.get(ENCABEZADO_FECHA);
  const id = peticion.cabeceras.get(ENCABEZADO_ID);
  const firma = peticion.cabeceras.get(ENCABEZADO_FIRMA);
  if (!fecha || !id || !firma) return false;
  let claves: string[];
  try {
    claves = clavesDeFirma("a_pacientes", process.env).validas;
  } catch {
    return false;
  }
  const resultado = await verificar(
    {
      metodo: "POST",
      ruta: rutaDe(peticion.consulta),
      fecha,
      id,
      cuerpo: peticion.texto,
      firma,
    },
    claves,
    ahora.getTime(),
  );
  return resultado.ok;
}

async function esNuevo(tx: Db, id: string, en: Date) {
  const filas = await tx.consultar(
    `insert into mensajes_recibidos (id, en) values ($1, $2)
     on conflict do nothing returning id`,
    [id, en],
  );
  return filas.length === 1;
}

async function aplicar(tx: Db, mensaje: MensajeAPacientes, ahora: Date) {
  if (mensaje.tipo === "profesional_activa") {
    await tx.consultar(
      `insert into profesionales (id, estado, actualizada_en)
       values ($1, 'activa', $2)
       on conflict (id) do update
       set estado = 'activa', actualizada_en = excluded.actualizada_en`,
      [mensaje.profesional, ahora],
    );
    return;
  }
  if (mensaje.tipo === "profesional_baja") {
    await tx.consultar(
      `insert into profesionales (id, estado, actualizada_en)
       values ($1, 'baja', $2)
       on conflict (id) do update
       set estado = 'baja', cuenta_id = null, actualizada_en = excluded.actualizada_en`,
      [mensaje.profesional, ahora],
    );
    return;
  }
  if (mensaje.tipo === "asignacion") {
    await tx.consultar(
      `insert into asignaciones (codigo, profesional_id, desde)
       values ($1, $2, $3)
       on conflict (codigo, profesional_id) do nothing`,
      [mensaje.codigo, mensaje.profesional, ahora],
    );
    return;
  }
  await tx.consultar("select borrar_carpeta($1)", [mensaje.codigo]);
}

/** Aplica el mensaje una sola vez. Un id repetido responde bien y no repite el efecto. */
export async function recibir(
  { db, reloj }: Contexto,
  peticion: PeticionFirmada,
) {
  const id = peticion.cabeceras.get(ENCABEZADO_ID);
  if (!id) throw sinSesion();
  const validado = validarMensaje("a_pacientes", peticion.cuerpo);
  if (!validado.ok) throw noValido();
  const ahora = reloj();
  await db.transaccion(async (tx) => {
    if (!(await esNuevo(tx, id, ahora))) return;
    await aplicar(tx, validado.mensaje, ahora);
  });
}

/**
 * La profesional entra al sitio. Con el alta abierta la sesión vale; con la
 * baja, no, aunque presente la misma cuenta.
 */
export async function entrar(
  db: Db,
  profesionalId: string,
  cuentaId: string,
): Promise<boolean> {
  const filas = await db.consultar(
    `update profesionales set cuenta_id = $2
     where id = $1 and estado = 'activa'
       and (cuenta_id is null or cuenta_id = $2)
     returning id`,
    [profesionalId, cuentaId],
  );
  return filas.length === 1;
}
