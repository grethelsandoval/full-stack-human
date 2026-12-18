/**
 * Administración fija el precio de cada moneda y lo que cobra la profesional.
 * El texto que escriben («100», «100,50», «100.5») se convierte a centavos
 * solo aquí: 100 Bs quedan guardados como 10000.
 */
import { formatear, type Moneda } from "../src/dominio/pagos.ts";
import { conflicto, noValido } from "./comun/errores.ts";
import { registrarCambio } from "./comun/historial.ts";
import type { Contexto, Identidad } from "./comun/tipos.ts";

type Quien = Contexto & { identidad: Identidad };

const MONEDAS = ["BOB", "ARS"] as const;

export interface MonedaVista {
  moneda: Moneda;
  /** Centavos. Null si todavía no hay precio. */
  centavos: number | null;
  activa: boolean;
  actualizadoEn: string | null;
}

export interface ProfesionalVista {
  centavos: number | null;
  actualizadoEn: string | null;
}

export interface ComisionVista {
  /** Porcentaje de 0 inclusive a 100 exclusivo. Null si todavía no se fijó. */
  porcentaje: number | null;
  actualizadoEn: string | null;
}

export interface VistaPrecios {
  monedas: MonedaVista[];
  /** USDC va aparte: la lista de BOB y ARS no cambia. */
  usdc: MonedaVista;
  comision: ComisionVista;
  profesional: ProfesionalVista;
}

interface FilaPrecio {
  moneda: Moneda;
  monto: number | null;
  activa: boolean;
  actualizado_en: Date | string | null;
}

interface FilaAjuste {
  pago_profesional_bs: number | null;
  actualizado_en: Date | string | null;
}

interface VistoMoneda {
  centavos: number | null;
  activa: boolean;
  actualizadoEn: string | null;
}

interface VistoProfesional {
  centavos: number | null;
  actualizadoEn: string | null;
}

/** Único paso de un monto escrito a centavos enteros. */
export function aCentavos(texto: string): number {
  const limpio = texto.trim();
  if (limpio === "") throw noValido("Escribe un monto.");
  if (!/^\d+([.,]\d{1,2})?$/.test(limpio)) {
    throw noValido("Escribe solo números mayores que cero.");
  }
  const [enteros, decimales = ""] = limpio.replace(",", ".").split(".");
  if (enteros.length > 13) {
    throw noValido("Escribe solo números mayores que cero.");
  }
  const centavos = Number(enteros) * 100 + Number(decimales.padEnd(2, "0"));
  if (!Number.isSafeInteger(centavos) || centavos <= 0) {
    throw noValido(
      centavos === 0
        ? "El monto debe ser mayor que cero."
        : "Escribe solo números mayores que cero.",
    );
  }
  return centavos;
}

function objeto(datos: unknown): Record<string, unknown> {
  if (typeof datos !== "object" || datos === null || Array.isArray(datos)) {
    return {};
  }
  return datos as Record<string, unknown>;
}

function exigirMoneda(valor: string): Moneda {
  if (valor !== "BOB" && valor !== "ARS" && valor !== "USDC") {
    throw noValido("Elige bolivianos o pesos argentinos.");
  }
  return valor;
}

/** Null si falta. Fuera de rango también es null: no es una comisión guardable. */
function comisionDe(valor: string | number | null | undefined) {
  if (valor === null || valor === undefined) return null;
  const n = typeof valor === "number" ? valor : Number(valor);
  if (!Number.isFinite(n) || n < 0 || n >= 100) return null;
  return n;
}

function aFecha(valor: Date | string | null | undefined): Date | null {
  if (valor == null) return null;
  const fecha = valor instanceof Date ? valor : new Date(valor);
  return Number.isNaN(fecha.getTime()) ? null : fecha;
}

function iso(valor: Date | string | null | undefined): string | null {
  return aFecha(valor)?.toISOString() ?? null;
}

function mismaFecha(guardada: Date | string | null, vista: string | null) {
  const fecha = aFecha(guardada);
  if (fecha === null || vista === null) return fecha === null && vista === null;
  const otra = new Date(vista);
  return !Number.isNaN(otra.getTime()) && fecha.getTime() === otra.getTime();
}

function textoPrecio(centavos: number | null, moneda: Moneda) {
  return centavos === null ? "Sin precio" : formatear({ centavos, moneda });
}

function textoProfesional(centavos: number | null) {
  return centavos === null
    ? "Por definir"
    : formatear({ centavos, moneda: "BOB" });
}

function aMoneda(moneda: Moneda, fila?: FilaPrecio): MonedaVista {
  return {
    moneda,
    centavos: fila?.monto ?? null,
    activa: fila?.activa ?? false,
    actualizadoEn: iso(fila?.actualizado_en),
  };
}

function leerTexto(cuerpo: unknown) {
  const texto = objeto(cuerpo).texto;
  if (typeof texto !== "string") throw noValido("Escribe un monto.");
  return texto;
}

function leerMarca(valor: unknown, aviso: string): string | null {
  if (valor === null) return null;
  if (typeof valor !== "string" || Number.isNaN(new Date(valor).getTime())) {
    throw noValido(aviso);
  }
  return valor;
}

function leerCentavosVistos(valor: unknown, aviso: string): number | null {
  if (valor === null) return null;
  if (typeof valor !== "number" || !Number.isSafeInteger(valor) || valor <= 0) {
    throw noValido(aviso);
  }
  return valor;
}

const AVISO_PRECIO = "No pudimos leer el precio que veías.";
const AVISO_MONTO = "No pudimos leer el monto que veías.";

function leerVistoMoneda(cuerpo: unknown): VistoMoneda {
  const visto = objeto(objeto(cuerpo).visto);
  if (typeof visto.activa !== "boolean") throw noValido(AVISO_PRECIO);
  return {
    centavos: leerCentavosVistos(visto.centavos, AVISO_PRECIO),
    activa: visto.activa,
    actualizadoEn: leerMarca(visto.actualizadoEn, AVISO_PRECIO),
  };
}

function leerVistoProfesional(cuerpo: unknown): VistoProfesional {
  const visto = objeto(objeto(cuerpo).visto);
  return {
    centavos: leerCentavosVistos(visto.centavos, AVISO_MONTO),
    actualizadoEn: leerMarca(visto.actualizadoEn, AVISO_MONTO),
  };
}

function coincideMoneda(fila: FilaPrecio | undefined, visto: VistoMoneda) {
  if (!fila) {
    return (
      visto.centavos === null &&
      visto.activa === false &&
      visto.actualizadoEn === null
    );
  }
  return (
    fila.monto === visto.centavos &&
    fila.activa === visto.activa &&
    mismaFecha(fila.actualizado_en, visto.actualizadoEn)
  );
}

function coincideProfesional(
  fila: FilaAjuste | undefined,
  visto: VistoProfesional,
) {
  if (!fila) {
    return visto.centavos === null && visto.actualizadoEn === null;
  }
  return (
    fila.pago_profesional_bs === visto.centavos &&
    mismaFecha(fila.actualizado_en, visto.actualizadoEn)
  );
}

/** BOB y ARS en la lista de siempre. USDC y la comisión van al lado. */
export async function ver({ db }: Quien): Promise<VistaPrecios> {
  const filas = await db.consultar<FilaPrecio>(
    "select moneda, monto, activa, actualizado_en from precios",
  );
  const porMoneda = new Map(filas.map((fila) => [fila.moneda, fila]));
  const [ajuste] = await db.consultar<
    FilaAjuste & { comision_usdc_pct: string | number | null }
  >(
    `select pago_profesional_bs, comision_usdc_pct, actualizado_en
     from ajustes where id = true`,
  );
  return {
    monedas: MONEDAS.map((moneda) => aMoneda(moneda, porMoneda.get(moneda))),
    usdc: aMoneda("USDC", porMoneda.get("USDC")),
    comision: {
      porcentaje: comisionDe(ajuste?.comision_usdc_pct),
      actualizadoEn: iso(ajuste?.actualizado_en),
    },
    profesional: {
      centavos: ajuste?.pago_profesional_bs ?? null,
      actualizadoEn: iso(ajuste?.actualizado_en),
    },
  };
}

/** Cambia el precio de una moneda. No toca la otra, ni si está activa, ni lo ya pagado. */
export async function cambiarPrecio(
  { db, reloj, identidad }: Quien,
  monedaTexto: string,
  cuerpo: unknown,
): Promise<MonedaVista> {
  const moneda = exigirMoneda(monedaTexto);
  const centavos = aCentavos(leerTexto(cuerpo));
  const visto = leerVistoMoneda(cuerpo);
  const ahora = reloj();
  return db.transaccion(async (tx) => {
    const [fila] = await tx.consultar<FilaPrecio>(
      `select moneda, monto, activa, actualizado_en
       from precios where moneda = $1 for update`,
      [moneda],
    );
    if (!coincideMoneda(fila, visto)) {
      throw conflicto(
        `Otra persona ya lo cambió. Ahora: ${textoPrecio(fila?.monto ?? null, moneda)}.`,
      );
    }
    const activa = fila?.activa ?? false;
    const antes = { centavos: fila?.monto ?? null, activa };
    const despues = { centavos, activa };
    const [guardada] = fila
      ? await tx.consultar<FilaPrecio>(
          `update precios set monto = $2, actualizado_en = $3
           where moneda = $1
           returning moneda, monto, activa, actualizado_en`,
          [moneda, centavos, ahora],
        )
      : await tx.consultar<FilaPrecio>(
          `insert into precios (moneda, monto, activa, actualizado_en)
           values ($1, $2, false, $3)
           on conflict (moneda) do nothing
           returning moneda, monto, activa, actualizado_en`,
          [moneda, centavos, ahora],
        );
    if (!guardada) {
      const [ganador] = await tx.consultar<FilaPrecio>(
        `select moneda, monto, activa, actualizado_en from precios where moneda = $1`,
        [moneda],
      );
      throw conflicto(
        `Otra persona ya lo cambió. Ahora: ${textoPrecio(ganador?.monto ?? null, moneda)}.`,
      );
    }
    await registrarCambio(tx, {
      quien: identidad.id,
      rol: identidad.rol,
      accion: "precio.cambiar",
      objeto: `precios/${moneda}`,
      antes,
      despues,
      en: ahora,
    });
    return aMoneda(moneda, guardada);
  });
}

/** Enciende o apaga una moneda. Sin precio no se puede encender. */
export async function cambiarActiva(
  { db, reloj, identidad }: Quien,
  monedaTexto: string,
  cuerpo: unknown,
): Promise<MonedaVista> {
  const moneda = exigirMoneda(monedaTexto);
  const quiere = objeto(cuerpo).activa;
  if (typeof quiere !== "boolean") {
    throw noValido("Revisa los datos e inténtalo otra vez.");
  }
  const visto = leerVistoMoneda(cuerpo);
  const ahora = reloj();
  return db.transaccion(async (tx) => {
    const [fila] = await tx.consultar<FilaPrecio>(
      `select moneda, monto, activa, actualizado_en
       from precios where moneda = $1 for update`,
      [moneda],
    );
    if (!coincideMoneda(fila, visto)) {
      throw conflicto(
        `Otra persona ya lo cambió. Ahora: ${textoPrecio(fila?.monto ?? null, moneda)}.`,
      );
    }
    if ((fila?.activa ?? false) === quiere) return aMoneda(moneda, fila);
    if (quiere && fila?.monto == null) {
      throw noValido("Ponle un precio antes de activarla.");
    }
    const [guardada] = await tx.consultar<FilaPrecio>(
      `update precios set activa = $2, actualizado_en = $3
       where moneda = $1
       returning moneda, monto, activa, actualizado_en`,
      [moneda, quiere, ahora],
    );
    await registrarCambio(tx, {
      quien: identidad.id,
      rol: identidad.rol,
      accion: quiere ? "precio.activar" : "precio.desactivar",
      objeto: `precios/${moneda}`,
      antes: { centavos: fila?.monto ?? null, activa: fila?.activa ?? false },
      despues: { centavos: guardada.monto, activa: guardada.activa },
      en: ahora,
    });
    return aMoneda(moneda, guardada);
  });
}

/** Lo que recibe la profesional por sesión, en centavos de bolivianos. */
export async function cambiarProfesional(
  { db, reloj, identidad }: Quien,
  cuerpo: unknown,
): Promise<ProfesionalVista> {
  const centavos = aCentavos(leerTexto(cuerpo));
  const visto = leerVistoProfesional(cuerpo);
  const ahora = reloj();
  return db.transaccion(async (tx) => {
    const [fila] = await tx.consultar<FilaAjuste>(
      `select pago_profesional_bs, actualizado_en
       from ajustes where id = true for update`,
    );
    if (!coincideProfesional(fila, visto)) {
      throw conflicto(
        `Otra persona ya lo cambió. Ahora: ${textoProfesional(fila?.pago_profesional_bs ?? null)}.`,
      );
    }
    const [guardada] = fila
      ? await tx.consultar<FilaAjuste>(
          `update ajustes set pago_profesional_bs = $1, actualizado_en = $2
           where id = true
           returning pago_profesional_bs, actualizado_en`,
          [centavos, ahora],
        )
      : await tx.consultar<FilaAjuste>(
          `insert into ajustes (id, pago_profesional_bs, actualizado_en)
           values (true, $1, $2)
           on conflict (id) do nothing
           returning pago_profesional_bs, actualizado_en`,
          [centavos, ahora],
        );
    if (!guardada) {
      const [ganador] = await tx.consultar<FilaAjuste>(
        "select pago_profesional_bs, actualizado_en from ajustes where id = true",
      );
      throw conflicto(
        `Otra persona ya lo cambió. Ahora: ${textoProfesional(ganador?.pago_profesional_bs ?? null)}.`,
      );
    }
    await registrarCambio(tx, {
      quien: identidad.id,
      rol: identidad.rol,
      accion: "pago_profesional.cambiar",
      objeto: "ajustes/pago_profesional_bs",
      antes: { centavos: fila?.pago_profesional_bs ?? null },
      despues: { centavos },
      en: ahora,
    });
    return {
      centavos: guardada.pago_profesional_bs,
      actualizadoEn: iso(guardada.actualizado_en),
    };
  });
}

const AVISO_COMISION = "La comisión va de 0 a menos de 100.";
const AVISO_VISTO_COMISION = "No pudimos leer la comisión que veías.";

interface VistoComision {
  porcentaje: number | null;
  actualizadoEn: string | null;
}

function aPorcentaje(texto: string): number {
  const limpio = texto.trim().replace(",", ".");
  if (!/^\d+(\.\d{1,4})?$/.test(limpio)) throw noValido(AVISO_COMISION);
  const valor = Number(limpio);
  if (!Number.isFinite(valor) || valor < 0 || valor >= 100) {
    throw noValido(AVISO_COMISION);
  }
  return valor;
}

function leerPorcentajeVisto(valor: unknown): number | null {
  if (valor === null) return null;
  if (
    typeof valor !== "number" ||
    !Number.isFinite(valor) ||
    valor < 0 ||
    valor >= 100
  ) {
    throw noValido(AVISO_VISTO_COMISION);
  }
  return valor;
}

function leerVistoComision(cuerpo: unknown): VistoComision {
  const visto = objeto(objeto(cuerpo).visto);
  return {
    porcentaje: leerPorcentajeVisto(visto.porcentaje),
    actualizadoEn: leerMarca(visto.actualizadoEn, AVISO_VISTO_COMISION),
  };
}

function coincideComision(
  fila: { comision_usdc_pct: string | number | null; actualizado_en: Date | string | null } | undefined,
  visto: VistoComision,
) {
  if (!fila) {
    return visto.porcentaje === null && visto.actualizadoEn === null;
  }
  return (
    comisionDe(fila.comision_usdc_pct) === visto.porcentaje &&
    mismaFecha(fila.actualizado_en, visto.actualizadoEn)
  );
}

function textoComision(valor: number | null) {
  return valor === null ? "Sin comisión" : `${String(valor).replace(".", ",")} %`;
}

/** Porcentaje de la plataforma en USDC. No toca el monto en bolivianos. */
export async function cambiarComision(
  { db, reloj, identidad }: Quien,
  cuerpo: unknown,
): Promise<ComisionVista> {
  const porcentaje = aPorcentaje(leerTexto(cuerpo));
  const visto = leerVistoComision(cuerpo);
  const ahora = reloj();
  return db.transaccion(async (tx) => {
    const [fila] = await tx.consultar<{
      comision_usdc_pct: string | number | null;
      actualizado_en: Date | string | null;
    }>(
      `select comision_usdc_pct, actualizado_en
       from ajustes where id = true for update`,
    );
    if (!coincideComision(fila, visto)) {
      throw conflicto(
        `Otra persona ya lo cambió. Ahora: ${textoComision(comisionDe(fila?.comision_usdc_pct))}.`,
      );
    }
    const [guardada] = fila
      ? await tx.consultar<{
          comision_usdc_pct: string | number | null;
          actualizado_en: Date | string | null;
        }>(
          `update ajustes set comision_usdc_pct = $1, actualizado_en = $2
           where id = true
           returning comision_usdc_pct, actualizado_en`,
          [porcentaje, ahora],
        )
      : await tx.consultar<{
          comision_usdc_pct: string | number | null;
          actualizado_en: Date | string | null;
        }>(
          `insert into ajustes (id, comision_usdc_pct, actualizado_en)
           values (true, $1, $2)
           on conflict (id) do nothing
           returning comision_usdc_pct, actualizado_en`,
          [porcentaje, ahora],
        );
    if (!guardada) {
      const [ganador] = await tx.consultar<{
        comision_usdc_pct: string | number | null;
      }>("select comision_usdc_pct from ajustes where id = true");
      throw conflicto(
        `Otra persona ya lo cambió. Ahora: ${textoComision(comisionDe(ganador?.comision_usdc_pct))}.`,
      );
    }
    await registrarCambio(tx, {
      quien: identidad.id,
      rol: identidad.rol,
      accion: "comision_usdc.cambiar",
      objeto: "ajustes/comision_usdc_pct",
      antes: { porcentaje: comisionDe(fila?.comision_usdc_pct) },
      despues: { porcentaje },
      en: ahora,
    });
    return {
      porcentaje: comisionDe(guardada.comision_usdc_pct),
      actualizadoEn: iso(guardada.actualizado_en),
    };
  });
}
