import { useRef } from "react";
import { type Booking, markDisputed } from "../bookings";
import { type BaseLocal, describirError } from "./base";

export type MotivoCaso = "no_llego" | "falla_tecnica" | "no_completo" | "otro";

/** Motivos del tablero I, en su orden. */
export const MOTIVOS: Record<MotivoCaso, string> = {
  no_llego: "Mi profesional no llegó",
  falla_tecnica: "Falla técnica",
  no_completo: "La sesión no se completó",
  otro: "Otro",
};

export type EstadoCaso = "recibido" | "en_revision" | "resuelto";

/** Lo que puede decidir administración (P6). No se divide el pago. */
export type TipoDecision = "liberar" | "devolver" | "reprogramar";

export interface Decision {
  tipo: TipoDecision;
  /** Por qué se decidió así. Siempre se le explica al builder. */
  motivo: string;
  decididoEn: string;
}

/** Problema reportado sobre una sesión. Hay a lo sumo uno por sesión. */
export interface Caso {
  id: string;
  cuenta: string;
  reservaId: string;
  motivo: MotivoCaso;
  comentario?: string;
  estado: EstadoCaso;
  creadoEn: string;
  decision?: Decision;
}

export interface Reporte {
  motivo: MotivoCaso;
  comentario?: string;
}

/** Problemas reportados sobre una sesión. */
export interface DatosCasos {
  /** Devuelve true si quedó abierto. El error queda en `sesiones.estado`. */
  abrir(reserva: Booking): Promise<boolean>;
  /** Caso de la sesión, si se reportó. */
  buscar(reservaId: string): Caso | null;
  /**
   * Congela el pago y abre el caso. Si la sesión ya tiene uno, lo devuelve
   * sin crear otro. Falla con un mensaje en español.
   */
  reportar(reserva: Booking, reporte: Reporte): Promise<Caso>;
}

const CLAVE = "fsh-hub:casos";
const clave = (cuenta: string) => `${CLAVE}:${cuenta}`;

export function cargarCasos(cuenta: string): Caso[] {
  if (!cuenta) return [];
  try {
    const crudo = window.localStorage.getItem(clave(cuenta));
    const datos: unknown = crudo ? JSON.parse(crudo) : [];
    return Array.isArray(datos) ? (datos as Caso[]) : [];
  } catch {
    return [];
  }
}

/** Guarda o reemplaza el caso de su sesión. */
export function guardarCaso(caso: Caso) {
  const otros = cargarCasos(caso.cuenta).filter(
    (otro) => otro.reservaId !== caso.reservaId,
  );
  try {
    window.localStorage.setItem(
      clave(caso.cuenta),
      JSON.stringify([caso, ...otros]),
    );
  } catch {
    throw new Error("No pudimos guardar tu reporte. Intenta de nuevo.");
  }
}

/** Solo una sesión con pago protegido tiene algo que congelar. */
export function sePuedeReportar(reserva: Booking) {
  return (
    reserva.status === "funded" ||
    reserva.status === "approved" ||
    reserva.status === "disputed"
  );
}

export function useCasosLocal(base: BaseLocal): DatosCasos {
  const { direccion, escrow, firmante, guardarReserva, setOperacion } = base;
  /** Un reporte en curso por sesión: el segundo envío espera al primero. */
  const enCurso = useRef(new Map<string, Promise<Caso>>());

  const buscar = (reservaId: string) =>
    cargarCasos(direccion).find((caso) => caso.reservaId === reservaId) ?? null;

  async function crear(reserva: Booking, reporte: Reporte): Promise<Caso> {
    const existente = buscar(reserva.id);
    if (existente) return existente;
    if (!sePuedeReportar(reserva))
      throw new Error("Esta sesión no tiene un pago protegido que revisar.");
    if (reserva.status !== "disputed") {
      if (!firmante)
        throw new Error("Vuelve a entrar a tu cuenta para enviar el reporte.");
      const hash = await escrow.dispute(reserva.contractId, firmante);
      guardarReserva(markDisputed(reserva, hash));
    }
    const comentario = reporte.comentario?.trim();
    const caso: Caso = {
      id: `caso-${reserva.id}`,
      cuenta: direccion,
      reservaId: reserva.id,
      motivo: reporte.motivo,
      ...(comentario ? { comentario } : {}),
      estado: "recibido",
      creadoEn: new Date().toISOString(),
    };
    guardarCaso(caso);
    base.alCambiar();
    return caso;
  }

  return {
    async abrir(reserva) {
      if (!firmante) return false;
      setOperacion({ step: "dispute", error: null });
      try {
        const hash = await escrow.dispute(reserva.contractId, firmante);
        guardarReserva(markDisputed(reserva, hash));
        setOperacion({ step: "idle", error: null });
        return true;
      } catch (causa) {
        setOperacion({ step: "idle", error: describirError(causa) });
        return false;
      }
    },
    buscar,
    reportar(reserva, reporte) {
      const pendiente = enCurso.current.get(reserva.id);
      if (pendiente) return pendiente;
      const nuevo = crear(reserva, reporte).finally(() =>
        enCurso.current.delete(reserva.id),
      );
      enCurso.current.set(reserva.id, nuevo);
      return nuevo;
    },
  };
}
