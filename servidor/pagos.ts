/**
 * Cobrar una sesión o el módulo y dejar el pago protegido.
 *
 * El monto sale de los precios vigentes: lo que envíe el navegador no se lee.
 * Primero se guarda el pago «creado», después se llama a la pasarela y al
 * final se marca «protegido». Si se corta, la misma clave continúa o se
 * resuelve con `consultar`. La hora se guarda 15 minutos (P3).
 *
 * En USDC solo se paga una sesión. El pago sigue «creado» mientras la
 * operación está pendiente y la respuesta lleva la transacción a firmar.
 * A las 24 h sin fondeo queda «devuelto» y se suelta la reserva, sin mover
 * dinero.
 */
import {
  cambiarEstado,
  formatear,
  total,
  type Alcance,
  type EstadoPago,
  type Moneda,
} from "../src/dominio/pagos.ts";
import { encolarAviso } from "./comun/cola.ts";
import type { Operacion } from "./comun/conectores.ts";
import type { Db } from "./comun/db.ts";
import { ErrorApi, noEncontrado, noValido } from "./comun/errores.ts";
import { registrarCambio } from "./comun/historial.ts";
import type { Contexto, Identidad } from "./comun/tipos.ts";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CLAVE = /^[A-Za-z0-9_-]{8,80}$/;

const PAUSA = "Los pagos están en pausa. No se cobró nada.";
const RECHAZO =
  "El pago fue rechazado. La sesión no quedó reservada. Elige el horario otra vez e inténtalo de nuevo.";
const ELEGIR_OTRA =
  "Tu pago quedó protegido, pero esa hora ya está ocupada. Elige otra.";
const CORTE =
  "Se cortó la conexión con el pago. Vuelve a intentarlo: es el mismo pago y no se reserva dos veces.";
const EN_CURSO =
  "El pago está en curso. Si se corta, vuelve a intentarlo: es el mismo pago.";
const VENCIDA =
  "Pasaron los 15 minutos y ese horario ya no está guardado. Elige otro. No se cobró nada.";
const SIN_MONTO =
  "No se puede cobrar hasta que administración fije el monto de la profesional.";
const NO_DISPONIBLE = "Este pago no está disponible para esta sesión.";
const DIA_MS = 24 * 60 * 60 * 1000;

/** Ya hubo dinero: no se cobra otra vez ni se deshace con un aviso viejo. */
const CON_DINERO = new Set<EstadoPago>([
  "protegido",
  "parcial",
  "congelado",
  "liberado",
]);
/** La casilla ya es del alumno (amarillo o más adelante). */
const EN_AGENDA = new Set([
  "reservada",
  "iniciada",
  "confirmada",
  "sin_respuesta",
]);

const COLUMNAS = `id, persona_id, inscripcion_id, sesion_id, alcance, moneda, monto,
  pago_profesional_bs, estado, clave, referencia, error, escrow, creado_en`;

interface Fila {
  id: string;
  persona_id: string | null;
  inscripcion_id: string;
  sesion_id: string | null;
  alcance: Alcance;
  moneda: Moneda;
  monto: number;
  pago_profesional_bs: number;
  estado: EstadoPago;
  clave: string;
  referencia: string | null;
  error: string | null;
  escrow: string | null;
  creado_en: Date;
}

interface SesionCobro {
  id: string;
  inscripcion_id: string;
  persona_id: string;
  numero: number;
  estado: string;
  inicia_en: Date;
  retenida_hasta: Date | null;
  profesional_id: string;
  inscripcion_estado: string;
  sesiones: number;
  modulo: string;
}

interface Pedido {
  clave: string;
  moneda: Moneda;
  alcance: Alcance;
  sesionId: string;
}

export interface PagoVista {
  id: string;
  estado: EstadoPago;
  alcance: Alcance;
  moneda: Moneda;
  monto: number;
  sesionId: string | null;
  inscripcionId: string;
  error: string | null;
  creadoEn: string;
}

export interface ResultadoPago {
  pago: PagoVista;
  sesion: { id: string; estado: string } | null;
  elegirOtra: boolean;
  mensaje?: string;
  /** Solo en la respuesta de quien paga, mientras la operación está pendiente. */
  firmar?: { xdr: string; red: "testnet" };
}

/** El pago se rechazó y la respuesta lleva su id para poder abrirlo después. */
export class ErrorDePago extends ErrorApi {
  readonly pagoId: string;
  constructor(codigo: string, mensaje: string, pagoId: string) {
    super(codigo, 409, mensaje);
    this.name = "ErrorDePago";
    this.pagoId = pagoId;
  }
}

type Quien = Contexto & { identidad: Identidad };

const pausa = () => new ErrorApi("pagos_en_pausa", 409, PAUSA);

function esUnico(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === "23505"
  );
}

function esCruce(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === "23P01"
  );
}

function objeto(datos: unknown): Record<string, unknown> {
  if (typeof datos !== "object" || datos === null || Array.isArray(datos)) {
    return {};
  }
  return datos as Record<string, unknown>;
}

/** Solo estos campos. Un monto que venga en el cuerpo no se usa. */
function leerPedido(datos: unknown): Pedido {
  const cuerpo = objeto(datos);
  if (cuerpo.alcance !== "sesion" && cuerpo.alcance !== "completo") {
    throw noValido("Elige pagar esta sesión o el módulo completo.");
  }
  if (typeof cuerpo.clave !== "string" || !CLAVE.test(cuerpo.clave)) {
    throw noValido("El intento de pago no es válido.");
  }
  if (
    cuerpo.moneda !== "BOB" &&
    cuerpo.moneda !== "ARS" &&
    cuerpo.moneda !== "USDC"
  ) {
    throw noValido("Elige bolivianos o pesos argentinos.");
  }
  if (cuerpo.moneda === "USDC" && cuerpo.alcance === "completo") {
    throw noValido("Elige pagar por sesión.");
  }
  if (typeof cuerpo.sesionId !== "string" || !UUID.test(cuerpo.sesionId)) {
    throw noEncontrado();
  }
  return {
    clave: cuerpo.clave,
    moneda: cuerpo.moneda,
    alcance: cuerpo.alcance,
    sesionId: cuerpo.sesionId,
  };
}

function holdVigente(sesion: SesionCobro, ahora: Date) {
  return (
    sesion.estado === "retenida" &&
    sesion.retenida_hasta !== null &&
    sesion.retenida_hasta.getTime() > ahora.getTime()
  );
}

function aVista(fila: Fila): PagoVista {
  const creado = fila.creado_en instanceof Date
    ? fila.creado_en
    : new Date(fila.creado_en);
  return {
    id: fila.id,
    estado: fila.estado,
    alcance: fila.alcance,
    moneda: fila.moneda,
    monto: fila.monto,
    sesionId: fila.sesion_id,
    inscripcionId: fila.inscripcion_id,
    error: fila.error,
    creadoEn: creado.toISOString(),
  };
}

async function porClave(db: Db, clave: string) {
  const [fila] = await db.consultar<Fila>(
    `select ${COLUMNAS} from pagos where clave = $1`,
    [clave],
  );
  return fila ?? null;
}

async function porId(db: Db, id: string) {
  const [fila] = await db.consultar<Fila>(
    `select ${COLUMNAS} from pagos where id = $1`,
    [id],
  );
  return fila ?? null;
}

async function exigirPropio(fila: Fila | null, personaId: string) {
  if (!fila || fila.persona_id !== personaId) throw noEncontrado();
  return fila;
}

const SELECT_SESION = `
  select s.id, s.inscripcion_id, s.persona_id, s.numero, s.estado, s.inicia_en,
         s.retenida_hasta, s.profesional_id, i.estado as inscripcion_estado,
         v.sesiones, v.nombre as modulo
  from sesiones s
  join inscripciones i on i.id = s.inscripcion_id
  join versiones_modulo v on v.id = i.version_id`;

async function cargarSesion(db: Db, id: string) {
  if (!UUID.test(id)) return null;
  const [fila] = await db.consultar<SesionCobro>(
    `${SELECT_SESION} where s.id = $1`,
    [id],
  );
  return fila ?? null;
}

async function hayMonedas(db: Db) {
  const [fila] = await db.consultar<{ n: number }>(
    "select count(*)::int as n from precios where activa",
  );
  return fila.n > 0;
}

/**
 * Pago que ya cubre esta sesión: el módulo completo, esta misma sesión, o uno
 * protegido cuya hora se perdió y hay que elegir otra.
 */
async function cobertura(db: Db, sesion: SesionCobro) {
  const [fila] = await db.consultar<Fila>(
    `select ${COLUMNAS} from pagos
     where inscripcion_id = $1 and estado <> 'devuelto' and persona_id = $2
       and (
         sesion_id = $3
         or (alcance = 'completo' and estado <> 'creado')
         or (
           alcance = 'sesion' and estado <> 'creado'
           and sesion_id in (
             select id from sesiones
             where inscripcion_id = $1
               and estado not in ('retenida', 'reservada', 'iniciada', 'confirmada', 'sin_respuesta')
           )
         )
       )
     order by creado_en
     limit 1`,
    [sesion.inscripcion_id, sesion.persona_id, sesion.id],
  );
  return fila ?? null;
}

async function sesionMostrada(db: Db, pago: Fila) {
  if (pago.sesion_id) {
    const [fila] = await db.consultar<{ id: string; estado: string }>(
      "select id, estado from sesiones where id = $1",
      [pago.sesion_id],
    );
    return fila ?? null;
  }
  const [fila] = await db.consultar<{ id: string; estado: string }>(
    `select id, estado from sesiones
     where inscripcion_id = $1
     order by case estado
       when 'reservada' then 0 when 'iniciada' then 1
       when 'confirmada' then 2 when 'sin_respuesta' then 3
       when 'retenida' then 4 else 5 end, numero desc
     limit 1`,
    [pago.inscripcion_id],
  );
  return fila ?? null;
}

async function tieneAgenda(db: Db, inscripcionId: string) {
  const [fila] = await db.consultar<{ id: string }>(
    `select id from sesiones
     where inscripcion_id = $1
       and estado in ('reservada', 'iniciada', 'confirmada', 'sin_respuesta')
     limit 1`,
    [inscripcionId],
  );
  return fila !== undefined;
}

async function armar(db: Db, pago: Fila): Promise<ResultadoPago> {
  const sesion = await sesionMostrada(db, pago);
  const elegirOtra =
    CON_DINERO.has(pago.estado) &&
    (pago.alcance === "completo"
      ? !(await tieneAgenda(db, pago.inscripcion_id))
      : !EN_AGENDA.has(sesion?.estado ?? ""));
  return {
    pago: aVista(pago),
    sesion,
    elegirOtra,
    ...(elegirOtra ? { mensaje: ELEGIR_OTRA } : {}),
  };
}

async function conMensaje(resultado: ResultadoPago, mensaje: string) {
  return { ...resultado, mensaje };
}

/* ---------- precios ---------- */

async function sesionesDelModulo(ctx: Quien, moduloId: string) {
  if (!UUID.test(moduloId)) throw noEncontrado();
  const [inscrita] = await ctx.db.consultar<{ sesiones: number | null }>(
    `select v.sesiones
     from inscripciones i
     join versiones_modulo v on v.id = i.version_id
     where i.persona_id = $1 and v.modulo_id = $2
     order by i.creada_en desc
     limit 1`,
    [ctx.identidad.id, moduloId],
  );
  const [publicada] = inscrita
    ? [inscrita]
    : await ctx.db.consultar<{ sesiones: number | null }>(
        `select sesiones from versiones_modulo
         where modulo_id = $1 and estado = 'publicada'
         order by numero desc
         limit 1`,
        [moduloId],
      );
  const sesiones = publicada?.sesiones ?? 0;
  if (!publicada || !Number.isInteger(sesiones) || sesiones < 1) {
    throw publicada
      ? noValido("Ese módulo no tiene sesiones para cobrar.")
      : noEncontrado();
  }
  return sesiones;
}

/** Totales de una sesión y del módulo, en cada moneda activa. */
export async function verPrecios(ctx: Quien, moduloId: string) {
  if (!(await hayMonedas(ctx.db))) throw pausa();
  const sesiones = await sesionesDelModulo(ctx, moduloId);
  const filas = await ctx.db.consultar<{ moneda: Moneda; monto: number }>(
    `select moneda, monto from precios
     where activa and monto is not null
     order by case moneda when 'BOB' then 0 when 'ARS' then 1 else 2 end`,
  );
  return {
    sesiones,
    opciones: filas.map((fila) => {
      const precio = { centavos: fila.monto, moneda: fila.moneda };
      const deSesion = total({ precio, sesiones, alcance: "sesion" });
      const completo = total({ precio, sesiones, alcance: "completo" });
      return {
        moneda: fila.moneda,
        precioPorSesion: fila.monto,
        totalSesion: deSesion.centavos,
        totalCompleto: completo.centavos,
        textoSesion: formatear(deSesion),
        textoCompleto: formatear(completo),
      };
    }),
  };
}

export async function listarPagos(ctx: Quien) {
  const filas = await ctx.db.consultar<Fila>(
    `select ${COLUMNAS} from pagos where persona_id = $1 order by creado_en desc`,
    [ctx.identidad.id],
  );
  return { pagos: filas.map(aVista) };
}

export async function verPago(ctx: Quien, id: string) {
  if (!UUID.test(id)) throw noEncontrado();
  const fila = await exigirPropio(await porId(ctx.db, id), ctx.identidad.id);
  // Un rechazo ya guardado se muestra tal cual. Si sigue creado y sin aviso,
  // se vuelve a preguntar a la pasarela, igual que al repetir la clave.
  if (fila.estado === "creado" && fila.error === null) {
    return sincronizar(ctx, fila, fila.sesion_id ?? "");
  }
  return armar(ctx.db, fila);
}

/* ---------- cobrar ---------- */

export async function cobrar(ctx: Quien, datos: unknown): Promise<ResultadoPago> {
  const pedido = leerPedido(datos);
  const existente = await porClave(ctx.db, pedido.clave);
  if (existente) {
    await exigirPropio(existente, ctx.identidad.id);
    return continuar(ctx, existente, pedido.sesionId);
  }

  const sesion = await cargarSesion(ctx.db, pedido.sesionId);
  if (!sesion || sesion.persona_id !== ctx.identidad.id) throw noEncontrado();

  const cubre = await cobertura(ctx.db, sesion);
  if (cubre) {
    if (cubre.estado === "creado") {
      throw new ErrorApi(
        "pago_en_curso",
        409,
        "Ya hay un pago en curso para esta sesión.",
      );
    }
    return aplicarSinCobro(ctx, cubre, sesion);
  }

  if (!(await hayMonedas(ctx.db))) throw pausa();
  const guardado = await guardarCreado(ctx, pedido, sesion);
  if (guardado.yaEstaba) {
    await exigirPropio(guardado.pago, ctx.identidad.id);
    if (guardado.pago.estado !== "creado") {
      return aplicarSinCobro(ctx, guardado.pago, sesion);
    }
    return sincronizar(ctx, guardado.pago, pedido.sesionId);
  }
  return sincronizar(ctx, guardado.pago, pedido.sesionId);
}

async function continuar(ctx: Quien, pago: Fila, sesionId: string) {
  if (pago.estado === "creado") return sincronizar(ctx, pago, sesionId);
  if (sesionId === pago.sesion_id) return armar(ctx.db, pago);
  const sesion = await cargarSesion(ctx.db, sesionId);
  if (!sesion || sesion.persona_id !== ctx.identidad.id) throw noEncontrado();
  if (sesion.inscripcion_id !== pago.inscripcion_id) {
    throw noValido("Elige un horario de tu módulo.");
  }
  if (EN_AGENDA.has(sesion.estado)) return armar(ctx.db, pago);
  return aplicarSinCobro(ctx, pago, sesion);
}

/**
 * Guarda el pago antes de llamar a la pasarela. Dos intentos a la vez no
 * crean dos filas: la inscripción queda bloqueada y la clave es única.
 */
async function guardarCreado(
  ctx: Quien,
  pedido: Pedido,
  sesion: SesionCobro,
): Promise<{ pago: Fila; yaEstaba: boolean }> {
  try {
    return await ctx.db.transaccion(async (tx) => {
      await tx.consultar(
        "select id from inscripciones where id = $1 for update",
        [sesion.inscripcion_id],
      );
      const [actual] = await tx.consultar<SesionCobro>(
        `${SELECT_SESION} where s.id = $1 for update of s`,
        [sesion.id],
      );
      if (!actual || actual.persona_id !== ctx.identidad.id) throw noEncontrado();

      const repetida = await porClave(tx, pedido.clave);
      if (repetida) return { pago: repetida, yaEstaba: true };

      const cubre = await cobertura(tx, actual);
      if (cubre) return { pago: cubre, yaEstaba: true };

      if (actual.inscripcion_estado !== "en_curso") {
        throw noValido("Esta inscripción ya no admite un pago.");
      }
      if (!holdVigente(actual, ctx.reloj())) throw new ErrorApi("reserva_vencida", 409, VENCIDA);
      if (!Number.isInteger(actual.sesiones) || actual.sesiones < 1) {
        throw noValido("Ese módulo no tiene sesiones para cobrar.");
      }

      const [precio] = await tx.consultar<{ monto: number }>(
        `select monto from precios
         where moneda = $1 and activa and monto is not null`,
        [pedido.moneda],
      );
      if (!precio) throw noValido("Esa moneda no está disponible.");
      const pagoProfesional =
        pedido.moneda === "USDC"
          ? 0
          : await montoDeLaProfesional(tx);
      if (pedido.moneda === "USDC") {
        await exigirListoParaUsdc(tx, ctx.identidad.id, actual.profesional_id);
      }

      const monto = total({
        precio: { centavos: precio.monto, moneda: pedido.moneda },
        sesiones: actual.sesiones,
        alcance: pedido.alcance,
      }).centavos;
      const [fila] = await tx.consultar<Fila>(
        `insert into pagos (
           persona_id, inscripcion_id, sesion_id, alcance, moneda, monto,
           pago_profesional_bs, estado, clave, creado_en
         ) values ($1, $2, $3, $4, $5, $6, $7, 'creado', $8, $9)
         returning ${COLUMNAS}`,
        [
          ctx.identidad.id,
          actual.inscripcion_id,
          pedido.alcance === "sesion" ? actual.id : null,
          pedido.alcance,
          pedido.moneda,
          monto,
          pagoProfesional,
          pedido.clave,
          ctx.reloj(),
        ],
      );
      return { pago: fila, yaEstaba: false };
    });
  } catch (error) {
    if (!esUnico(error)) throw error;
    const repetida = await porClave(ctx.db, pedido.clave);
    if (repetida) return { pago: repetida, yaEstaba: true };
    const cubre = await cobertura(ctx.db, sesion);
    if (cubre) return { pago: cubre, yaEstaba: true };
    throw new ErrorApi("pago_en_curso", 409, "Ya hay un pago en curso para esta sesión.");
  }
}

function sinMontoProfesional() {
  return new ErrorApi("sin_monto_profesional", 409, SIN_MONTO);
}

function noDisponible() {
  return new ErrorApi("pago_no_disponible", 409, NO_DISPONIBLE);
}

function textoPresente(valor: string | null | undefined) {
  return typeof valor === "string" && valor.trim() !== "" ? valor : null;
}

/** `null` si falta o está fuera de 0 inclusive a 100 exclusivo. */
function porcentaje(valor: string | number | null | undefined) {
  if (valor === null || valor === undefined) return null;
  const n = typeof valor === "number" ? valor : Number(valor);
  if (!Number.isFinite(n) || n < 0 || n >= 100) return null;
  return n;
}

async function montoDeLaProfesional(db: Db) {
  const [ajuste] = await db.consultar<{ pago_profesional_bs: number | null }>(
    "select pago_profesional_bs from ajustes where id = true",
  );
  if (!ajuste || ajuste.pago_profesional_bs === null) throw sinMontoProfesional();
  return ajuste.pago_profesional_bs;
}

async function billeteraDe(db: Db, personaId: string) {
  const [fila] = await db.consultar<{ billetera: string | null }>(
    "select billetera from cuentas_pollar where persona_id = $1",
    [personaId],
  );
  return textoPresente(fila?.billetera);
}

async function billeteraDeProfesional(db: Db, profesionalId: string) {
  const [fila] = await db.consultar<{ billetera: string | null }>(
    `select c.billetera
     from profesionales p
     join cuentas_pollar c on c.persona_id = p.persona_id
     where p.id = $1`,
    [profesionalId],
  );
  return textoPresente(fila?.billetera);
}

/** Comisión y las dos billeteras. Sin comisión, el mismo aviso que sin monto. */
async function exigirListoParaUsdc(
  db: Db,
  personaId: string,
  profesionalId: string,
) {
  const [ajuste] = await db.consultar<{ comision_usdc_pct: string | number | null }>(
    "select comision_usdc_pct from ajustes where id = true",
  );
  if (porcentaje(ajuste?.comision_usdc_pct) === null) throw sinMontoProfesional();
  const pagador = await billeteraDe(db, personaId);
  const destino = await billeteraDeProfesional(db, profesionalId);
  if (!pagador || !destino) throw noDisponible();
}

async function importeDe(ctx: Quien, pago: Fila) {
  const base = { clave: pago.clave, monto: pago.monto, moneda: pago.moneda };
  if (pago.moneda !== "USDC") return base;
  const [fila] = await ctx.db.consultar<{
    pagador: string | null;
    destino: string | null;
    comision: string | number | null;
  }>(
    `select b.billetera as pagador, d.billetera as destino,
            a.comision_usdc_pct as comision
     from pagos p
     left join cuentas_pollar b on b.persona_id = p.persona_id
     left join sesiones s on s.id = p.sesion_id
     left join profesionales pr on pr.id = s.profesional_id
     left join cuentas_pollar d on d.persona_id = pr.persona_id
     left join ajustes a on a.id = true
     where p.id = $1`,
    [pago.id],
  );
  const comisionPct = porcentaje(fila?.comision);
  if (comisionPct === null) throw sinMontoProfesional();
  const pagador = textoPresente(fila?.pagador);
  const destino = textoPresente(fila?.destino);
  if (!pagador || !destino) throw noDisponible();
  return { ...base, pagador, destino, comisionPct };
}

async function guardarEscrow(db: Db, pagoId: string, contratoId: string) {
  await db.consultar(
    `update pagos set escrow = coalesce(escrow, $2) where id = $1`,
    [pagoId, contratoId],
  );
}

function enMilis(valor: Date | string) {
  const fecha = valor instanceof Date ? valor : new Date(valor);
  return fecha.getTime();
}

/**
 * Pagos USDC que siguen creados. El fondeado pasa a protegido. Con 24 h o
 * más y sin fondeo queda devuelto: no hubo movimiento, así que no se llama
 * a la pasarela. `devuelto` es el estado que suelta la sesión en el índice
 * único. No pasa por `cambiarEstado`, que solo deja devolver un pago que
 * ya retuvo dinero.
 */
export async function revisarPagosUsdc(ctx: Contexto) {
  const filas = await ctx.db.consultar<Fila>(
    `select ${COLUMNAS} from pagos
     where moneda = 'USDC' and estado = 'creado'
     order by creado_en`,
  );
  const corte = ctx.reloj().getTime() - DIA_MS;
  for (const pago of filas) {
    let operacion: Operacion | null;
    try {
      operacion = await ctx.pasarela.consultar(pago.clave, pago.escrow);
    } catch {
      // Sin saber si se fondeó, no se vence: podría haber dinero retenido.
      continue;
    }
    if (operacion?.estado === "hecha") {
      await guardarEscrow(ctx.db, pago.id, operacion.id);
      await proteger(ctx, pago, operacion.id, pago.sesion_id ?? "");
      continue;
    }
    if (enMilis(pago.creado_en) > corte) continue;
    await vencerSinFondeo(ctx, pago);
  }
}

async function vencerSinFondeo(ctx: Contexto, pago: Fila) {
  await ctx.db.transaccion(async (tx) => {
    const [actual] = await tx.consultar<{
      estado: EstadoPago;
      sesion_id: string | null;
    }>("select estado, sesion_id from pagos where id = $1 for update", [pago.id]);
    if (actual?.estado !== "creado") return;
    await tx.consultar(
      `update pagos set estado = 'devuelto'
       where id = $1 and estado = 'creado'`,
      [pago.id],
    );
    if (actual.sesion_id) {
      await tx.consultar(
        `update sesiones set estado = 'cancelada'
         where id = $1 and estado = 'retenida'`,
        [actual.sesion_id],
      );
    }
  });
}

async function sincronizar(ctx: Quien, pago: Fila, sesionId: string) {
  const fresco = (await porId(ctx.db, pago.id)) ?? pago;
  if (fresco.estado !== "creado") return armar(ctx.db, fresco);
  const operacion = await cobrarOConsultar(ctx, fresco);
  if (!operacion) return conMensaje(await armar(ctx.db, fresco), CORTE);
  return aplicarOperacion(ctx, fresco, operacion, sesionId);
}

/** `consultar` primero: repetir la clave no mueve el dinero otra vez. */
async function cobrarOConsultar(ctx: Quien, pago: Fila): Promise<Operacion | null> {
  try {
    const previa = await ctx.pasarela.consultar(pago.clave, pago.escrow);
    // En otra instancia falta la transacción a firmar: `cobrar` la prepara
    // otra vez sobre el mismo contrato.
    const faltaFirmar =
      pago.moneda === "USDC" && previa?.estado === "pendiente" && !previa.firmar;
    if (previa && !faltaFirmar) return previa;
  } catch {
    try {
      return await ctx.pasarela.consultar(pago.clave, pago.escrow);
    } catch {
      return null;
    }
  }
  const importe = await importeDe(ctx, pago);
  try {
    return await ctx.pasarela.cobrar(importe);
  } catch (error) {
    if (error instanceof ErrorApi) throw error;
    try {
      return await ctx.pasarela.consultar(pago.clave, pago.escrow);
    } catch {
      return null;
    }
  }
}

async function aplicarOperacion(
  ctx: Quien,
  pago: Fila,
  operacion: Operacion,
  sesionId: string,
) {
  if (pago.moneda === "USDC") await guardarEscrow(ctx.db, pago.id, operacion.id);
  if (operacion.estado === "pendiente") {
    await ctx.db.consultar(
      `update pagos set referencia = coalesce(referencia, $2)
       where id = $1 and estado = 'creado'`,
      [pago.id, operacion.id],
    );
    const fresco = (await porId(ctx.db, pago.id)) ?? pago;
    const resultado = await conMensaje(await armar(ctx.db, fresco), EN_CURSO);
    if (operacion.firmar && fresco.persona_id === ctx.identidad.id) {
      return { ...resultado, firmar: operacion.firmar };
    }
    return resultado;
  }
  if (operacion.estado === "rechazada") {
    await rechazar(ctx, pago, sesionId);
  }
  return proteger(ctx, pago, operacion.id, sesionId);
}

async function sesionDelIntento(db: Db, pago: Fila, preferida: string | null) {
  if (pago.alcance === "sesion") return pago.sesion_id;
  if (preferida && UUID.test(preferida)) {
    const [coincide] = await db.consultar<{ id: string }>(
      `select id from sesiones where id = $1 and inscripcion_id = $2`,
      [preferida, pago.inscripcion_id],
    );
    if (coincide) return coincide.id;
  }
  const [fila] = await db.consultar<{ id: string }>(
    `select id from sesiones
     where inscripcion_id = $1 and estado in ('retenida', 'cancelada')
     order by case estado when 'retenida' then 0 else 1 end, numero desc
     limit 1`,
    [pago.inscripcion_id],
  );
  return fila?.id ?? null;
}

async function rechazar(ctx: Quien, pago: Fila, sesionId: string): Promise<never> {
  const objetivo = await sesionDelIntento(ctx.db, pago, sesionId);
  await ctx.db.transaccion(async (tx) => {
    const [actual] = await tx.consultar<{ estado: EstadoPago }>(
      "select estado from pagos where id = $1 for update",
      [pago.id],
    );
    if (actual?.estado !== "creado") return;
    await tx.consultar(
      `update pagos set error = $2 where id = $1 and estado = 'creado'`,
      [pago.id, RECHAZO],
    );
    if (objetivo) {
      await tx.consultar(
        `update sesiones set estado = 'cancelada'
         where id = $1 and estado = 'retenida'`,
        [objetivo],
      );
    }
  });
  throw new ErrorDePago("pago_rechazado", RECHAZO, pago.id);
}

type Reserva = "nueva" | "ya" | "ocupada" | "perdida";

async function intentarReservar(tx: Db, sesionId: string): Promise<Reserva> {
  const [fila] = await tx.consultar<{ estado: string }>(
    "select estado from sesiones where id = $1 for update",
    [sesionId],
  );
  if (!fila) return "perdida";
  if (EN_AGENDA.has(fila.estado)) return "ya";
  if (fila.estado !== "retenida" && fila.estado !== "cancelada") return "perdida";
  try {
    const filas = await tx.transaccion((punto) =>
      punto.consultar<{ id: string }>(
        `update sesiones set estado = 'reservada', retenida_hasta = null
         where id = $1 and estado in ('retenida', 'cancelada')
         returning id`,
        [sesionId],
      ),
    );
    return filas.length === 1 ? "nueva" : "perdida";
  } catch (error) {
    if (esCruce(error)) return "ocupada";
    throw error;
  }
}

async function avisarReservada(tx: Db, ctx: Contexto, sesionId: string) {
  const [fila] = await tx.consultar<{
    persona_id: string;
    numero: number;
    inicia_en: Date;
    modulo: string;
    total: number;
  }>(
    `select s.persona_id, s.numero, s.inicia_en, v.nombre as modulo, v.sesiones as total
     from sesiones s
     join inscripciones i on i.id = s.inscripcion_id
     join versiones_modulo v on v.id = i.version_id
     where s.id = $1 and s.estado = 'reservada'`,
    [sesionId],
  );
  if (!fila) return;
  const inicio = fila.inicia_en.toISOString();
  await encolarAviso(tx, {
    personaId: fila.persona_id,
    tipo: "sesion_pagada",
    datos: {
      sesionId,
      modulo: fila.modulo,
      iniciaEn: inicio,
      numero: fila.numero,
      total: fila.total,
    },
    clave: `sesion_pagada:${sesionId}:${inicio}`,
    programadoPara: ctx.reloj(),
    ahora: ctx.reloj(),
  });
}

async function proteger(
  ctx: Contexto,
  pago: Fila,
  referencia: string | null,
  sesionId: string,
) {
  const objetivo = await sesionDelIntento(ctx.db, pago, sesionId);
  await ctx.db.transaccion(async (tx) => {
    const [actual] = await tx.consultar<Fila>(
      `select ${COLUMNAS} from pagos where id = $1 for update`,
      [pago.id],
    );
    if (!actual || actual.estado === "devuelto") return;
    if (actual.estado === "creado") {
      cambiarEstado(actual.estado, "protegido");
      const pasaron = await tx.consultar(
        `update pagos
         set estado = 'protegido', error = null, referencia = coalesce($2, referencia)
         where id = $1 and estado = 'creado'
         returning id`,
        [actual.id, referencia],
      );
      if (pasaron.length === 1) {
        await tx.consultar(
          `update inscripciones set modalidad = coalesce(modalidad, $2) where id = $1`,
          [actual.inscripcion_id, actual.alcance],
        );
        await registrarCambio(tx, {
          quien: ctx.identidad?.id ?? null,
          rol: ctx.identidad?.rol ?? "sistema",
          accion: "pago.proteger",
          objeto: `pagos/${actual.id}`,
          antes: { estado: "creado" },
          despues: {
            estado: "protegido",
            alcance: actual.alcance,
            moneda: actual.moneda,
            monto: actual.monto,
          },
          en: ctx.reloj(),
        });
      }
    }
    if (!objetivo) return;
    const reserva = await intentarReservar(tx, objetivo);
    if (reserva === "nueva") await avisarReservada(tx, ctx, objetivo);
  });
  const fresco = await porId(ctx.db, pago.id);
  return armar(ctx.db, fresco ?? pago);
}

/**
 * La inscripción ya está pagada, o el pago protegido perdió su hora y el
 * alumno elige otra. No se llama a la pasarela.
 */
async function aplicarSinCobro(ctx: Quien, pago: Fila, sesion: SesionCobro) {
  if (EN_AGENDA.has(sesion.estado)) return armar(ctx.db, pago);
  if (!holdVigente(sesion, ctx.reloj())) {
    throw new ErrorApi("reserva_vencida", 409, VENCIDA);
  }
  await ctx.db.transaccion(async (tx) => {
    const [actual] = await tx.consultar<Fila>(
      `select ${COLUMNAS} from pagos where id = $1 for update`,
      [pago.id],
    );
    if (!actual || !CON_DINERO.has(actual.estado)) return;
    if (actual.persona_id !== ctx.identidad.id) throw noEncontrado();
    const reserva = await intentarReservar(tx, sesion.id);
    if (reserva === "ocupada" || reserva === "perdida") return;
    if (actual.alcance === "sesion" && actual.sesion_id !== sesion.id) {
      await tx.consultar("update pagos set sesion_id = $2 where id = $1", [
        actual.id,
        sesion.id,
      ]);
    }
    if (reserva === "nueva") await avisarReservada(tx, ctx, sesion.id);
  });
  return armar(ctx.db, (await porId(ctx.db, pago.id)) ?? pago);
}

/* ---------- aviso del proveedor ---------- */

export async function aplicarAviso(ctx: Contexto, datos: unknown) {
  const cuerpo = objeto(datos);
  const estado = cuerpo.estado;
  if (estado !== "hecha" && estado !== "rechazada" && estado !== "pendiente") {
    throw noValido("No reconocemos ese aviso.");
  }
  if (typeof cuerpo.clave !== "string" || cuerpo.clave === "") {
    return { aplicado: false };
  }
  const pago = await porClave(ctx.db, cuerpo.clave);
  if (!pago) return { aplicado: false };

  // Un aviso viejo no deshace un pago que ya está protegido.
  if (estado === "pendiente" || CON_DINERO.has(pago.estado)) {
    return { aplicado: true };
  }
  const quien = ctx as Quien;
  if (estado === "rechazada") {
    if (pago.estado !== "creado") return { aplicado: true };
    try {
      await rechazar(quien, pago, pago.sesion_id ?? "");
    } catch (error) {
      if (error instanceof ErrorDePago) return { aplicado: true };
      throw error;
    }
  }
  const referencia = typeof cuerpo.referencia === "string" ? cuerpo.referencia : null;
  await proteger(quien, pago, referencia, pago.sesion_id ?? "");
  return { aplicado: true };
}
