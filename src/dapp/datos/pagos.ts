import { useMemo, useRef, useState } from "react";
import {
  type Alcance,
  type Moneda,
  type Monto,
  total,
} from "../../dominio/pagos";
import {
  advanceBooking,
  type Booking,
  loadAllBookings,
  moduleProgress,
} from "../bookings";
import type { TrainingModule } from "../catalog";
import { loadBalance, saveBalance } from "../profile";
import type { PayState } from "../screens/Payment";
import type { Horario } from "./agenda";
import { type BaseLocal, useLectura } from "./base";

/** Un medio que ofrece el conector. No guarda datos de tarjeta. */
export interface MedioDePago {
  id: string;
  nombre: string;
  detalle: string;
}

export interface EleccionPago {
  moneda: Moneda;
  alcance: Alcance;
  medio: string;
}

/** Cobro ya hecho cuyo horario se perdió: se usa en otro, sin cobrar de nuevo. */
export interface CreditoPago {
  clave: string;
  moduleId: string;
  sessionNumber: number;
  centavos: number;
  moneda: Moneda;
  alcance: Alcance;
}

export interface CobroLocal {
  clave: string;
  centavos: number;
  moneda: Moneda;
  estado: "hecha" | "rechazada";
}

export type ResultadoPago =
  | "listo"
  | "rechazado"
  | "a_medias"
  | "horario_perdido"
  | "sin_saldo"
  | "nada";

type Respuesta = "hecha" | "rechazada" | "corte_antes" | "corte_despues";

interface Intento {
  reservaId: string;
  clave: string;
  centavos: number;
  moneda: Moneda;
  alcance: Alcance;
  medio: string;
}

interface Retencion {
  wallet: string;
  sessionAt: string;
  venceEn: string;
}

const CLAVE_COBROS = "fsh-hub:cobros:v1";
const CLAVE_COLA = "fsh-hub:pagos-programados:v1";
const CLAVE_PRECIOS = "fsh-hub:precios:v1";
const CLAVE_INTENTOS = "fsh-hub:intentos-pago:v1";
const CLAVE_CREDITO = "fsh-hub:credito-pago:v1";
const CLAVE_RETENCIONES = "fsh-hub:retenciones:v1";
const CLAVE_RESERVAS = "fsh-hub:bookings:v2";
const ACTIVAS = new Set(["created", "funded", "approved"]);

/** Medios de la pasarela simulada, hasta elegir proveedor (P2). */
export const MEDIOS_LOCALES: readonly MedioDePago[] = [
  {
    id: "tarjeta",
    nombre: "Tarjeta de crédito o débito",
    detalle: "Visa, Mastercard y otras",
  },
  {
    id: "transferencia",
    nombre: "Transferencia bancaria",
    detalle: "Según tu país",
  },
  {
    id: "billetera",
    nombre: "Billetera local",
    detalle: "Por ejemplo, las más usadas en tu país",
  },
  {
    id: "saldo",
    nombre: "Mi saldo en Full Stack Human",
    detalle: "El saldo de tu cuenta",
  },
];

let pausa: Promise<void> | null = null;
const enVuelo = new Map<string, Promise<CobroLocal>>();

function leerJson<T>(clave: string, vacio: T): T {
  try {
    const texto = window.localStorage.getItem(clave);
    return texto ? (JSON.parse(texto) as T) : vacio;
  } catch {
    return vacio;
  }
}

function escribirJson(clave: string, valor: unknown) {
  window.localStorage.setItem(clave, JSON.stringify(valor));
}

function leerCobros() {
  return leerJson<CobroLocal[]>(CLAVE_COBROS, []);
}

function leerCola() {
  return leerJson<Respuesta[]>(CLAVE_COLA, []);
}

function leerIntentos() {
  return leerJson<Record<string, Intento>>(CLAVE_INTENTOS, {});
}

function leerRetenciones() {
  return leerJson<Retencion[]>(CLAVE_RETENCIONES, []);
}

function monedaValida(valor: unknown): valor is Moneda {
  return valor === "BOB" || valor === "ARS";
}

function leerPrecios(): Monto[] {
  return leerJson<unknown[]>(CLAVE_PRECIOS, []).flatMap((item) => {
    const precio = item as Partial<Monto>;
    return Number.isSafeInteger(precio.centavos) &&
      (precio.centavos as number) > 0 &&
      monedaValida(precio.moneda)
      ? [{ centavos: precio.centavos as number, moneda: precio.moneda }]
      : [];
  });
}

function leerCredito(): CreditoPago | null {
  const credito = leerJson<Partial<CreditoPago> | null>(CLAVE_CREDITO, null);
  if (
    !credito ||
    typeof credito.clave !== "string" ||
    typeof credito.moduleId !== "string" ||
    !Number.isSafeInteger(credito.centavos) ||
    !Number.isSafeInteger(credito.sessionNumber) ||
    !monedaValida(credito.moneda) ||
    (credito.alcance !== "sesion" && credito.alcance !== "completo")
  )
    return null;
  return credito as CreditoPago;
}

/** Precios de la versión local. Los fija la prueba; el servidor los traerá después. */
export function guardarPreciosLocales(precios: readonly Monto[]) {
  escribirJson(CLAVE_PRECIOS, precios);
}

/** La próxima operación nueva responde así. Sin nada, sale bien. */
export function programarPagoLocal(...respuestas: Respuesta[]) {
  escribirJson(CLAVE_COLA, [...leerCola(), ...respuestas]);
}

/** Deja el próximo cobro en pausa hasta llamar lo que devuelve. */
export function pausarPagoLocal() {
  let seguir = () => {};
  pausa = new Promise<void>((resolver) => {
    seguir = () => {
      pausa = null;
      resolver();
    };
  });
  return seguir;
}

export function cobrosLocales(): readonly CobroLocal[] {
  return leerCobros();
}

export function reiniciarPagosLocales() {
  pausa = null;
  enVuelo.clear();
  window.localStorage.removeItem(CLAVE_COBROS);
  window.localStorage.removeItem(CLAVE_COLA);
}

/**
 * Cobra una vez por clave. Repetir la misma clave, incluso en paralelo,
 * devuelve el mismo cobro y no mueve el dinero otra vez.
 */
export function cobrarLocal(
  datos: Omit<CobroLocal, "estado">,
): Promise<CobroLocal> {
  if (!Number.isSafeInteger(datos.centavos) || datos.centavos <= 0) {
    return Promise.reject(
      new Error("El monto debe ser un entero positivo en centavos."),
    );
  }
  const previa = leerCobros().find((c) => c.clave === datos.clave);
  if (previa?.estado === "hecha") {
    if (previa.centavos !== datos.centavos || previa.moneda !== datos.moneda) {
      return Promise.reject(new Error("La clave ya se usó en otra operación."));
    }
    return Promise.resolve(previa);
  }
  if (previa?.estado === "rechazada") {
    escribirJson(
      CLAVE_COBROS,
      leerCobros().filter((c) => c.clave !== datos.clave),
    );
  }
  const yendo = enVuelo.get(datos.clave);
  if (yendo) return yendo;
  const promesa = ejecutar(datos).finally(() => enVuelo.delete(datos.clave));
  enVuelo.set(datos.clave, promesa);
  return promesa;
}

async function ejecutar(
  datos: Omit<CobroLocal, "estado">,
): Promise<CobroLocal> {
  if (pausa) await pausa;
  const cola = leerCola();
  const respuesta = cola.shift() ?? "hecha";
  escribirJson(CLAVE_COLA, cola);
  if (respuesta === "corte_antes") throw new Error("Se cortó la conexión.");
  const cobro: CobroLocal = {
    ...datos,
    estado: respuesta === "rechazada" ? "rechazada" : "hecha",
  };
  escribirJson(CLAVE_COBROS, [
    ...leerCobros().filter((c) => c.clave !== datos.clave),
    cobro,
  ]);
  if (respuesta === "corte_despues") throw new Error("Se cortó la conexión.");
  return cobro;
}

function guardarIntento(intento: Intento) {
  escribirJson(CLAVE_INTENTOS, {
    ...leerIntentos(),
    [intento.reservaId]: intento,
  });
}

function borrarIntento(reservaId: string) {
  const intentos = leerIntentos();
  delete intentos[reservaId];
  escribirJson(CLAVE_INTENTOS, intentos);
}

function quitarReserva(id: string) {
  escribirJson(
    CLAVE_RESERVAS,
    loadAllBookings().filter((reserva) => reserva.id !== id),
  );
}

/** El horario ya no es nuestro: venció la reserva y otra persona lo tomó (P3). */
function horarioPerdido(sessionAt: Date, wallet: string) {
  const iso = sessionAt.toISOString();
  const ahora = Date.now();
  const nuestra = leerRetenciones().find(
    (r) => r.wallet === wallet && r.sessionAt === iso,
  );
  if (nuestra && Date.parse(nuestra.venceEn) > ahora) return false;
  const otro = loadAllBookings().some(
    (reserva) =>
      reserva.wallet !== wallet &&
      reserva.sessionAt === iso &&
      ACTIVAS.has(reserva.status),
  );
  const otra = leerRetenciones().some(
    (r) =>
      r.wallet !== wallet &&
      r.sessionAt === iso &&
      Date.parse(r.venceEn) > ahora,
  );
  return otro || otra;
}

function venceDe(wallet: string) {
  const propias = leerRetenciones().filter((r) => r.wallet === wallet);
  return (
    propias
      .filter((r) => Date.parse(r.venceEn) > Date.now())
      .sort((a, b) => Date.parse(b.venceEn) - Date.parse(a.venceEn))[0]
      ?.venceEn ?? null
  );
}

/** Pagar una sesión o el módulo. La pasarela real entra detrás de esta interfaz. */
export interface DatosPagos {
  precios: Monto[];
  saldo: Monto | null;
  medios: readonly MedioDePago[];
  credito: CreditoPago | null;
  /** Cuándo vence el horario guardado, o null si no hay. */
  venceEn: string | null;
  estado: PayState;
  recienPagada: string | null;
  limpiar(): void;
  pagar(
    modulo: TrainingModule,
    horario: Horario,
    eleccion: EleccionPago,
  ): Promise<ResultadoPago>;
  completar(reserva: Booking): Promise<ResultadoPago>;
  /** Usa un pago ya protegido en el horario nuevo, sin cobrar. */
  usarHorario(modulo: TrainingModule, horario: Horario): Promise<boolean>;
  recargar(monto: Monto): Promise<void>;
}

export function usePagosLocal(base: BaseLocal): DatosPagos {
  const { alCambiar, direccion, guardarReserva, reservas } = base;
  const [estado, setEstado] = useState<PayState>({ step: "idle", error: null });
  const [recienPagada, setRecienPagada] = useState<string | null>(null);
  const enCurso = useRef<Promise<ResultadoPago> | null>(null);
  const precios = useLectura(base, () => leerPrecios());
  const saldo = useMemo(() => {
    void base.version;
    return loadBalance(direccion);
  }, [base.version, direccion]);
  const credito = useLectura(base, () =>
    direccion ? leerCredito() : null,
  );
  const venceEn = useLectura(base, () => (direccion ? venceDe(direccion) : null));

  function descontar(monto: Monto) {
    const actual = loadBalance(direccion);
    if (!actual || actual.moneda !== monto.moneda) return;
    saveBalance(direccion, {
      centavos: Math.max(0, actual.centavos - monto.centavos),
      moneda: actual.moneda,
    });
    alCambiar();
  }

  async function cerrar(
    reserva: Booking,
    intento: Intento,
    cobro: CobroLocal,
    horario: Horario,
    descuenta: boolean,
  ): Promise<ResultadoPago> {
    if (cobro.estado !== "hecha") {
      quitarReserva(reserva.id);
      borrarIntento(reserva.id);
      alCambiar();
      setEstado({ step: "rechazado", error: null });
      return "rechazado";
    }
    if (horarioPerdido(horario.sessionAt, direccion)) {
      quitarReserva(reserva.id);
      escribirJson(CLAVE_CREDITO, {
        clave: intento.clave,
        moduleId: reserva.moduleId,
        sessionNumber: reserva.sessionNumber,
        centavos: intento.centavos,
        moneda: intento.moneda,
        alcance: intento.alcance,
      } satisfies CreditoPago);
      alCambiar();
      setEstado({ step: "horario_perdido", error: null });
      return "horario_perdido";
    }
    if (descuenta) descontar({ centavos: intento.centavos, moneda: intento.moneda });
    const pagada = advanceBooking(
      {
        ...reserva,
        amount: intento.centavos / 100,
        moneda: intento.moneda,
        alcance: intento.alcance,
      },
      cobro.clave,
    );
    guardarReserva(pagada);
    window.localStorage.removeItem(CLAVE_CREDITO);
    setEstado({ step: "listo", error: null });
    setRecienPagada(pagada.id);
    return "listo";
  }

  return {
    precios,
    saldo,
    medios: MEDIOS_LOCALES,
    credito,
    venceEn,
    estado,
    recienPagada,
    limpiar: () => setEstado({ step: "idle", error: null }),
    async pagar(modulo, horario, eleccion) {
      if (enCurso.current) return enCurso.current;
      const trabajo = (async (): Promise<ResultadoPago> => {
        if (!direccion) return "nada";
        const precio = precios.find((p) => p.moneda === eleccion.moneda);
        if (!precio) return "nada";
        const monto = total({
          precio,
          sesiones: modulo.sessions,
          alcance: eleccion.alcance,
        });
        const saldoActual = loadBalance(direccion);
        if (
          eleccion.medio === "saldo" &&
          (!saldoActual ||
            saldoActual.moneda !== monto.moneda ||
            saldoActual.centavos < monto.centavos)
        ) {
          return "sin_saldo";
        }
        const numero = moduleProgress(reservas, modulo.id).nextSessionNumber;
        const existente = reservas.find(
          (reserva) =>
            reserva.moduleId === modulo.id && reserva.status === "created",
        );
        const id = existente?.id ?? `pago-${modulo.id}-s${numero}`;
        const guardado = leerIntentos()[id];
        const clave = guardado?.clave ?? `pago-${id}`;
        const intento: Intento = {
          reservaId: id,
          clave,
          centavos: monto.centavos,
          moneda: monto.moneda,
          alcance: eleccion.alcance,
          medio: eleccion.medio,
        };
        const reserva: Booking = existente ?? {
          id,
          moduleId: modulo.id,
          sessionNumber: numero,
          wallet: direccion,
          contractId: id,
          engagementId: id,
          amount: monto.centavos / 100,
          moneda: monto.moneda,
          alcance: eleccion.alcance,
          sessionAt: horario.sessionAt.toISOString(),
          timezone: horario.timezone,
          status: "created",
          txHashes: {},
          createdAt: new Date().toISOString(),
        };
        setEstado({ step: "procesando", error: null });
        guardarIntento(intento);
        if (!existente) guardarReserva(reserva);
        const yaCobrado = leerCobros().some(
          (c) => c.clave === clave && c.estado === "hecha",
        );
        try {
          const cobro = await cobrarLocal({
            clave,
            centavos: monto.centavos,
            moneda: monto.moneda,
          });
          return await cerrar(
            reserva,
            intento,
            cobro,
            horario,
            !yaCobrado && eleccion.medio === "saldo",
          );
        } catch {
          setEstado({ step: "a_medias", error: null });
          return "a_medias";
        }
      })().finally(() => {
        enCurso.current = null;
      });
      enCurso.current = trabajo;
      return trabajo;
    },
    async completar(reserva) {
      const intento = leerIntentos()[reserva.id];
      if (!intento || !direccion) return "nada";
      const horario: Horario = {
        moduleId: reserva.moduleId,
        sessionAt: new Date(reserva.sessionAt),
        timezone: reserva.timezone,
      };
      setEstado({ step: "procesando", error: null });
      const yaCobrado = leerCobros().some(
        (c) => c.clave === intento.clave && c.estado === "hecha",
      );
      try {
        const cobro = await cobrarLocal({
          clave: intento.clave,
          centavos: intento.centavos,
          moneda: intento.moneda,
        });
        return await cerrar(
          reserva,
          intento,
          cobro,
          horario,
          !yaCobrado && intento.medio === "saldo",
        );
      } catch {
        setEstado({ step: "a_medias", error: null });
        return "a_medias";
      }
    },
    async usarHorario(modulo, horario) {
      const pendiente = leerCredito();
      if (!pendiente || pendiente.moduleId !== modulo.id || !direccion)
        return false;
      if (horarioPerdido(horario.sessionAt, direccion)) {
        setEstado({ step: "horario_perdido", error: null });
        return false;
      }
      const reserva: Booking = {
        id: `pago-${modulo.id}-s${pendiente.sessionNumber}`,
        moduleId: modulo.id,
        sessionNumber: pendiente.sessionNumber,
        wallet: direccion,
        contractId: `pago-${modulo.id}-s${pendiente.sessionNumber}`,
        engagementId: pendiente.clave,
        amount: pendiente.centavos / 100,
        moneda: pendiente.moneda,
        alcance: pendiente.alcance,
        sessionAt: horario.sessionAt.toISOString(),
        timezone: horario.timezone,
        status: "created",
        txHashes: {},
        createdAt: new Date().toISOString(),
      };
      guardarReserva(advanceBooking(reserva, pendiente.clave));
      window.localStorage.removeItem(CLAVE_CREDITO);
      setEstado({ step: "listo", error: null });
      setRecienPagada(reserva.id);
      alCambiar();
      return true;
    },
    async recargar(monto) {
      if (!direccion) return;
      const actual = loadBalance(direccion);
      saveBalance(
        direccion,
        actual?.moneda === monto.moneda
          ? {
              centavos: actual.centavos + monto.centavos,
              moneda: monto.moneda,
            }
          : monto,
      );
      alCambiar();
    },
  };
}
