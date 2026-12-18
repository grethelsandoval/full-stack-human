/**
 * Iniciar, confirmar, registrar faltas y liberar el pago de cada sesión.
 *
 * Lo llaman la app del builder, el panel de la profesional, administración
 * (al resolver un reporte) y las tareas programadas. La hora sale siempre de
 * `contexto.reloj`.
 */
import { puedeEmitir } from "../src/dominio/certificados.ts";
import { alFaltar, type Modalidad } from "../src/dominio/faltas.ts";
import {
  cambiarEstado,
  type EstadoPago,
  type Evento,
  liberacion,
} from "../src/dominio/pagos.ts";
import { encolarAviso } from "./comun/cola.ts";
import type { Db } from "./comun/db.ts";
import { conflicto, noEncontrado, noValido } from "./comun/errores.ts";
import { registrarCambio } from "./comun/historial.ts";
import type {
  Inscripcion,
  Liberacion,
  Pago,
  Sesion,
  VersionModulo,
} from "./comun/tablas.ts";
import type { Contexto, Identidad, Trabajo } from "./comun/tipos.ts";

const MINUTO_MS = 60_000;
const HORA_MS = 60 * MINUTO_MS;

/** Valores aprobados en el plan (sección 7). */
export const PLAZOS = {
  /** La profesional inicia desde 5 minutos antes hasta 5 después de la hora. */
  margenInicioMin: 5,
  /** La falta se registra desde 15 minutos después de la hora. */
  faltaDesdeMin: 15,
  /** Sin respuesta del builder, el pago se libera a las 48 h del inicio. */
  respuestaHoras: 48,
  /** El aviso de liberación llega 24 h antes de liberar. */
  avisoLiberacionHoras: 24,
} as const;

const ESTADOS_RETENIDOS: readonly EstadoPago[] = ["protegido", "parcial"];

type EventoSesion = Exclude<Evento, { tipo: "abandono" }>["tipo"];

/** Lo que ve quien pide: sin datos de la otra persona. */
export interface EstadoDeSesion {
  id: string;
  numero: number;
  estado: Sesion["estado"];
  iniciaEn: Date;
  iniciadaEn: Date | null;
  confirmadaEn: Date | null;
  faltaEn: Date | null;
  reponerHasta: Date | null;
  /** Cómo va la liberación de su parte del pago, si ya se pidió. */
  liberacion: Liberacion["estado"] | null;
}

// ---------- Lecturas ----------

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function sesionBloqueada(tx: Db, id: string): Promise<Sesion | null> {
  if (!UUID.test(id)) return null;
  const [sesion] = await tx.consultar<Sesion>(
    "select * from sesiones where id = $1 for update",
    [id],
  );
  return sesion ?? null;
}

/** La sesión, si es de quien pide. Si no, responde como si no existiera. */
async function sesionPropia(tx: Db, id: string, identidad: Identidad) {
  const sesion = await sesionBloqueada(tx, id);
  const propia =
    sesion &&
    (identidad.rol === "profesional"
      ? identidad.profesionalId === sesion.profesional_id
      : identidad.rol === "builder" && identidad.id === sesion.persona_id);
  if (!sesion || !propia) throw noEncontrado("No encontramos esa sesión.");
  return sesion;
}

/** El pago vigente que cubre la sesión: el suyo o el del módulo completo. */
async function pagoDe(
  tx: Db,
  sesion: Pick<Sesion, "id" | "inscripcion_id">,
): Promise<Pago | null> {
  const [pago] = await tx.consultar<Pago>(
    `select * from pagos
     where estado <> 'devuelto'
       and ((alcance = 'sesion' and sesion_id = $1)
         or (alcance = 'completo' and inscripcion_id = $2))
     order by creado_en desc
     limit 1
     for update`,
    [sesion.id, sesion.inscripcion_id],
  );
  return pago ?? null;
}

async function inscripcionDe(tx: Db, inscripcionId: string) {
  const [fila] = await tx.consultar<
    Inscripcion & Pick<VersionModulo, "sesiones" | "nombre" | "modulo_id">
  >(
    `select i.*, v.sesiones, v.nombre, v.modulo_id
     from inscripciones i join versiones_modulo v on v.id = i.version_id
     where i.id = $1
     for update of i`,
    [inscripcionId],
  );
  return fila;
}

async function sesionesEnDisputa(tx: Db, inscripcionId: string) {
  const filas = await tx.consultar<{ numero: number }>(
    `select s.numero from casos c join sesiones s on s.id = c.sesion_id
     where s.inscripcion_id = $1 and c.estado <> 'cerrado'`,
    [inscripcionId],
  );
  return filas.map((f) => f.numero);
}

async function tieneCasoAbierto(tx: Db, sesionId: string) {
  const filas = await tx.consultar(
    "select 1 from casos where sesion_id = $1 and estado <> 'cerrado'",
    [sesionId],
  );
  return filas.length > 0;
}

/**
 * Números de sesión que cubre cada liberación: el motivo se guarda como
 * `evento:1,2`. Una liberación puede cubrir sesiones que nunca se agendaron.
 */
const motivoDe = (evento: Evento["tipo"], numeros: readonly number[]) =>
  `${evento}:${numeros.join(",")}`;

function numerosDe(motivo: string): number[] {
  const lista = motivo.split(":")[1] ?? "";
  return lista
    .split(",")
    .map(Number)
    .filter((n) => Number.isSafeInteger(n) && n > 0);
}

// ---------- Liberar ----------

/**
 * Guarda como pendiente la parte que libera el evento, dentro de la
 * transacción. Devuelve los ids de las liberaciones nuevas, que después se
 * piden a la pasarela con `procesarLiberaciones`. No libera nada de una
 * sesión con un reporte abierto.
 */
async function prepararLiberacion(
  tx: Db,
  sesion: Sesion,
  evento: Evento,
  ahora: Date,
): Promise<string[]> {
  const pago = await pagoDe(tx, sesion);
  if (!pago || !ESTADOS_RETENIDOS.includes(pago.estado)) return [];
  const inscripcion = await inscripcionDe(tx, sesion.inscripcion_id);
  const total = inscripcion.sesiones ?? 0;
  const numeros =
    pago.alcance === "sesion"
      ? [sesion.numero]
      : Array.from({ length: total }, (_, i) => i + 1);
  if (numeros.length === 0) return [];

  const previas = await tx.consultar<Pick<Liberacion, "motivo">>(
    "select motivo from liberaciones where pago_id = $1",
    [pago.id],
  );
  const yaLiberadas = previas.flatMap((l) => numerosDe(l.motivo));
  // Solo cuentan las disputas que retienen algo de este pago.
  const enDisputa = (await sesionesEnDisputa(tx, sesion.inscripcion_id)).filter(
    (n) => numeros.includes(n) && !yaLiberadas.includes(n),
  );
  if (evento.tipo !== "abandono" && enDisputa.includes(sesion.numero))
    return [];

  const resultado = liberacion({
    evento,
    pago: {
      estado: pago.estado,
      total: { centavos: pago.monto, moneda: pago.moneda },
      sesiones: numeros,
    },
    // Lo que está en disputa sigue retenido hasta que se resuelva.
    yaLiberadas: [...new Set([...yaLiberadas, ...enDisputa])],
  });
  if (resultado.partes.length === 0) return [];

  // Cada parte va a la fila de su sesión. Las que no tienen una libre para
  // este pago (nunca se agendaron) van juntas a otra fila de la inscripción
  // sin liberación de este pago, empezando por la del evento.
  const filas = await tx.consultar<
    Pick<Sesion, "id" | "numero" | "estado"> & { liberada: boolean }
  >(
    `select s.id, s.numero, s.estado,
            exists (select 1 from liberaciones l
                    where l.pago_id = $2 and l.sesion_id = s.id) as liberada
     from sesiones s
     where s.inscripcion_id = $1
     order by s.numero, s.inicia_en`,
    [sesion.inscripcion_id, pago.id],
  );
  const libre = (id: string) => !filas.find((f) => f.id === id)?.liberada;
  const propia = (numero: number) =>
    numero === sesion.numero && libre(sesion.id)
      ? sesion.id
      : filas.find(
          (f) =>
            f.numero === numero &&
            !f.liberada &&
            f.estado !== "perdida" &&
            f.estado !== "cancelada",
        )?.id;
  // Nunca la fila de una sesión que todavía puede liberarse por su cuenta
  // (en disputa): perdería su lugar para cuando se resuelva.
  const sinFuturo = new Set([
    ...yaLiberadas,
    ...resultado.partes.map((p) => p.sesion),
  ]);
  const comun = libre(sesion.id)
    ? sesion.id
    : filas.find(
        (f) =>
          !f.liberada &&
          sinFuturo.has(f.numero) &&
          !enDisputa.includes(f.numero),
      )?.id;
  const grupos = new Map<string, { centavos: number; numeros: number[] }>();
  for (const parte of resultado.partes) {
    const destino = propia(parte.sesion) ?? comun;
    // Sin una fila libre no se puede guardar: se deshace todo.
    if (!destino)
      throw conflicto("El pago de esta sesión ya se estaba liberando.");
    const grupo = grupos.get(destino) ?? { centavos: 0, numeros: [] };
    grupo.centavos += parte.monto.centavos;
    grupo.numeros.push(parte.sesion);
    grupos.set(destino, grupo);
  }

  const ids: string[] = [];
  for (const [sesionId, grupo] of grupos) {
    const [fila] = await tx.consultar<{ id: string }>(
      `insert into liberaciones
         (pago_id, sesion_id, monto, moneda, pago_profesional_bs, motivo, creada_en)
       values ($1, $2, $3, $4, $5, $6, $7)
       on conflict (pago_id, sesion_id) do nothing
       returning id`,
      [
        pago.id,
        sesionId,
        grupo.centavos,
        pago.moneda,
        pago.pago_profesional_bs * grupo.numeros.length,
        motivoDe(evento.tipo, grupo.numeros),
        ahora,
      ],
    );
    // Ya había una para esa sesión: se deshace todo, nunca a medias.
    if (!fila)
      throw conflicto("El pago de esta sesión ya se estaba liberando.");
    ids.push(fila.id);
  }

  const estado =
    resultado.estado === "liberado" && enDisputa.length > 0
      ? "parcial"
      : resultado.estado;
  await tx.consultar("update pagos set estado = $2 where id = $1", [
    pago.id,
    cambiarEstado(pago.estado, estado),
  ]);
  return ids;
}

/**
 * Pide a la pasarela cada liberación pendiente o fallida, con su propia
 * clave: repetirla nunca mueve el dinero dos veces.
 */
export async function procesarLiberaciones(
  { db, pasarela, reloj }: Pick<Contexto, "db" | "pasarela" | "reloj">,
  ids: readonly string[],
) {
  for (const id of ids) {
    const [fila] = await db.consultar<
      Liberacion & {
        referencia: string | null;
        clave_pago: string;
        profesional_id: string;
        pagador: string | null;
      }
    >(
      `select l.*, p.referencia, p.clave as clave_pago, s.profesional_id,
              c.billetera as pagador
       from liberaciones l
       join pagos p on p.id = l.pago_id
       join sesiones s on s.id = l.sesion_id
       left join cuentas_pollar c on c.persona_id = p.persona_id
       where l.id = $1 and l.estado <> 'liberada'`,
      [id],
    );
    if (!fila) continue;
    let estado: Liberacion["estado"];
    if (fila.monto === 0) {
      estado = "liberada";
    } else {
      // Una devolución también queda en esta tabla, para que esa parte no se
      // libere después. Reintentarla tiene que devolver el dinero, no pagarlo.
      const esDevolucion = fila.motivo.startsWith("devolver:");
      try {
        const cobroId = fila.referencia ?? fila.clave_pago;
        const operacion = esDevolucion
          ? await pasarela.devolver({
              clave: `devolucion-${fila.id}`,
              monto: fila.monto,
              moneda: fila.moneda,
              cobroId,
              ...(fila.moneda === "USDC" && fila.pagador
                ? { pagador: fila.pagador }
                : {}),
            })
          : await pasarela.liberar({
              clave: `liberacion-${fila.id}`,
              monto: fila.monto,
              moneda: fila.moneda,
              cobroId,
              profesionalId: fila.profesional_id,
            });
        estado =
          operacion.estado === "hecha"
            ? "liberada"
            : operacion.estado === "pendiente"
              ? "pendiente"
              : "fallida";
      } catch (error) {
        console.error(
          esDevolucion
            ? "La pasarela no devolvió el pago"
            : "La pasarela no liberó el pago",
          {
            liberacionId: fila.id,
            tipo: error instanceof Error ? error.name : typeof error,
          },
        );
        estado = "fallida";
      }
    }
    await db.consultar(
      `update liberaciones
       set estado = $2, intentos = intentos + 1,
           liberada_en = case when $2 = 'liberada' then $3::timestamptz else null end
       where id = $1 and estado <> 'liberada'`,
      [id, estado, reloj()],
    );
  }
}

async function liberacionesDeSesion(db: Db, sesionId: string) {
  return db.consultar<Pick<Liberacion, "id" | "estado">>(
    "select id, estado from liberaciones where sesion_id = $1",
    [sesionId],
  );
}

/**
 * Libera la parte de una sesión: la usa administración al resolver un
 * reporte. No hace nada si la sesión tiene un reporte abierto o su parte ya
 * se liberó.
 */
export async function liberarSesion(
  contexto: Contexto,
  sesionId: string,
  evento: EventoSesion = "confirmada",
) {
  const ahora = contexto.reloj();
  const ids = await contexto.db.transaccion(async (tx) => {
    const sesion = await sesionBloqueada(tx, sesionId);
    if (!sesion) throw noEncontrado("No encontramos esa sesión.");
    if (await tieneCasoAbierto(tx, sesion.id)) return [];
    return prepararLiberacion(
      tx,
      sesion,
      { tipo: evento, sesion: sesion.numero },
      ahora,
    );
  });
  await procesarLiberaciones(contexto, ids);
  return ids;
}

/**
 * Libera todo lo que sigue retenido del pago de una sesión, salvo lo que está
 * en disputa. Lo usa el abandono del módulo completo.
 */
export async function liberarRestante(contexto: Contexto, sesionId: string) {
  const ahora = contexto.reloj();
  const ids = await contexto.db.transaccion(async (tx) => {
    const sesion = await sesionBloqueada(tx, sesionId);
    if (!sesion) throw noEncontrado("No encontramos esa sesión.");
    return prepararLiberacion(tx, sesion, { tipo: "abandono" }, ahora);
  });
  await procesarLiberaciones(contexto, ids);
  return ids;
}

// ---------- Avisos y avance ----------

/** Si ya cuenta la última sesión, el módulo termina y avisa del certificado. */
async function revisarTermino(tx: Db, inscripcionId: string, ahora: Date) {
  const inscripcion = await inscripcionDe(tx, inscripcionId);
  if (inscripcion.estado !== "en_curso") return;
  const sesiones = await tx.consultar<Pick<Sesion, "numero" | "estado">>(
    "select numero, estado from sesiones where inscripcion_id = $1",
    [inscripcionId],
  );
  if (!puedeEmitir(sesiones, inscripcion.sesiones ?? 0)) return;
  await tx.consultar(
    "update inscripciones set estado = 'terminado' where id = $1",
    [inscripcionId],
  );
  await encolarAviso(tx, {
    personaId: inscripcion.persona_id,
    tipo: "certificado_listo",
    datos: { moduloId: inscripcion.modulo_id, modulo: inscripcion.nombre },
    clave: `certificado_listo:${inscripcionId}`,
    programadoPara: ahora,
    ahora,
  });
}

const objeto = (sesionId: string) => `sesiones/${sesionId}`;

async function respuesta(db: Db, sesionId: string): Promise<EstadoDeSesion> {
  const [s] = await db.consultar<Sesion>(
    "select * from sesiones where id = $1",
    [sesionId],
  );
  const liberaciones = await liberacionesDeSesion(db, sesionId);
  return {
    id: s.id,
    numero: s.numero,
    estado: s.estado,
    iniciaEn: s.inicia_en,
    iniciadaEn: s.iniciada_en,
    confirmadaEn: s.confirmada_en,
    faltaEn: s.falta_en,
    reponerHasta: s.reponer_hasta,
    liberacion: liberaciones[0]?.estado ?? null,
  };
}

const despues = (fecha: Date, ms: number) => new Date(fecha.getTime() + ms);

/** Pasaron 48 h desde que la profesional la inició. */
const vencioRespuesta = (sesion: Sesion, ahora: Date) =>
  sesion.iniciada_en !== null &&
  ahora >= despues(sesion.iniciada_en, PLAZOS.respuestaHoras * HORA_MS);

// ---------- Casos de uso ----------

/** La profesional marca el inicio, de 5 minutos antes a 5 minutos después. */
export async function iniciar(
  contexto: Contexto & { identidad: Identidad },
  sesionId: string,
) {
  const { db, identidad } = contexto;
  const ahora = contexto.reloj();
  await db.transaccion(async (tx) => {
    const sesion = await sesionPropia(tx, sesionId, identidad);
    if (sesion.estado !== "reservada")
      throw conflicto("Esta sesión no se puede iniciar en su estado actual.");
    const pago = await pagoDe(tx, sesion);
    if (!pago || !ESTADOS_RETENIDOS.includes(pago.estado))
      throw conflicto("Esta sesión no tiene un pago protegido.");
    const margen = PLAZOS.margenInicioMin * MINUTO_MS;
    const desfase = ahora.getTime() - sesion.inicia_en.getTime();
    if (Math.abs(desfase) > margen)
      throw noValido(
        "Puedes iniciar la sesión desde 5 minutos antes hasta 5 minutos después de la hora.",
      );
    await tx.consultar(
      "update sesiones set estado = 'iniciada', iniciada_en = $2 where id = $1",
      [sesion.id, ahora],
    );
    const inscripcion = await inscripcionDe(tx, sesion.inscripcion_id);
    const liberaEn = despues(ahora, PLAZOS.respuestaHoras * HORA_MS);
    await encolarAviso(tx, {
      personaId: sesion.persona_id,
      tipo: "confirmar_sesion",
      datos: {
        sesionId: sesion.id,
        numero: sesion.numero,
        total: inscripcion.sesiones,
      },
      clave: `confirmar_sesion:${sesion.id}`,
      programadoPara: ahora,
      ahora,
    });
    await encolarAviso(tx, {
      personaId: sesion.persona_id,
      tipo: "liberacion_proxima",
      datos: {
        sesionId: sesion.id,
        iniciaEn: sesion.inicia_en.toISOString(),
        liberaEn: liberaEn.toISOString(),
      },
      clave: `liberacion_proxima:${sesion.id}`,
      programadoPara: despues(liberaEn, -PLAZOS.avisoLiberacionHoras * HORA_MS),
      ahora,
    });
    await registrarCambio(tx, {
      quien: identidad.id,
      rol: identidad.rol,
      accion: "sesion.iniciar",
      objeto: objeto(sesion.id),
      antes: { estado: sesion.estado },
      despues: { estado: "iniciada" },
      en: ahora,
    });
  });
  return respuesta(db, sesionId);
}

/**
 * El builder confirma que recibió la sesión y se libera su parte. Si ya
 * había confirmado y la liberación falló, solo se repite la liberación.
 */
export async function confirmar(
  contexto: Contexto & { identidad: Identidad },
  sesionId: string,
) {
  const { db, identidad } = contexto;
  const ahora = contexto.reloj();
  const ids = await db.transaccion(async (tx) => {
    const sesion = await sesionPropia(tx, sesionId, identidad);
    if (sesion.estado === "confirmada") {
      const previas = await liberacionesDeSesion(tx, sesion.id);
      return previas.filter((l) => l.estado !== "liberada").map((l) => l.id);
    }
    if (sesion.estado !== "iniciada")
      throw conflicto(
        sesion.estado === "reservada" || sesion.estado === "retenida"
          ? "Podrás confirmar cuando tu profesional inicie la sesión."
          : "Esta sesión ya no se puede confirmar.",
      );
    if (vencioRespuesta(sesion, ahora))
      throw conflicto(
        "Pasaron 48 horas desde el inicio: la sesión ya se dio por realizada.",
      );
    if (await tieneCasoAbierto(tx, sesion.id))
      throw conflicto(
        "Esta sesión tiene un reporte abierto: no se puede confirmar hasta que el equipo lo resuelva.",
      );
    const pago = await pagoDe(tx, sesion);
    if (!pago || !ESTADOS_RETENIDOS.includes(pago.estado))
      throw conflicto("Esta sesión no tiene un pago protegido.");
    await tx.consultar(
      "update sesiones set estado = 'confirmada', confirmada_en = $2 where id = $1",
      [sesion.id, ahora],
    );
    const nuevas = await prepararLiberacion(
      tx,
      sesion,
      { tipo: "confirmada", sesion: sesion.numero },
      ahora,
    );
    await registrarCambio(tx, {
      quien: identidad.id,
      rol: identidad.rol,
      accion: "sesion.confirmar",
      objeto: objeto(sesion.id),
      antes: { estado: sesion.estado },
      despues: { estado: "confirmada" },
      en: ahora,
    });
    await revisarTermino(tx, sesion.inscripcion_id, ahora);
    return nuevas;
  });
  await procesarLiberaciones(contexto, ids);
  return respuesta(db, sesionId);
}

/**
 * La profesional registra que el builder no se presentó. No se puede
 * corregir. La primera falta deja reponer; la segunda pierde la sesión o,
 * con el módulo completo, lo deja abandonado.
 */
export async function registrarFalta(
  contexto: Contexto & { identidad: Identidad },
  sesionId: string,
) {
  const { db, identidad } = contexto;
  const ahora = contexto.reloj();
  const ids = await db.transaccion(async (tx) => {
    const sesion = await sesionPropia(tx, sesionId, identidad);
    if (sesion.estado !== "iniciada")
      throw conflicto(
        sesion.estado === "falta"
          ? "La falta ya está registrada y no se puede corregir."
          : "Solo se registra la falta de una sesión iniciada.",
      );
    if (ahora < despues(sesion.inicia_en, PLAZOS.faltaDesdeMin * MINUTO_MS))
      throw noValido(
        "Puedes registrar la falta desde 15 minutos después de la hora.",
      );
    if (vencioRespuesta(sesion, ahora))
      throw conflicto(
        "Pasaron 48 horas desde el inicio: ya no se puede registrar la falta.",
      );
    if (await tieneCasoAbierto(tx, sesion.id))
      throw conflicto("Esta sesión tiene un reporte abierto.");
    // Siempre el mismo orden de bloqueo: sesiones, pago e inscripción. Un
    // abandono cambia las demás sesiones del módulo, así que se bloquean antes.
    await tx.consultar(
      "select id from sesiones where inscripcion_id = $1 order by id for update",
      [sesion.inscripcion_id],
    );
    const pago = await pagoDe(tx, sesion);
    const inscripcion = await inscripcionDe(tx, sesion.inscripcion_id);
    // Las reglas de faltas no conocen un módulo abandonado.
    if (inscripcion.estado !== "en_curso")
      throw conflicto("Este módulo ya no está en curso.");
    const modalidad: Modalidad =
      inscripcion.modalidad ?? pago?.alcance ?? "sesion";
    const faltaSesion = sesion.faltas + 1;
    const faltaModulo = inscripcion.faltas + 1;
    const resultado = alFaltar({
      modalidad,
      faltas: modalidad === "completo" ? faltaModulo : faltaSesion,
      faltaEn: ahora,
    });
    await tx.consultar("update inscripciones set faltas = $2 where id = $1", [
      inscripcion.id,
      faltaModulo,
    ]);
    let nuevas: string[] = [];
    if (resultado.resultado === "reponer") {
      await tx.consultar(
        `update sesiones set estado = 'falta', faltas = $2, falta_en = $3, reponer_hasta = $4
         where id = $1`,
        [sesion.id, faltaSesion, ahora, resultado.hasta],
      );
      await encolarAviso(tx, {
        personaId: sesion.persona_id,
        tipo: "falta_reponible",
        datos: {
          sesionId: sesion.id,
          reponerHasta: resultado.hasta.toISOString(),
        },
        clave: `falta_reponible:${sesion.id}:${faltaSesion}`,
        programadoPara: ahora,
        ahora,
      });
    } else {
      await tx.consultar(
        `update sesiones set estado = 'perdida', faltas = $2, falta_en = $3, reponer_hasta = null
         where id = $1`,
        [sesion.id, faltaSesion, ahora],
      );
      const actual = { ...sesion, estado: "perdida" as const };
      if (resultado.resultado === "pierde_sesion") {
        nuevas = await prepararLiberacion(
          tx,
          actual,
          { tipo: "sesion_perdida", sesion: sesion.numero },
          ahora,
        );
      } else {
        await tx.consultar(
          "update inscripciones set estado = 'abandonado' where id = $1",
          [inscripcion.id],
        );
        // No agenda más: las sesiones que tenía por delante se cancelan.
        await tx.consultar(
          `update sesiones set estado = 'cancelada'
           where inscripcion_id = $1 and estado in ('retenida', 'reservada')`,
          [inscripcion.id],
        );
        nuevas = await prepararLiberacion(
          tx,
          actual,
          { tipo: "abandono" },
          ahora,
        );
      }
    }
    await registrarCambio(tx, {
      quien: identidad.id,
      rol: identidad.rol,
      accion: "sesion.falta",
      objeto: objeto(sesion.id),
      antes: { estado: sesion.estado },
      despues: { resultado: resultado.resultado },
      en: ahora,
    });
    return nuevas;
  });
  await procesarLiberaciones(contexto, ids);
  return respuesta(db, sesionId);
}

// ---------- Tareas programadas ----------

/** Pasados 5 minutos sin que la profesional la inicie, queda «No realizada». */
export async function marcarNoIniciadas(contexto: Contexto) {
  const ahora = contexto.reloj();
  await contexto.db.transaccion(async (tx) => {
    const filas = await tx.consultar<Pick<Sesion, "id" | "persona_id">>(
      `update sesiones set estado = 'no_iniciada'
       where estado = 'reservada' and inicia_en < $1
       returning id, persona_id`,
      [despues(ahora, -PLAZOS.margenInicioMin * MINUTO_MS)],
    );
    for (const fila of filas) {
      await encolarAviso(tx, {
        personaId: fila.persona_id,
        tipo: "sesion_no_realizada",
        datos: { sesionId: fila.id },
        clave: `sesion_no_realizada:${fila.id}`,
        programadoPara: ahora,
        ahora,
      });
      await registrarCambio(tx, {
        quien: null,
        rol: "sistema",
        accion: "sesion.no_iniciada",
        objeto: objeto(fila.id),
        en: ahora,
      });
    }
  });
}

/**
 * A las 48 h del inicio sin respuesta del builder, la sesión cuenta y su
 * parte se libera. Un reporte abierto detiene el plazo.
 */
export async function liberarSinRespuesta(contexto: Contexto) {
  const ahora = contexto.reloj();
  const ids = await contexto.db.transaccion(async (tx) => {
    const vencidas = await tx.consultar<Sesion>(
      `update sesiones s set estado = 'sin_respuesta'
       where s.estado = 'iniciada' and s.iniciada_en <= $1
         and not exists (
           select 1 from casos c where c.sesion_id = s.id and c.estado <> 'cerrado'
         )
       returning s.*`,
      [despues(ahora, -PLAZOS.respuestaHoras * HORA_MS)],
    );
    const nuevas: string[] = [];
    for (const sesion of vencidas) {
      nuevas.push(
        ...(await prepararLiberacion(
          tx,
          sesion,
          { tipo: "sin_respuesta_48h", sesion: sesion.numero },
          ahora,
        )),
      );
      await registrarCambio(tx, {
        quien: null,
        rol: "sistema",
        accion: "sesion.sin_respuesta",
        objeto: objeto(sesion.id),
        en: ahora,
      });
      await revisarTermino(tx, sesion.inscripcion_id, ahora);
    }
    return nuevas;
  });
  await procesarLiberaciones(contexto, ids);
}

/** Si no repuso a tiempo, pierde solo esa sesión, sin sumar otra falta. */
export async function perderNoRepuestas(contexto: Contexto) {
  const ahora = contexto.reloj();
  const ids = await contexto.db.transaccion(async (tx) => {
    const vencidas = await tx.consultar<Sesion>(
      `update sesiones s set estado = 'perdida'
       where s.estado = 'falta' and s.reponer_hasta < $1
         and not exists (
           select 1 from casos c where c.sesion_id = s.id and c.estado <> 'cerrado'
         )
       returning s.*`,
      [ahora],
    );
    const nuevas: string[] = [];
    for (const sesion of vencidas) {
      nuevas.push(
        ...(await prepararLiberacion(
          tx,
          sesion,
          { tipo: "sesion_perdida", sesion: sesion.numero },
          ahora,
        )),
      );
      await registrarCambio(tx, {
        quien: null,
        rol: "sistema",
        accion: "sesion.perdida",
        objeto: objeto(sesion.id),
        en: ahora,
      });
    }
    return nuevas;
  });
  await procesarLiberaciones(contexto, ids);
}

/** Vuelve a pedir las liberaciones que quedaron pendientes o fallaron. */
export async function reintentarLiberaciones(contexto: Contexto) {
  const filas = await contexto.db.consultar<{ id: string }>(
    "select id from liberaciones where estado <> 'liberada' order by creada_en",
  );
  await procesarLiberaciones(
    contexto,
    filas.map((f) => f.id),
  );
}

export const trabajos: Trabajo[] = [
  { nombre: "sesiones-no-iniciadas", ejecutar: marcarNoIniciadas },
  { nombre: "sesiones-sin-respuesta", ejecutar: liberarSinRespuesta },
  { nombre: "sesiones-no-repuestas", ejecutar: perderNoRepuestas },
  { nombre: "reintentar-liberaciones", ejecutar: reintentarLiberaciones },
];
