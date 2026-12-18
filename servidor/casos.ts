/**
 * Reportes de una sesión. Quien la tomó abre uno, con un motivo de la lista.
 * Congela solo esa parte y detiene las 48 h. Administración decide una vez:
 * liberar, devolver o reprogramar. El dinero se mueve una sola vez.
 */
import {
  cambiarEstado,
  liberacion,
  partes,
  type EstadoPago,
} from "../src/dominio/pagos.ts";
import { procesarLiberaciones } from "./confirmacion.ts";
import { encolarAviso } from "./comun/cola.ts";
import type { Db } from "./comun/db.ts";
import { conflicto, noEncontrado, noValido } from "./comun/errores.ts";
import { registrarCambio } from "./comun/historial.ts";
import type { Caso, Pago, Sesion } from "./comun/tablas.ts";
import type { Contexto, Identidad } from "./comun/tipos.ts";

type ConIdentidad = Contexto & { identidad: Identidad };

/** Motivos del tablero I, los mismos que ya elige el builder. */
const MOTIVOS = ["no_llego", "falla_tecnica", "no_completo", "otro"] as const;
const DECISIONES = ["liberar", "devolver", "reprogramar"] as const;
type Decision = (typeof DECISIONES)[number];

const MAXIMO = 2000;
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const objetoDe = (casoId: string) => `casos/${casoId}`;

function objeto(datos: unknown): Record<string, unknown> {
  if (typeof datos !== "object" || datos === null || Array.isArray(datos)) {
    return {};
  }
  return datos as Record<string, unknown>;
}

function texto(valor: unknown) {
  return typeof valor === "string" ? valor.trim() : "";
}

function esUnico(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === "23505"
  );
}

function leerComentario(valor: unknown): string | null {
  if (valor == null || valor === "") return null;
  if (typeof valor !== "string") throw noValido("El comentario no es válido.");
  const comentario = valor.trim();
  if (!comentario) return null;
  if (comentario.length > MAXIMO) {
    throw noValido("El comentario es demasiado largo.");
  }
  return comentario;
}

function leerMotivo(cuerpo: unknown) {
  const motivo = texto(objeto(cuerpo).motivo);
  if (!(MOTIVOS as readonly string[]).includes(motivo)) {
    throw noValido("Elige un motivo de la lista.");
  }
  return motivo;
}

function leerDecision(cuerpo: unknown): Decision {
  const decision = texto(objeto(cuerpo).decision);
  if (!(DECISIONES as readonly string[]).includes(decision)) {
    throw noValido("Elige una decisión: liberar, devolver o reprogramar.");
  }
  return decision as Decision;
}

function leerMotivoDecision(cuerpo: unknown) {
  const motivo = texto(objeto(cuerpo).motivo);
  if (!motivo) throw noValido("Escribe el motivo de la decisión.");
  if (motivo.length > MAXIMO) throw noValido("El motivo es demasiado largo.");
  return motivo;
}

function numerosDe(motivo: string): number[] {
  const lista = motivo.split(":")[1] ?? "";
  return lista
    .split(",")
    .map(Number)
    .filter((n) => Number.isSafeInteger(n) && n > 0);
}

const motivoDe = (evento: string, numeros: readonly number[]) =>
  `${evento}:${numeros.join(",")}`;

const iso = (fecha: Date | string) => new Date(fecha).toISOString();

function vista(
  caso: Caso,
  pagoEstado: string,
  sesionEstado: string,
) {
  return {
    id: caso.id,
    sesionId: caso.sesion_id,
    motivo: caso.motivo,
    comentario: caso.comentario,
    estado: caso.estado,
    abiertoEn: iso(caso.abierto_en),
    decision: caso.decision,
    motivoDecision: caso.motivo_decision,
    decididoEn: caso.decidido_en ? iso(caso.decidido_en) : null,
    pagoEstado,
    sesionEstado,
  };
}

async function sesionBloqueada(tx: Db, id: string): Promise<Sesion | null> {
  if (!UUID.test(id)) return null;
  const [sesion] = await tx.consultar<Sesion>(
    "select * from sesiones where id = $1 for update",
    [id],
  );
  return sesion ?? null;
}

async function casoBloqueado(tx: Db, id: string): Promise<Caso | null> {
  if (!UUID.test(id)) return null;
  const [caso] = await tx.consultar<Caso>(
    "select * from casos where id = $1 for update",
    [id],
  );
  return caso ?? null;
}

/** El pago vigente de la sesión: el suyo o el del módulo. El devuelto queda al final. */
async function pagoDe(
  tx: Db,
  sesion: Pick<Sesion, "id" | "inscripcion_id">,
): Promise<Pago | null> {
  const [pago] = await tx.consultar<Pago>(
    `select * from pagos
     where (alcance = 'sesion' and sesion_id = $1)
        or (alcance = 'completo' and inscripcion_id = $2)
     order by (estado = 'devuelto'), creado_en desc
     limit 1
     for update`,
    [sesion.id, sesion.inscripcion_id],
  );
  return pago ?? null;
}

async function totalDelModulo(tx: Db, inscripcionId: string) {
  const [fila] = await tx.consultar<{ sesiones: number | null }>(
    `select v.sesiones from inscripciones i
     join versiones_modulo v on v.id = i.version_id
     where i.id = $1`,
    [inscripcionId],
  );
  return fila?.sesiones ?? 0;
}

function numerosDelPago(pago: Pago, numero: number, total: number) {
  if (pago.alcance === "sesion") return [numero];
  if (total < 1) throw conflicto("Este módulo no tiene sesiones.");
  return Array.from({ length: total }, (_, i) => i + 1);
}

async function partesMovidas(tx: Db, pagoId: string) {
  const filas = await tx.consultar<{ motivo: string }>(
    "select motivo from liberaciones where pago_id = $1",
    [pagoId],
  );
  const devueltas: number[] = [];
  const aProfesional: number[] = [];
  for (const fila of filas) {
    const numeros = numerosDe(fila.motivo);
    if (fila.motivo.startsWith("devolver:")) devueltas.push(...numeros);
    else aProfesional.push(...numeros);
  }
  return { devueltas, aProfesional };
}

async function sesionesEnDisputa(tx: Db, inscripcionId: string) {
  const filas = await tx.consultar<{ numero: number }>(
    `select s.numero from casos c join sesiones s on s.id = c.sesion_id
     where s.inscripcion_id = $1 and c.estado <> 'cerrado'`,
    [inscripcionId],
  );
  return filas.map((f) => f.numero);
}

/** Solo el pago de una sesión pasa a `congelado`. El módulo se frena por el caso. */
async function congelar(tx: Db, pago: Pago): Promise<EstadoPago> {
  if (pago.alcance !== "sesion" || pago.estado !== "protegido") {
    return pago.estado;
  }
  const estado = cambiarEstado(pago.estado, "congelado");
  await tx.consultar("update pagos set estado = $2 where id = $1", [
    pago.id,
    estado,
  ]);
  return estado;
}

function sePuedeRevisar(pago: Pago) {
  if (pago.estado === "liberado" || pago.estado === "devuelto" || pago.estado === "creado") {
    return false;
  }
  if (pago.alcance === "sesion") return pago.estado === "protegido" || pago.estado === "congelado";
  return pago.estado === "protegido" || pago.estado === "parcial";
}

async function actualizarPago(
  tx: Db,
  desde: EstadoPago,
  hacia: EstadoPago,
  pagoId: string,
) {
  if (desde === hacia) return desde;
  const estado = cambiarEstado(desde, hacia);
  await tx.consultar("update pagos set estado = $2 where id = $1", [
    pagoId,
    estado,
  ]);
  return estado;
}

async function avisar(
  tx: Db,
  sesion: Sesion,
  casoId: string,
  vez: number,
  ahora: Date,
) {
  const [profesional] = await tx.consultar<{ persona_id: string | null }>(
    "select persona_id from profesionales where id = $1",
    [sesion.profesional_id],
  );
  const destinatarios = [sesion.persona_id, profesional?.persona_id].filter(
    (id): id is string => Boolean(id),
  );
  for (const personaId of new Set(destinatarios)) {
    await encolarAviso(tx, {
      personaId,
      tipo: "respuesta_reporte",
      datos: {
        sesionId: sesion.id,
        iniciaEn: iso(sesion.inicia_en),
      },
      clave: `respuesta_reporte:${casoId}:${vez}:${personaId}`,
      programadoPara: ahora,
      ahora,
    });
  }
}

async function vezDeDecision(tx: Db, casoId: string) {
  const [fila] = await tx.consultar<{ n: number }>(
    "select count(*)::int as n from cambios where objeto = $1 and accion = 'caso.resolver'",
    [objetoDe(casoId)],
  );
  return Number(fila?.n ?? 0) + 1;
}

/** Lo que ve el builder de su caso, comentario incluido. */
export async function ver(ctx: ConIdentidad, casoId: string) {
  if (!UUID.test(casoId)) throw noEncontrado("No encontramos ese caso.");
  const [fila] = await ctx.db.consultar<
    Caso & { sesion_estado: Sesion["estado"]; pago_estado: string }
  >(
    `select c.*, s.estado as sesion_estado, p.estado as pago_estado
     from casos c
     join sesiones s on s.id = c.sesion_id
     join lateral (
       select estado from pagos
       where (alcance = 'sesion' and sesion_id = s.id)
          or (alcance = 'completo' and inscripcion_id = s.inscripcion_id)
       order by (estado = 'devuelto'), creado_en desc
       limit 1
     ) p on true
     where c.id = $1 and s.persona_id = $2`,
    [casoId, ctx.identidad.id],
  );
  if (!fila) throw noEncontrado("No encontramos ese caso.");
  return vista(fila, fila.pago_estado, fila.sesion_estado);
}

/** Casos todavía abiertos, para el panel de administración. */
export async function listar(ctx: ConIdentidad) {
  const filas = await ctx.db.consultar<
    Caso & {
      numero: number;
      pago_id: string;
      pago_estado: string;
      alcance: Pago["alcance"];
    }
  >(
    `select c.*, s.numero, p.id as pago_id, p.estado as pago_estado, p.alcance
     from casos c
     join sesiones s on s.id = c.sesion_id
     join lateral (
       select id, estado, alcance from pagos
       where (alcance = 'sesion' and sesion_id = s.id)
          or (alcance = 'completo' and inscripcion_id = s.inscripcion_id)
       order by (estado = 'devuelto'), creado_en desc
       limit 1
     ) p on true
     where c.estado <> 'cerrado'
     order by c.abierto_en, c.id`,
  );
  return {
    casos: filas.map((fila) => ({
      id: fila.id,
      sesionId: fila.sesion_id,
      numero: fila.numero,
      motivo: fila.motivo,
      comentario: fila.comentario,
      estado: fila.estado,
      abiertoEn: iso(fila.abierto_en),
      pagoId: fila.pago_id,
      pagoEstado: fila.pago_estado,
      alcance: fila.alcance,
    })),
  };
}

/** Abre el reporte de su sesión. Uno por sesión. */
export async function abrir(ctx: ConIdentidad, cuerpo: unknown) {
  const datos = objeto(cuerpo);
  const sesionId = texto(datos.sesionId);
  if (!UUID.test(sesionId)) throw noEncontrado("No encontramos esa sesión.");
  const motivo = leerMotivo(cuerpo);
  const comentario = leerComentario(datos.comentario);
  const ahora = ctx.reloj();
  try {
    return await ctx.db.transaccion(async (tx) => {
      const sesion = await sesionBloqueada(tx, sesionId);
      if (!sesion || sesion.persona_id !== ctx.identidad.id) {
        throw noEncontrado("No encontramos esa sesión.");
      }
      const pago = await pagoDe(tx, sesion);
      if (!pago || !sePuedeRevisar(pago)) {
        throw conflicto("Esta sesión no tiene un pago protegido que revisar.");
      }
      const movidas = await partesMovidas(tx, pago.id);
      if ([...movidas.devueltas, ...movidas.aProfesional].includes(sesion.numero)) {
        throw conflicto("El pago de esta sesión ya se movió.");
      }
      const previos = await tx.consultar<{ estado: string }>(
        "select estado from casos where sesion_id = $1 for update",
        [sesion.id],
      );
      if (previos.some((c) => c.estado !== "cerrado")) {
        throw conflicto("Esta sesión ya tiene un reporte abierto.");
      }
      if (previos.length > 0) {
        throw conflicto("Esta sesión ya tiene un reporte.");
      }
      const pagoEstado = await congelar(tx, pago);
      const [caso] = await tx.consultar<Caso>(
        `insert into casos (sesion_id, motivo, comentario, estado, abierto_en)
         values ($1, $2, $3, 'abierto', $4)
         returning *`,
        [sesion.id, motivo, comentario, ahora],
      );
      await registrarCambio(tx, {
        quien: ctx.identidad.id,
        rol: ctx.identidad.rol,
        accion: "caso.abrir",
        objeto: objetoDe(caso.id),
        despues: { motivo, pago: pagoEstado },
        en: ahora,
      });
      return vista(caso, pagoEstado, sesion.estado);
    });
  } catch (error) {
    if (esUnico(error)) {
      throw conflicto("Esta sesión ya tiene un reporte abierto.");
    }
    throw error;
  }
}

async function prepararLiberar(
  tx: Db,
  pago: Pago,
  sesion: Sesion,
  numeros: number[],
  ahora: Date,
) {
  const { devueltas, aProfesional } = await partesMovidas(tx, pago.id);
  const ya = [...devueltas, ...aProfesional];
  if (ya.includes(sesion.numero)) {
    throw conflicto("El pago de esta sesión ya se movió.");
  }
  const enDisputa = (await sesionesEnDisputa(tx, sesion.inscripcion_id)).filter(
    (n) => n !== sesion.numero && numeros.includes(n) && !ya.includes(n),
  );
  const estadoCalculo: EstadoPago =
    pago.estado === "congelado" ? "protegido" : pago.estado;
  if (estadoCalculo !== "protegido" && estadoCalculo !== "parcial") {
    throw conflicto("Esta sesión no tiene un pago protegido que revisar.");
  }
  const resultado = liberacion({
    evento: { tipo: "confirmada", sesion: sesion.numero },
    pago: {
      estado: estadoCalculo,
      total: { centavos: pago.monto, moneda: pago.moneda },
      sesiones: numeros,
    },
    yaLiberadas: [...new Set([...ya, ...enDisputa])],
  });
  if (resultado.partes.length === 0) {
    throw conflicto("El pago de esta sesión ya se movió.");
  }
  const hacia: EstadoPago =
    resultado.estado === "liberado" && enDisputa.length > 0
      ? "parcial"
      : resultado.estado;
  const pagoEstado = await actualizarPago(tx, pago.estado, hacia, pago.id);
  const centavos = resultado.partes.reduce((suma, parte) => suma + parte.monto.centavos, 0);
  const [fila] = await tx.consultar<{ id: string }>(
    `insert into liberaciones
       (pago_id, sesion_id, monto, moneda, pago_profesional_bs, motivo, creada_en)
     values ($1, $2, $3, $4, $5, $6, $7)
     returning id`,
    [
      pago.id,
      sesion.id,
      centavos,
      pago.moneda,
      pago.pago_profesional_bs * resultado.partes.length,
      motivoDe(
        "liberar",
        resultado.partes.map((parte) => parte.sesion),
      ),
      ahora,
    ],
  );
  return { liberacionId: fila.id, pagoEstado, sesionEstado: sesion.estado };
}

async function prepararDevolver(
  tx: Db,
  pago: Pago,
  sesion: Sesion,
  numeros: number[],
  ahora: Date,
) {
  const { devueltas, aProfesional } = await partesMovidas(tx, pago.id);
  if ([...devueltas, ...aProfesional].includes(sesion.numero)) {
    throw conflicto("El pago de esta sesión ya se movió.");
  }
  const montos = partes(
    { centavos: pago.monto, moneda: pago.moneda },
    numeros.length,
  );
  const indice = numeros.indexOf(sesion.numero);
  if (indice < 0) throw conflicto("El pago no cubre esa sesión.");
  const retenidas = numeros.filter(
    (n) =>
      n !== sesion.numero && !devueltas.includes(n) && !aProfesional.includes(n),
  );
  const hacia: EstadoPago =
    retenidas.length === 0 && aProfesional.length > 0
      ? "liberado"
      : retenidas.length === 0
        ? "devuelto"
        : pago.estado === "congelado"
          ? "protegido"
          : pago.estado;
  const pagoEstado = await actualizarPago(tx, pago.estado, hacia, pago.id);
  const [fila] = await tx.consultar<{ id: string }>(
    `insert into liberaciones
       (pago_id, sesion_id, monto, moneda, pago_profesional_bs, motivo, creada_en)
     values ($1, $2, $3, $4, 0, $5, $6)
     returning id`,
    [
      pago.id,
      sesion.id,
      montos[indice].centavos,
      pago.moneda,
      motivoDe("devolver", [sesion.numero]),
      ahora,
    ],
  );
  await tx.consultar(
    `update sesiones
     set estado = 'cancelada', iniciada_en = null, confirmada_en = null,
         falta_en = null, reponer_hasta = null
     where id = $1`,
    [sesion.id],
  );
  return { liberacionId: fila.id, pagoEstado, sesionEstado: "cancelada" as const };
}

async function prepararReprogramar(tx: Db, pago: Pago, sesion: Sesion) {
  const hacia: EstadoPago = pago.estado === "congelado" ? "protegido" : pago.estado;
  const pagoEstado = await actualizarPago(tx, pago.estado, hacia, pago.id);
  await tx.consultar(
    `update sesiones
     set estado = 'no_iniciada', iniciada_en = null, confirmada_en = null,
         falta_en = null, reponer_hasta = null
     where id = $1`,
    [sesion.id],
  );
  return {
    liberacionId: null,
    pagoEstado,
    sesionEstado: "no_iniciada" as const,
  };
}

/** Aplica la decisión y mueve el dinero una sola vez. */
export async function resolver(
  ctx: ConIdentidad,
  casoId: string,
  cuerpo: unknown,
) {
  if (!UUID.test(casoId)) throw noEncontrado("No encontramos ese caso.");
  const decision = leerDecision(cuerpo);
  const motivo = leerMotivoDecision(cuerpo);
  const ahora = ctx.reloj();
  let preparado: {
    liberacionId: string | null;
    caso: Caso;
    pagoEstado: string;
    sesionEstado: string;
  };
  try {
    preparado = await ctx.db.transaccion(async (tx) => {
      const caso = await casoBloqueado(tx, casoId);
      if (!caso) throw noEncontrado("No encontramos ese caso.");
      if (caso.estado === "cerrado") {
        throw conflicto("Este caso ya está resuelto.");
      }
      const sesion = await sesionBloqueada(tx, caso.sesion_id);
      if (!sesion) throw noEncontrado("No encontramos esa sesión.");
      const pago = await pagoDe(tx, sesion);
      if (!pago || pago.estado === "devuelto" || pago.estado === "liberado") {
        throw conflicto("Esta sesión no tiene un pago protegido que revisar.");
      }
      const numeros = numerosDelPago(
        pago,
        sesion.numero,
        await totalDelModulo(tx, sesion.inscripcion_id),
      );
      const efecto =
        decision === "liberar"
          ? await prepararLiberar(tx, pago, sesion, numeros, ahora)
          : decision === "devolver"
            ? await prepararDevolver(tx, pago, sesion, numeros, ahora)
            : await prepararReprogramar(tx, pago, sesion);
      const [cerrado] = await tx.consultar<Caso>(
        `update casos
         set estado = 'cerrado', decision = $2, motivo_decision = $3,
             decidido_por = $4, decidido_en = $5
         where id = $1 and estado <> 'cerrado'
         returning *`,
        [caso.id, decision, motivo, ctx.identidad.id, ahora],
      );
      if (!cerrado) throw conflicto("Este caso ya está resuelto.");
      await avisar(tx, sesion, caso.id, await vezDeDecision(tx, caso.id), ahora);
      await registrarCambio(tx, {
        quien: ctx.identidad.id,
        rol: ctx.identidad.rol,
        accion: "caso.resolver",
        objeto: objetoDe(caso.id),
        antes: { estado: caso.estado },
        despues: {
          decision,
          pago: efecto.pagoEstado,
          sesion: efecto.sesionEstado,
        },
        en: ahora,
      });
      return { ...efecto, caso: cerrado };
    });
  } catch (error) {
    if (esUnico(error)) {
      throw conflicto("El pago de esta sesión ya se estaba moviendo.");
    }
    throw error;
  }
  if (preparado.liberacionId) {
    await procesarLiberaciones(ctx, [preparado.liberacionId]);
  }
  return vista(preparado.caso, preparado.pagoEstado, preparado.sesionEstado);
}

/**
 * Pide otra revisión. Reabre el mismo caso una sola vez, y solo si la
 * decisión no movió el dinero: reprogramar lo deja protegido.
 */
export async function reabrir(ctx: ConIdentidad, casoId: string) {
  if (!UUID.test(casoId)) throw noEncontrado("No encontramos ese caso.");
  const ahora = ctx.reloj();
  return ctx.db.transaccion(async (tx) => {
    const caso = await casoBloqueado(tx, casoId);
    if (!caso) throw noEncontrado("No encontramos ese caso.");
    const sesion = await sesionBloqueada(tx, caso.sesion_id);
    if (!sesion || sesion.persona_id !== ctx.identidad.id) {
      throw noEncontrado("No encontramos ese caso.");
    }
    if (caso.estado !== "cerrado") {
      throw conflicto("Este caso ya está abierto.");
    }
    if (caso.decision !== "reprogramar") {
      throw conflicto("El dinero de esta sesión ya se movió.");
    }
    const pago = await pagoDe(tx, sesion);
    if (
      !pago ||
      (pago.estado !== "protegido" &&
        pago.estado !== "parcial" &&
        pago.estado !== "congelado")
    ) {
      throw conflicto("El dinero de esta sesión ya se movió.");
    }
    const movidas = await partesMovidas(tx, pago.id);
    if ([...movidas.devueltas, ...movidas.aProfesional].includes(sesion.numero)) {
      throw conflicto("El dinero de esta sesión ya se movió.");
    }
    const previas = await tx.consultar(
      "select 1 from cambios where accion = 'caso.reabrir' and objeto = $1",
      [objetoDe(caso.id)],
    );
    if (previas.length > 0) throw conflicto("Este caso ya se reabrió una vez.");
    const pagoEstado = await congelar(tx, pago);
    const [reabierto] = await tx.consultar<Caso>(
      `update casos
       set estado = 'abierto', decision = null, motivo_decision = null,
           decidido_por = null, decidido_en = null
       where id = $1 and estado = 'cerrado'
       returning *`,
      [caso.id],
    );
    if (!reabierto) throw conflicto("Este caso ya está abierto.");
    await registrarCambio(tx, {
      quien: ctx.identidad.id,
      rol: ctx.identidad.rol,
      accion: "caso.reabrir",
      objeto: objetoDe(caso.id),
      antes: { estado: "cerrado", decision: "reprogramar" },
      despues: { estado: "abierto" },
      en: ahora,
    });
    return vista(reabierto, pagoEstado, sesion.estado);
  });
}
