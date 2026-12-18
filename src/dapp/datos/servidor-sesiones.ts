/**
 * Agenda, pagos, sesiones y casos contra el servidor. Misma interfaz que el
 * modo local. La hora de los botones sale de la cabecera `x-ahora`.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Alcance, Moneda, Monto } from "../../dominio/pagos";
import { ErrorHttp } from "../../cliente/http";
import { clientePollar } from "../../cliente/sesion";
import type { Booking, BookingStatus } from "../bookings";
import type { PayState } from "../screens/Payment";
import type { ConfirmState } from "../screens/Session";
import { browserTimezone, situacionCambio } from "../scheduling";
import {
  HorarioOcupado,
  type DatosAgenda,
  type Disponibilidad,
  type Horario,
} from "./agenda";
import type { Caso, DatosCasos, MotivoCaso, Reporte } from "./casos";
import type {
  CreditoPago,
  DatosPagos,
  EleccionPago,
  MedioDePago,
  ResultadoPago,
} from "./pagos";
import type { DatosSesiones } from "./sesiones";

const ZONA = "America/La_Paz";
const OCIOSO: ConfirmState = { step: "idle", error: null };
const PAGO_QUIETO: PayState = { step: "idle", error: null };
const COBRADO = new Set(["protegido", "parcial", "congelado", "liberado"]);
const EN_AGENDA = new Set([
  "reservada",
  "iniciada",
  "no_iniciada",
  "confirmada",
  "sin_respuesta",
  "falta",
  "perdida",
]);
const REPONER_MS = 48 * 3_600_000;
const CONSULTA_PAGO_MS = 3_000;
const ESPERA_PAGO_MS = 2 * 60_000;

function esperar(ms: number) {
  return new Promise<void>((resolver) => {
    setTimeout(resolver, ms);
  });
}

/** Medios del conector simulado, sin saldo: con servidor no hay billetera (P2). */
const MEDIOS: readonly MedioDePago[] = [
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
];

/** Una sesión tal como la devuelve `GET /api/mis-sesiones`. */
export interface SesionApi {
  id: string;
  moduloId: string;
  iniciaEn: string;
  numero: number;
  estado: string;
  puedeConfirmar: boolean;
  retenidaHasta?: string | null;
  reponerHasta?: string | null;
  reprogramar?:
    | { puede: true; cuentaComoFalta: boolean }
    | { puede: false; motivo: string };
}

/** Un pago tal como lo devuelve `GET /api/pagos`. */
export interface PagoApi {
  id: string;
  estado: string;
  alcance: Alcance;
  moneda: string;
  monto: number;
  sesionId: string | null;
  creadoEn: string;
}

interface ResultadoApi {
  pago: PagoApi;
  sesion: { id: string; estado: string } | null;
  elegirOtra: boolean;
  mensaje?: string;
  /** Transacción que firma el builder cuando el pago en USDC quedó creado. */
  firmar?: { xdr: string };
}

interface HorariosApi {
  zonaProfesional: string;
  horarios: string[];
}

interface CasoApi {
  id: string;
  sesionId: string;
  motivo: MotivoCaso;
  comentario: string | null;
  estado: string;
  abiertoEn: string;
  decision: "liberar" | "devolver" | "reprogramar" | null;
  motivoDecision: string | null;
  decididoEn: string | null;
}

interface Cliente {
  pedir<T = unknown>(
    metodo: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
    ruta: string,
    cuerpo?: unknown,
  ): Promise<T>;
}

export interface OperacionesServidor {
  http: Cliente;
  cuenta: string;
  reservas: Booking[];
  precios: Monto[];
  /** Vuelve a leer la cuenta. No borra lo que ya se muestra. */
  recargar: () => void;
}

/** Hasta cuándo sigue retenido cada horario, para `venceEn`. */
const vencimientos = new Map<string, string>();
/**
 * Horarios ya leídos, para que el calendario nazca en la semana correcta.
 * La pantalla fija la semana en el primer render y no vuelve atrás si llega vacío.
 */
const horariosListos = new Map<string, Disponibilidad>();

let marca: number | null = null;
let baseLocal = 0;
let instantanea: number | null = null;
const oyen = new Set<() => void>();

/** Anota la hora que mandó el servidor. Sin cabecera, no cambia nada. */
export function anotarHoraServidor(valor: string | null) {
  if (!valor) return;
  const ms = Date.parse(valor);
  if (Number.isNaN(ms)) return;
  marca = ms;
  baseLocal = Date.now();
  if (instantanea === ms) return;
  instantanea = ms;
  for (const avisar of oyen) avisar();
}

/** Hora del servidor, adelantada con el reloj local desde la última respuesta. */
export function horaServidor(): Date | null {
  if (marca === null) return null;
  return new Date(marca + (Date.now() - baseLocal));
}

/** La última hora anunciada, o null si todavía no llegó ninguna respuesta. */
export function useHoraServidor(): number | null {
  return useSyncExternalStore(
    (avisar) => {
      oyen.add(avisar);
      return () => oyen.delete(avisar);
    },
    () => instantanea,
    () => null,
  );
}

/** Las pruebas no se quedan con la hora de la anterior. */
export function reiniciarHoraServidor() {
  marca = null;
  baseLocal = 0;
  instantanea = null;
  vencimientos.clear();
  horariosListos.clear();
  for (const avisar of oyen) avisar();
}

async function leerHorarios(pedir: Cliente["pedir"], moduloId: string) {
  const cuerpo = await pedir<HorariosApi>(
    "GET",
    `/api/modulos/${encodeURIComponent(moduloId)}/horarios`,
  );
  const datos: Disponibilidad = {
    horarios: fechasDe(cuerpo.horarios ?? []),
    zonaProfesional: cuerpo.zonaProfesional || ZONA,
  };
  horariosListos.set(moduloId, datos);
  return datos;
}

/** Antes de pintar la agenda, para que el primer render ya tenga los horarios. */
export async function precargarHorarios(http: Cliente, modulos: readonly string[]) {
  await Promise.all(
    modulos.map(async (moduloId) => {
      try {
        await leerHorarios(http.pedir.bind(http), moduloId);
      } catch {
        horariosListos.delete(moduloId);
      }
    }),
  );
}

function zonaDeQuien() {
  try {
    return browserTimezone() || ZONA;
  } catch {
    return ZONA;
  }
}

function monedaDe(valor: string): Moneda | undefined {
  return valor === "BOB" || valor === "ARS" || valor === "USDC" ? valor : undefined;
}

function esCorte(error: unknown) {
  return error instanceof ErrorHttp && (error.estado === 0 || error.estado >= 500);
}

function pagoDe(pagos: PagoApi[], sesionId: string) {
  return pagos.find((pago) => pago.sesionId === sesionId && pago.estado !== "devuelto");
}

function estadoDe(sesion: SesionApi, pago: PagoApi | undefined): BookingStatus | null {
  if (pago?.estado === "congelado") return "disputed";
  // Una retención sin pago todavía no es un pago a medias: solo lo es si el
  // cobro ya se creó y se cortó.
  if (sesion.estado === "retenida") return pago?.estado === "creado" ? "created" : null;
  if (
    sesion.estado === "confirmada" ||
    sesion.estado === "sin_respuesta" ||
    sesion.estado === "perdida" ||
    sesion.estado === "cancelada"
  ) {
    return "released";
  }
  if (sesion.estado === "falta") {
    const hasta = sesion.reponerHasta ? Date.parse(sesion.reponerHasta) : 0;
    const ahora = horaServidor()?.getTime() ?? Date.now();
    return hasta > ahora ? "funded" : "released";
  }
  return "funded";
}

/** Sesiones del servidor, en la forma que ya leen las pantallas. */
export function reservasDe(
  cuenta: string,
  sesiones: SesionApi[],
  pagos: PagoApi[] = [],
): Booking[] {
  const zona = zonaDeQuien();
  return sesiones.flatMap((sesion) => {
    const pago = pagoDe(pagos, sesion.id);
    if (sesion.estado === "retenida" && sesion.retenidaHasta) {
      vencimientos.set(sesion.id, sesion.retenidaHasta);
    }
    const status = estadoDe(sesion, pago);
    if (!status) return [];
    let absences: number | undefined;
    let studentAbsentAt: string | undefined;
    if (sesion.estado === "falta" || sesion.estado === "perdida") {
      const inicio = Date.parse(sesion.iniciaEn);
      const hasta = sesion.reponerHasta ? Date.parse(sesion.reponerHasta) : NaN;
      const falta = Number.isNaN(hasta) ? inicio : Math.max(inicio, hasta - REPONER_MS);
      studentAbsentAt = new Date(falta).toISOString();
      absences = 1;
    }
    if (
      sesion.reprogramar &&
      !sesion.reprogramar.puede &&
      sesion.reprogramar.motivo === "oportunidad_usada"
    ) {
      absences = Math.max(absences ?? 0, 1);
    }
    const moneda = pago ? monedaDe(pago.moneda) : undefined;
    return {
      id: sesion.id,
      moduleId: sesion.moduloId,
      sessionNumber: sesion.numero,
      wallet: cuenta,
      contractId: sesion.id,
      engagementId: sesion.id,
      amount: pago ? pago.monto / 100 : 0,
      ...(moneda ? { moneda } : {}),
      ...(pago ? { alcance: pago.alcance } : {}),
      sessionAt: sesion.iniciaEn,
      timezone: zona,
      status,
      txHashes: {},
      createdAt: pago?.creadoEn ?? sesion.iniciaEn,
      psychologistMarkedAt:
        sesion.estado === "iniciada" || sesion.puedeConfirmar
          ? sesion.iniciaEn
          : undefined,
      studentAbsentAt,
      absences,
      autoReleasedAt: sesion.estado === "sin_respuesta" ? sesion.iniciaEn : undefined,
    };
  });
}

function casoDe(api: CasoApi, cuenta: string): Caso {
  const estado =
    api.estado === "cerrado"
      ? "resuelto"
      : api.estado === "en_revision"
        ? "en_revision"
        : "recibido";
  const decision =
    api.decision && api.motivoDecision && api.decididoEn
      ? {
          tipo: api.decision,
          motivo: api.motivoDecision,
          decididoEn: api.decididoEn,
        }
      : undefined;
  return {
    id: api.id,
    cuenta,
    reservaId: api.sesionId,
    motivo: api.motivo,
    ...(api.comentario ? { comentario: api.comentario } : {}),
    estado,
    creadoEn: api.abiertoEn,
    ...(decision ? { decision } : {}),
  };
}

function fechasDe(valor: string[]) {
  return valor.flatMap((iso) => {
    const fecha = new Date(iso);
    return Number.isNaN(fecha.getTime()) ? [] : [fecha];
  });
}

/**
 * Reserva, paga, confirma y reporta. Una sola vez por cuenta: los cuatro
 * objetos comparten la lista y no se mezclan con el modo local.
 */
export function useOperacionesServidor({
  http,
  cuenta,
  reservas,
  precios,
  recargar,
}: OperacionesServidor): {
  agenda: DatosAgenda;
  pagos: DatosPagos;
  sesiones: DatosSesiones;
  casos: DatosCasos;
} {
  const firma = reservas
    .map((reserva) =>
      [reserva.id, reserva.sessionAt, reserva.status, reserva.amount, reserva.absences ?? 0].join(":"),
    )
    .join("|");
  const [vista, setVista] = useState(firma);
  const [lista, setLista] = useState(reservas);
  const [cuentaVista, setCuentaVista] = useState(cuenta);
  const [horario, setHorario] = useState<Horario | null>(null);
  const [estadoPago, setEstadoPago] = useState(PAGO_QUIETO);
  const [recienPagada, setRecienPagada] = useState<string | null>(null);
  const [credito, setCredito] = useState<CreditoPago | null>(null);
  const [enPausa, setEnPausa] = useState(false);
  const [confirmacion, setConfirmacion] = useState(OCIOSO);
  const [casos, setCasos] = useState<Caso[]>([]);
  const [, setTick] = useState(0);

  const enVuelo = useRef(new Set<string>());
  const generacion = useRef(0);
  const retenida = useRef<string | null>(null);
  const cobro = useRef<Promise<ResultadoPago> | null>(null);
  const cuentaAnterior = useRef(cuenta);

  useEffect(() => {
    if (cuentaAnterior.current === cuenta) return;
    cuentaAnterior.current = cuenta;
    retenida.current = null;
    cobro.current = null;
    enVuelo.current.clear();
    generacion.current += 1;
  }, [cuenta]);

  if (cuenta !== cuentaVista) {
    setCuentaVista(cuenta);
    setLista(reservas);
    setVista(firma);
    setHorario(null);
    setEstadoPago(PAGO_QUIETO);
    setRecienPagada(null);
    setCredito(null);
    setEnPausa(false);
    setConfirmacion(OCIOSO);
    setCasos([]);
  } else if (firma !== vista) {
    setVista(firma);
    setLista(reservas);
  }

  function pedir<T>(metodo: "GET" | "POST", ruta: string, cuerpo?: unknown) {
    return http.pedir<T>(metodo, ruta, cuerpo);
  }

  function publicar(sesiones: SesionApi[], pagos: PagoApi[]) {
    if (!cuenta) return;
    setLista(reservasDe(cuenta, sesiones, pagos));
  }

  async function leerTodo() {
    const [sesionesBody, pagosBody] = await Promise.all([
      pedir<{ sesiones: SesionApi[] }>("GET", "/api/mis-sesiones"),
      pedir<{ pagos: PagoApi[] }>("GET", "/api/pagos"),
    ]);
    publicar(sesionesBody.sesiones, pagosBody.pagos);
    recargar();
    return { sesiones: sesionesBody.sesiones, pagos: pagosBody.pagos };
  }

  function invalidarHorarios(moduloId?: string) {
    if (moduloId) horariosListos.delete(moduloId);
    else horariosListos.clear();
    enVuelo.current.clear();
    generacion.current += 1;
    setTick((n) => n + 1);
  }

  function traerHorarios(moduloId: string) {
    return leerHorarios(pedir, moduloId);
  }

  async function libresDe(moduloId: string, horarioPedido: Date) {
    try {
      return (await traerHorarios(moduloId)).horarios;
    } catch {
      return [horarioPedido];
    }
  }

  function falloDeHorario(error: unknown, horarioPedido: Date, moduloId: string) {
    if (error instanceof ErrorHttp && error.codigo === "horario_ocupado") {
      invalidarHorarios();
      return libresDe(moduloId, horarioPedido).then(
        (libres) => {
          throw new HorarioOcupado(horarioPedido, libres);
        },
      );
    }
    invalidarHorarios();
    recargar();
    throw error instanceof Error ? error : new Error("No se pudo reservar el horario.");
  }

  const agenda: DatosAgenda = {
    horario,
    disponibles(modulo) {
      const id = modulo.id;
      const guardada = horariosListos.get(id);
      if (!guardada && !enVuelo.current.has(id)) {
        enVuelo.current.add(id);
        const gen = generacion.current;
        void traerHorarios(id)
          .then(() => {
            if (gen !== generacion.current) return;
            setTick((n) => n + 1);
          })
          .catch(() => undefined)
          .finally(() => {
            enVuelo.current.delete(id);
          });
      }
      return guardada ?? { horarios: [], zonaProfesional: ZONA };
    },
    async elegir(elegido) {
      try {
        const cuerpo = await pedir<{ sesion: SesionApi }>("POST", "/api/reservas", {
          moduloId: elegido.moduleId,
          iniciaEn: elegido.sessionAt.toISOString(),
        });
        retenida.current = cuerpo.sesion.id;
        if (cuerpo.sesion.retenidaHasta) {
          vencimientos.set(cuerpo.sesion.id, cuerpo.sesion.retenidaHasta);
        }
        setHorario(elegido);
        await leerTodo();
      } catch (error) {
        await falloDeHorario(error, elegido.sessionAt, elegido.moduleId);
      }
    },
    async soltar() {
      setHorario(null);
    },
    async reprogramar(reserva, sessionAt) {
      const ahora = horaServidor() ?? new Date();
      const situacion = situacionCambio(reserva, ahora);
      if (!situacion.regla.puede) {
        throw new Error("Esta sesión ya no se puede reprogramar.");
      }
      try {
        await pedir("POST", `/api/sesiones/${reserva.id}/reprogramar`, {
          iniciaEn: sessionAt.toISOString(),
          ...(situacion.regla.cuentaComoFalta ? { aceptaFalta: true } : {}),
        });
        setHorario(null);
        invalidarHorarios();
        await leerTodo();
      } catch (error) {
        await falloDeHorario(error, sessionAt, reserva.moduleId);
      }
    },
  };

  function aplicar(resultado: ResultadoApi, sesionId: string): ResultadoPago {
    const pago = resultado.pago;
    if (resultado.elegirOtra && COBRADO.has(pago.estado)) {
      const reserva = lista.find((item) => item.id === sesionId);
      const moneda = monedaDe(pago.moneda);
      if (reserva && moneda) {
        setCredito({
          clave: `pago-${sesionId}`,
          moduleId: reserva.moduleId,
          sessionNumber: reserva.sessionNumber,
          centavos: pago.monto,
          moneda,
          alcance: pago.alcance,
        });
      }
      setEstadoPago({
        step: "horario_perdido",
        error: resultado.mensaje ?? null,
      });
      return "horario_perdido";
    }
    if (pago.estado === "rechazado" || pago.estado === "devuelto") {
      setEstadoPago({
        step: "rechazado",
        error: resultado.mensaje ?? "El pago no se completó.",
      });
      return "rechazado";
    }
    if (COBRADO.has(pago.estado)) {
      setEstadoPago({ step: "listo", error: null });
      setRecienPagada(pago.sesionId ?? sesionId);
      return "listo";
    }
    setEstadoPago({ step: "a_medias", error: resultado.mensaje ?? null });
    return "a_medias";
  }

  async function consultar(sesionId: string): Promise<ResultadoPago> {
    try {
      const { sesiones, pagos } = await leerTodo();
      const pago = pagoDe(pagos, sesionId);
      const sesion = sesiones.find((item) => item.id === sesionId);
      const cobrado = pago ? COBRADO.has(pago.estado) : false;
      const enAgenda = sesion ? EN_AGENDA.has(sesion.estado) : false;
      if (cobrado || enAgenda) {
        setEstadoPago({ step: "listo", error: null });
        setRecienPagada(sesionId);
        return "listo";
      }
    } catch {
      // Si la consulta también se corta, no damos por hecho ni el éxito ni el fallo.
    }
    setEstadoPago({ step: "a_medias", error: null });
    return "a_medias";
  }

  async function esperarProtegido(pagoId: string, gen: number) {
    const limite = Date.now() + ESPERA_PAGO_MS;
    while (Date.now() < limite && gen === generacion.current) {
      try {
        const detalle = await pedir<ResultadoApi>(
          "GET",
          `/api/pagos/${encodeURIComponent(pagoId)}`,
        );
        if (detalle.pago.estado === "protegido") return true;
      } catch {
        // La consulta se reintenta hasta el plazo.
      }
      const queda = limite - Date.now();
      if (queda <= 0 || gen !== generacion.current) break;
      await esperar(Math.min(CONSULTA_PAGO_MS, queda));
    }
    return false;
  }

  async function confirmarUsdc(
    resultado: ResultadoApi,
    sesionId: string,
  ): Promise<ResultadoPago> {
    const xdr = resultado.firmar?.xdr;
    if (!xdr) return aplicar(resultado, sesionId);
    const gen = generacion.current;
    setEstadoPago({ step: "confirmando", error: null });
    const pollar = clientePollar();
    if (!pollar) {
      setEstadoPago({ step: "no_completado", error: null });
      return "nada";
    }
    try {
      const firma = await pollar.signAndSubmitTx(xdr);
      if (gen !== generacion.current) return "nada";
      if (firma.status === "error") {
        setEstadoPago({ step: "no_completado", error: null });
        return "nada";
      }
    } catch {
      if (gen === generacion.current) {
        setEstadoPago({ step: "no_completado", error: null });
      }
      return "nada";
    }
    const listo = await esperarProtegido(resultado.pago.id, gen);
    if (gen !== generacion.current) return "nada";
    if (!listo) {
      setEstadoPago({ step: "en_proceso", error: null });
      return "nada";
    }
    setEstadoPago({ step: "listo", error: null });
    setRecienPagada(resultado.pago.sesionId ?? sesionId);
    await leerTodo();
    return "listo";
  }

  async function cobrarUnaVez(
    sesionId: string,
    eleccion: Pick<EleccionPago, "moneda" | "alcance">,
  ): Promise<ResultadoPago> {
    setEstadoPago({ step: "procesando", error: null });
    try {
      const resultado = await pedir<ResultadoApi>("POST", "/api/pagos", {
        clave: `pago-${sesionId}`,
        moneda: eleccion.moneda,
        alcance: eleccion.alcance,
        sesionId,
      });
      if (resultado.firmar?.xdr) return confirmarUsdc(resultado, sesionId);
      const paso = aplicar(resultado, sesionId);
      await leerTodo();
      return paso;
    } catch (error) {
      if (esCorte(error)) return consultar(sesionId);
      if (error instanceof ErrorHttp && error.codigo === "pagos_en_pausa") {
        setEnPausa(true);
        setEstadoPago(PAGO_QUIETO);
        recargar();
        return "nada";
      }
      if (
        error instanceof ErrorHttp &&
        (error.codigo === "reserva_vencida" || error.codigo === "horario_ocupado")
      ) {
        setEstadoPago({ step: "horario_perdido", error: error.message });
        recargar();
        return "horario_perdido";
      }
      if (error instanceof ErrorHttp && error.codigo === "pago_rechazado") {
        setEstadoPago({ step: "rechazado", error: error.message });
        return "rechazado";
      }
      setEstadoPago({
        step: "idle",
        error: error instanceof Error ? error.message : "No se pudo completar el pago.",
      });
      return "nada";
    }
  }

  function ejecutar(
    sesionId: string,
    eleccion: Pick<EleccionPago, "moneda" | "alcance">,
  ) {
    if (cobro.current) return cobro.current;
    const trabajo = cobrarUnaVez(sesionId, eleccion).finally(() => {
      cobro.current = null;
    });
    cobro.current = trabajo;
    return trabajo;
  }

  const preciosVisibles = enPausa ? [] : precios;
  const venceEn =
    lista
      .filter((reserva) => reserva.status === "created")
      .map((reserva) => vencimientos.get(reserva.id))
      .filter((fecha): fecha is string => Boolean(fecha))
      .sort()
      .at(-1) ?? null;

  const pagosDatos: DatosPagos = {
    precios: preciosVisibles,
    saldo: null,
    medios: MEDIOS,
    credito,
    venceEn,
    estado: estadoPago,
    recienPagada,
    limpiar() {
      setEstadoPago(PAGO_QUIETO);
      setRecienPagada(null);
    },
    async pagar(modulo, elegido, eleccion) {
      const id =
        retenida.current ??
        lista.find(
          (reserva) =>
            reserva.moduleId === modulo.id &&
            reserva.status === "created" &&
            reserva.sessionAt === elegido.sessionAt.toISOString(),
        )?.id ??
        lista.find(
          (reserva) => reserva.moduleId === modulo.id && reserva.status === "created",
        )?.id;
      if (!id) {
        setEstadoPago({ step: "idle", error: "Primero elige un horario." });
        return "nada";
      }
      return ejecutar(id, eleccion);
    },
    async completar(reserva) {
      retenida.current = reserva.id;
      return ejecutar(reserva.id, {
        moneda: reserva.moneda ?? precios[0]?.moneda ?? "BOB",
        alcance: reserva.alcance ?? "sesion",
      });
    },
    async usarHorario(modulo, elegido) {
      const guardado = credito;
      if (!guardado || guardado.moduleId !== modulo.id) return false;
      try {
        const cuerpo = await pedir<{ sesion: SesionApi }>("POST", "/api/reservas", {
          moduloId: modulo.id,
          iniciaEn: elegido.sessionAt.toISOString(),
        });
        await pedir("POST", "/api/pagos", {
          clave: guardado.clave,
          moneda: guardado.moneda,
          alcance: guardado.alcance,
          sesionId: cuerpo.sesion.id,
        });
        setCredito(null);
        setHorario(null);
        setEstadoPago({ step: "listo", error: null });
        setRecienPagada(cuerpo.sesion.id);
        await leerTodo();
        return true;
      } catch (error) {
        if (error instanceof ErrorHttp && error.codigo === "horario_ocupado") {
          invalidarHorarios();
        }
        return false;
      }
    },
    async recargar() {
      throw new Error("El saldo de la cuenta no está disponible.");
    },
  };

  const sesiones: DatosSesiones = {
    reservas: lista,
    buscar: (id) => lista.find((reserva) => reserva.id === id) ?? null,
    estado: confirmacion,
    limpiar: () => setConfirmacion(OCIOSO),
    async confirmar(reserva) {
      setConfirmacion({ step: "approve", error: null });
      try {
        await pedir("POST", `/api/sesiones/${reserva.id}/confirmar`);
        setConfirmacion(OCIOSO);
        await leerTodo();
        return true;
      } catch (error) {
        if (esCorte(error)) {
          try {
            const cuerpo = await pedir<{ sesiones: SesionApi[] }>("GET", "/api/mis-sesiones");
            const sesion = cuerpo.sesiones.find((item) => item.id === reserva.id);
            if (sesion?.estado === "confirmada" || sesion?.estado === "sin_respuesta") {
              setConfirmacion(OCIOSO);
              await leerTodo();
              return true;
            }
            if (sesion?.estado === "iniciada" || sesion?.puedeConfirmar) {
              setConfirmacion({
                step: "idle",
                error: "No se confirmó. Puedes intentarlo otra vez.",
              });
              return false;
            }
          } catch {
            setConfirmacion({
              step: "idle",
              error: "No pudimos saber si se confirmó. Revisa tu sesión antes de intentar otra vez.",
            });
            return false;
          }
        }
        setConfirmacion({
          step: "idle",
          error: error instanceof Error ? error.message : "No se pudo confirmar la sesión.",
        });
        return false;
      }
    },
  };

  async function abrirCaso(reserva: Booking, reporte: Reporte) {
    const previo = casos.find((caso) => caso.reservaId === reserva.id);
    if (previo) return previo;
    const cuerpo = await pedir<CasoApi>("POST", "/api/casos", {
      sesionId: reserva.id,
      motivo: reporte.motivo,
      ...(reporte.comentario?.trim() ? { comentario: reporte.comentario.trim() } : {}),
    });
    const caso = casoDe(cuerpo, cuenta);
    setCasos((actual) => [caso, ...actual.filter((otro) => otro.reservaId !== caso.reservaId)]);
    setLista((actual) =>
      actual.map((item) =>
        item.id === reserva.id ? { ...item, status: "disputed" } : item,
      ),
    );
    recargar();
    return caso;
  }

  const casosDatos: DatosCasos = {
    buscar: (reservaId) => casos.find((caso) => caso.reservaId === reservaId) ?? null,
    async abrir(reserva) {
      try {
        // La pantalla de confirmar no pide un motivo: queda como «otro».
        await abrirCaso(reserva, { motivo: "otro" });
        return true;
      } catch (error) {
        setConfirmacion({
          step: "idle",
          error: error instanceof Error ? error.message : "No se pudo abrir la disputa.",
        });
        return false;
      }
    },
    async reportar(reserva, reporte) {
      return abrirCaso(reserva, reporte);
    },
  };

  return { agenda, pagos: pagosDatos, sesiones, casos: casosDatos };
}
