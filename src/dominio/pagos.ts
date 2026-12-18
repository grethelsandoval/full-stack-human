/**
 * Reglas del dinero: cuánto se paga y cuánto se libera por cada sesión. Los
 * montos son centavos enteros y siempre llevan su moneda.
 */

const MONEDAS = { BOB: "Bs", ARS: "ARS", USDC: "USDC" } as const;

export type Moneda = keyof typeof MONEDAS;

export interface Monto {
  /** Entero, cero o más. */
  centavos: number;
  moneda: Moneda;
}

export type Alcance = "sesion" | "completo";

export type EstadoPago =
  | "creado"
  | "protegido"
  | "parcial"
  | "congelado"
  | "liberado"
  | "devuelto";

export interface Pago {
  estado: EstadoPago;
  /** Lo que se pagó. No cambia aunque después cambie el precio. */
  total: Monto;
  /** Números de las sesiones que cubre, en orden: `[3]` o `[1, 2, 3, 4, 5]`. */
  sesiones: readonly number[];
}

export type Evento =
  | {
      tipo: "confirmada" | "sin_respuesta_48h" | "sesion_perdida";
      sesion: number;
    }
  | { tipo: "abandono" };

export interface Liberacion {
  /** Lo que se libera ahora, con su parte. Vacío si no hay nada que liberar. */
  partes: { sesion: number; monto: Monto }[];
  /** Cómo queda el pago. */
  estado: EstadoPago;
}

function exigirCentavos(centavos: number) {
  if (!Number.isSafeInteger(centavos) || centavos < 0) {
    throw new RangeError("El monto debe ser un entero en centavos.");
  }
}

function exigirMonto({ centavos, moneda }: Monto) {
  exigirCentavos(centavos);
  if (!Object.hasOwn(MONEDAS, moneda)) {
    throw new RangeError(`Moneda no admitida: ${moneda}`);
  }
}

function exigirPositivo(monto: Monto) {
  exigirMonto(monto);
  if (monto.centavos === 0) {
    throw new RangeError("El monto debe ser mayor que cero.");
  }
}

function exigirSesiones(sesiones: number) {
  if (!Number.isSafeInteger(sesiones) || sesiones < 1) {
    throw new RangeError("Debe haber al menos una sesión.");
  }
}

/** Lo que paga el builder por una sesión o por el módulo completo, sin descuento. */
export function total({
  precio,
  sesiones,
  alcance,
}: {
  precio: Monto;
  /** Sesiones del módulo. */
  sesiones: number;
  alcance: Alcance;
}): Monto {
  exigirPositivo(precio);
  exigirSesiones(sesiones);
  const centavos = precio.centavos * (alcance === "completo" ? sesiones : 1);
  exigirCentavos(centavos);
  return { centavos, moneda: precio.moneda };
}

/** Reparte un total por sesión. Si no divide exacto, la diferencia va en la última. */
export function partes(total: Monto, sesiones: number): Monto[] {
  exigirPositivo(total);
  exigirSesiones(sesiones);
  const cada = Math.floor(total.centavos / sesiones);
  const ultima = total.centavos - cada * (sesiones - 1);
  return Array.from({ length: sesiones }, (_, i) => ({
    centavos: i === sesiones - 1 ? ultima : cada,
    moneda: total.moneda,
  }));
}

/** Suma montos de la misma moneda. Con monedas distintas, falla. */
export function sumar(primero: Monto, ...resto: Monto[]): Monto {
  exigirMonto(primero);
  let { centavos } = primero;
  for (const monto of resto) {
    exigirMonto(monto);
    if (monto.moneda !== primero.moneda) {
      throw new TypeError("No se pueden sumar monedas distintas.");
    }
    centavos += monto.centavos;
  }
  exigirCentavos(centavos);
  return { centavos, moneda: primero.moneda };
}

/**
 * Qué parte de un pago se libera con un evento. Un evento repetido, o un pago
 * que no está protegido, no libera nada.
 */
export function liberacion({
  evento,
  pago,
  yaLiberadas,
}: {
  evento: Evento;
  pago: Pago;
  /** Sesiones cuya parte ya no está retenida: liberada o devuelta. */
  yaLiberadas: readonly number[];
}): Liberacion {
  if (new Set(pago.sesiones).size !== pago.sesiones.length) {
    throw new RangeError("El pago repite una sesión.");
  }
  if (evento.tipo !== "abandono" && !pago.sesiones.includes(evento.sesion)) {
    throw new RangeError("El pago no cubre esa sesión.");
  }
  const montos = partes(pago.total, pago.sesiones.length);
  const retenidas = pago.sesiones
    .map((sesion, i) => ({ sesion, monto: montos[i] }))
    .filter(({ sesion }) => !yaLiberadas.includes(sesion));
  const libera =
    pago.estado === "protegido" || pago.estado === "parcial"
      ? retenidas.filter(
          ({ sesion }) =>
            evento.tipo === "abandono" || evento.sesion === sesion,
        )
      : [];
  if (libera.length === 0) return { partes: [], estado: pago.estado };
  return {
    partes: libera,
    estado: libera.length === retenidas.length ? "liberado" : "parcial",
  };
}

/**
 * Lo que recibe la profesional por las sesiones liberadas de un pago, en
 * bolivianos. `montoPorSesionBs` son los centavos que quedaron guardados al
 * pagar, no el ajuste de hoy.
 */
export function pagoProfesional({
  montoPorSesionBs,
  sesionesLiberadas,
}: {
  montoPorSesionBs: number;
  sesionesLiberadas: number;
}): Monto {
  exigirCentavos(montoPorSesionBs);
  exigirCentavos(sesionesLiberadas);
  const centavos = montoPorSesionBs * sesionesLiberadas;
  exigirCentavos(centavos);
  return { centavos, moneda: "BOB" };
}

/** Solo se cobra un pago recién creado: así no se cobra dos veces. */
export const puedeCobrar = (estado: EstadoPago) => estado === "creado";

const CAMBIOS: Record<EstadoPago, readonly EstadoPago[]> = {
  creado: ["protegido"],
  protegido: ["liberado", "parcial", "congelado", "devuelto"],
  // Un módulo completo se libera sesión por sesión hasta la última.
  parcial: ["parcial", "liberado", "congelado"],
  // Administración resuelve el reporte: liberar, devolver o reprogramar.
  congelado: ["protegido", "parcial", "liberado", "devuelto"],
  liberado: [],
  devuelto: [],
};

/** Devuelve el estado nuevo, o falla si el cambio no está permitido. */
export function cambiarEstado(
  desde: EstadoPago,
  hacia: EstadoPago,
): EstadoPago {
  if (!CAMBIOS[desde].includes(hacia)) {
    throw new Error(`Un pago «${desde}» no puede pasar a «${hacia}».`);
  }
  return hacia;
}

/** «100 Bs», «15.000 ARS», «99,50 Bs», «3,00 USDC». */
export function formatear(monto: Monto): string {
  exigirMonto(monto);
  const enteros = Math.floor(monto.centavos / 100);
  const decimales = monto.centavos % 100;
  const miles = String(enteros).replace(/\B(?=(\d{3})+$)/g, ".");
  // USDC siempre lleva centavos. BOB y ARS los omiten cuando son cero.
  const resto =
    monto.moneda === "USDC" || decimales
      ? `,${String(decimales).padStart(2, "0")}`
      : "";
  return `${miles}${resto} ${MONEDAS[monto.moneda]}`;
}
