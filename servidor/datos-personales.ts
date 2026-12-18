/**
 * Los datos del builder: editar el perfil, descargar una copia y borrar la
 * cuenta (P7). El historial dice qué se hizo y cuándo, nunca los datos.
 */
import type { MensajeAPacientes } from "../compartido/contrato.ts";
import { leerPerfil, yo, type Yo } from "./acceso.ts";
import { encolarMensaje } from "./comun/cola.ts";
import type { Db } from "./comun/db.ts";
import { conflicto, noEncontrado } from "./comun/errores.ts";
import { registrarCambio } from "./comun/historial.ts";
import type { Contexto, Identidad } from "./comun/tipos.ts";

type ConIdentidad = Contexto & { identidad: Identidad };

/** La cuenta vigente de quien pide, bloqueada si `bloquear`. */
async function personaVigente(db: Db, id: string, bloquear = false) {
  const [persona] = await db.consultar<{
    id: string;
    codigo_paciente: string;
    nombre: string | null;
  }>(
    `select id, codigo_paciente, nombre from personas
     where id = $1 and borrada_en is null ${bloquear ? "for update" : ""}`,
    [id],
  );
  if (!persona) throw noEncontrado("No encontramos tu cuenta.");
  return persona;
}

/** Las cuentas de las profesionales de la persona `$1`. */
const PROFESIONALES_DE = `
  select pr.persona_id from profesionales pr
  join modulos m on m.profesional_id = pr.id
  join versiones_modulo v on v.modulo_id = m.id
  join inscripciones i on i.version_id = v.id
  where i.persona_id = $1`;

// ---------- editar ----------

/** Cambia nombre, profesión y edad. Antes debe haber hecho el primer acceso. */
export async function editarPerfil(
  contexto: ConIdentidad,
  cuerpo: unknown,
): Promise<Yo> {
  const { db, identidad, reloj } = contexto;
  const perfil = leerPerfil(cuerpo);
  await db.transaccion(async (tx) => {
    const [antes] = await tx.consultar<{ nombre: string | null }>(
      `select nombre from personas
       where id = $1 and borrada_en is null and terminos_en is not null
       for update`,
      [identidad.id],
    );
    if (!antes) throw conflicto("Completa primero tus datos de ingreso.");
    await tx.consultar(
      "update personas set nombre = $2, profesion = $3, edad = $4 where id = $1",
      [identidad.id, perfil.nombre, perfil.profesion, perfil.edad],
    );
    // Su nombre en los avisos de su profesional sigue al nombre vigente:
    // así ninguno queda con un nombre viejo que no se pueda borrar.
    if (antes.nombre && antes.nombre !== perfil.nombre) {
      await tx.consultar(
        `update avisos set datos = jsonb_set(datos, '{builder}', to_jsonb($3::text))
         where datos->>'builder' = $2 and persona_id in (${PROFESIONALES_DE})`,
        [identidad.id, antes.nombre, perfil.nombre],
      );
    }
    await registrarCambio(tx, {
      quien: identidad.id,
      rol: identidad.rol,
      accion: "perfil.editar",
      objeto: `personas/${identidad.id}`,
      en: reloj(),
    });
  });
  return yo(contexto);
}

// ---------- copia ----------

export const EXPLICACION_PRUEBAS =
  "Las respuestas del Human Stack Check y de las pruebas no se guardan en la app: " +
  "aquí solo está su estado. Si quieres una copia, pídesela a tu profesional.";

/** Todo lo que la app guarda de la persona. De otras personas, solo el nombre de su profesional. */
export async function copia({ db, identidad, reloj }: ConIdentidad) {
  const id = identidad.id;
  const [cuenta] = await db.consultar(
    `select correo, nombre, profesion, edad, zona,
            terminos_version as "terminosVersion", terminos_en as "terminosEn"
     from personas where id = $1 and borrada_en is null`,
    [id],
  );
  if (!cuenta) throw noEncontrado("No encontramos tu cuenta.");

  const [inscripciones, sesiones, pagos, certificados, casos, avisos] =
    await Promise.all([
      db.consultar(
        `select i.id, v.nombre as modulo, v.numero as version, i.modalidad,
                i.estado, i.faltas, i.creada_en as "creadaEn",
                p.nombre as profesional
         from inscripciones i
         join versiones_modulo v on v.id = i.version_id
         join modulos m on m.id = v.modulo_id
         join profesionales p on p.id = m.profesional_id
         where i.persona_id = $1 order by i.creada_en`,
        [id],
      ),
      db.consultar(
        `select id, inscripcion_id as "inscripcionId", numero,
                inicia_en as "iniciaEn", minutos, estado,
                iniciada_en as "iniciadaEn", confirmada_en as "confirmadaEn",
                falta_en as "faltaEn", reponer_hasta as "reponerHasta"
         from sesiones where persona_id = $1 order by inicia_en`,
        [id],
      ),
      db.consultar(
        `select id, inscripcion_id as "inscripcionId", sesion_id as "sesionId",
                alcance, moneda, monto as centavos, estado,
                creado_en as "creadoEn"
         from pagos where persona_id = $1 order by creado_en`,
        [id],
      ),
      db.consultar(
        `select numero, anio, codigo, nombre, habilidad, capa, profesional,
                emitido_en as "emitidoEn", anulado_en as "anuladoEn"
         from certificados where persona_id = $1 order by emitido_en`,
        [id],
      ),
      db.consultar(
        `select c.id, c.sesion_id as "sesionId", c.motivo, c.comentario,
                c.estado, c.decision, c.motivo_decision as "motivoDecision",
                c.abierto_en as "abiertoEn", c.decidido_en as "decididoEn"
         from casos c join sesiones s on s.id = c.sesion_id
         where s.persona_id = $1 order by c.abierto_en`,
        [id],
      ),
      db.consultar(
        `select tipo, datos, creado_en as "creadoEn",
                programado_para as "programadoPara", leido_en as "leidoEn"
         from avisos where persona_id = $1 and programado_para <= $2
         order by programado_para`,
        [id, reloj()],
      ),
    ]);
  const [preferencias, pruebas] = await Promise.all([
    db.consultar(
      `select categoria, correo from preferencias_aviso
       where persona_id = $1 order by categoria`,
      [id],
    ),
    db.consultar(
      `select prueba, estado, completada_en as "completadaEn"
       from estado_pruebas where persona_id = $1 order by prueba`,
      [id],
    ),
  ]);

  await db.transaccion((tx) =>
    registrarCambio(tx, {
      quien: id,
      rol: identidad.rol,
      accion: "datos.descargar",
      objeto: `personas/${id}`,
      en: reloj(),
    }),
  );

  return {
    generadaEn: reloj(),
    cuenta,
    inscripciones,
    sesiones,
    pagos,
    certificados,
    reportes: casos,
    avisos,
    preferenciasDeAvisos: preferencias,
    pruebas: { estados: pruebas, explicacion: EXPLICACION_PRUEBAS },
  };
}

// ---------- borrar ----------

export type Pendiente =
  | { tipo: "sesion"; id: string; iniciaEn: Date; estado: string }
  | { tipo: "pago"; id: string; estado: string }
  | { tipo: "reporte"; id: string; sesionId: string }
  | { tipo: "cuenta_profesional" };

/** Sesiones por dar, dinero sin cerrar o un reporte abierto. */
async function pendientes(tx: Db, id: string): Promise<Pendiente[]> {
  const [sesiones, pagos, casos, profesional] = [
    await tx.consultar<{ id: string; iniciaEn: Date; estado: string }>(
      `select id, inicia_en as "iniciaEn", estado from sesiones
       where persona_id = $1 and estado in ('retenida', 'reservada', 'iniciada')
       order by inicia_en`,
      [id],
    ),
    await tx.consultar<{ id: string; estado: string }>(
      `select id, estado from pagos
       where persona_id = $1 and estado in ('creado', 'protegido', 'parcial', 'congelado')
       order by creado_en`,
      [id],
    ),
    await tx.consultar<{ id: string; sesionId: string }>(
      `select c.id, c.sesion_id as "sesionId" from casos c
       join sesiones s on s.id = c.sesion_id
       where s.persona_id = $1 and c.estado <> 'cerrado'`,
      [id],
    ),
    await tx.consultar("select 1 from profesionales where persona_id = $1", [
      id,
    ]),
  ];
  return [
    ...sesiones.map((s) => ({ tipo: "sesion" as const, ...s })),
    ...pagos.map((p) => ({ tipo: "pago" as const, ...p })),
    ...casos.map((c) => ({ tipo: "reporte" as const, ...c })),
    ...profesional.map(() => ({ tipo: "cuenta_profesional" as const })),
  ];
}

const NO_SE_PUEDE_BORRAR =
  "Aún no podemos borrar tu cuenta: tienes sesiones reservadas, pagos protegidos o un reporte sin resolver. Cuando terminen, inténtalo otra vez.";

/**
 * Borra la cuenta (P7). Lo que debe quedar (agenda, pagos y certificados
 * anulados) pasa a una cuenta sin datos; lo demás se borra. Volver a entrar
 * con el mismo correo empieza una cuenta nueva.
 */
export async function borrarCuenta(
  contexto: ConIdentidad,
): Promise<Response | undefined> {
  const { db, identidad, reloj } = contexto;
  const ahora = reloj();
  return db.transaccion(async (tx) => {
    // Bloquea la cuenta y sus inscripciones: nadie reserva ni paga mientras tanto.
    const persona = await personaVigente(tx, identidad.id, true);
    await tx.consultar(
      "select id from inscripciones where persona_id = $1 for update",
      [persona.id],
    );
    const lista = await pendientes(tx, persona.id);
    if (lista.length > 0) {
      return Response.json(
        {
          error: {
            codigo: "datos_pendientes",
            mensaje: NO_SE_PUEDE_BORRAR,
            pendientes: lista,
          },
        },
        { status: 409, headers: { "cache-control": "no-store" } },
      );
    }

    const [{ id: anonima }] = await tx.consultar<{ id: string }>(
      `insert into personas (id, borrada_en) values (gen_random_uuid(), $1)
       returning id`,
      [ahora],
    );
    // En una sola sentencia: la sesión y su inscripción cambian juntas.
    await tx.consultar(
      `with movidas as (
         update inscripciones set persona_id = $2 where persona_id = $1
       )
       update sesiones set persona_id = $2 where persona_id = $1`,
      [persona.id, anonima],
    );
    await tx.consultar(
      "update pagos set persona_id = null where persona_id = $1",
      [persona.id],
    );
    await tx.consultar(
      `update certificados
       set persona_id = null, nombre = '', anulado_en = coalesce(anulado_en, $2),
           motivo = coalesce(motivo, 'cuenta_borrada')
       where persona_id = $1`,
      [persona.id, ahora],
    );
    // Lo que escribió en sus reportes también es suyo.
    await tx.consultar(
      `update casos set comentario = null
       where sesion_id in (select id from sesiones where persona_id = $1)`,
      [anonima],
    );
    // Su nombre en los avisos de su profesional. Se reconocen por la
    // inscripción (`datos.inscripcionId`, que deben llevar) y, si un aviso no
    // la trae, por el nombre actual.
    await tx.consultar(
      `update avisos set datos = jsonb_set(datos, '{builder}', '"Cuenta borrada"')
       where datos ? 'builder'
         and (
           datos->>'inscripcionId' in (
             select id::text from inscripciones where persona_id = $1
           )
           or (datos->>'builder' = $2 and persona_id in (${PROFESIONALES_DE}))
         )`,
      [anonima, persona.nombre],
    );
    // La fila de Pollar apunta a esta persona. Sin soltarla, el borrado falla.
    await tx.consultar("delete from cuentas_pollar where persona_id = $1", [
      persona.id,
    ]);
    // Avisos, preferencias, estado de pruebas y «avísame» se van con la cuenta.
    await tx.consultar("delete from personas where id = $1", [persona.id]);

    const mensaje: MensajeAPacientes = {
      tipo: "borrar_builder",
      codigo: persona.codigo_paciente,
    };
    await encolarMensaje(tx, {
      destino: "pacientes",
      tipo: mensaje.tipo,
      datos: mensaje,
      clave: `borrar_builder:${persona.codigo_paciente}`,
      ahora,
    });
    await registrarCambio(tx, {
      quien: null,
      rol: identidad.rol,
      accion: "cuenta.borrar",
      objeto: `personas/${anonima}`,
      en: ahora,
    });
    return undefined;
  });
}
