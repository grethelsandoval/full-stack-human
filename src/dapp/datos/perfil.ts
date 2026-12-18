import type { Monto } from "../../dominio/pagos";
import { findModule } from "../catalog";
import {
  type About,
  eraseAccountData,
  loadAbout,
  loadBalance,
  loadClaims,
  loadName,
  loadTests,
  logDataRequest,
  pendingPaidSessions,
  saveAbout,
  saveName,
  type TestsStatus,
} from "../profile";
import { type BaseLocal, useLectura } from "./base";

/** Copia legible de lo que la app guarda de la persona. */
export interface CopiaDeDatos {
  generadoEn: string;
  cuenta: {
    nombre: string;
    correo: string;
    profesion: string;
    edad: number | null;
  };
  sesiones: {
    modulo: string;
    sesion: number;
    fecha: string;
    estado: string;
  }[];
  certificados: { modulo: string; nombre: string; fecha: string }[];
  aparte: string;
}

/** Datos personales que la persona puede ver, cambiar, descargar o borrar. */
export interface DatosPerfil {
  nombre: string;
  /** Vacío si no se conoce. */
  correo: string;
  /** null mientras no haya saldo configurado: entonces no se muestra. */
  saldo: Monto | null;
  sobreTi: About;
  /** Solo si están completas y cuándo. Nunca respuestas ni puntajes. */
  pruebas: TestsStatus;
  cambiarNombre(nombre: string): Promise<void>;
  guardarSobreTi(sobreTi: About): Promise<void>;
  /** Arma la copia y deja registro de la descarga. */
  descargar(): Promise<CopiaDeDatos>;
  /**
   * Borra los datos personales, deja registro y cierra la sesión. Falla si
   * hay sesiones pagadas pendientes (P7).
   */
  borrarCuenta(): Promise<void>;
}

const APARTE =
  "Tu Human Stack Check y tus pruebas se guardan aparte, en un sitio privado. Ninguna nota de tu profesional está en la app.";

export function usePerfilLocal(base: BaseLocal): DatosPerfil {
  const { direccion, wallet, reservas, alCambiar } = base;
  const nombre = useLectura(base, loadName) ?? "";
  const sobreTi = useLectura(base, loadAbout);
  const correo = wallet.email ?? "";
  return {
    nombre,
    correo,
    saldo: useLectura(base, loadBalance),
    sobreTi,
    pruebas: useLectura(base, loadTests),
    async cambiarNombre(nuevo) {
      saveName(direccion, nuevo);
      alCambiar();
    },
    async guardarSobreTi(datos) {
      saveAbout(direccion, datos);
      alCambiar();
    },
    async descargar() {
      const ahora = new Date().toISOString();
      logDataRequest({ cuenta: direccion, tipo: "descarga", fecha: ahora });
      return {
        generadoEn: ahora,
        cuenta: { nombre, correo, ...sobreTi },
        sesiones: reservas.map((reserva) => ({
          modulo: findModule(reserva.moduleId)?.skill ?? reserva.moduleId,
          sesion: reserva.sessionNumber,
          fecha: reserva.sessionAt,
          estado: reserva.status,
        })),
        certificados: loadClaims(direccion).map((certificado) => ({
          modulo:
            findModule(certificado.moduleId)?.skill ?? certificado.moduleId,
          nombre: certificado.holder,
          fecha: certificado.claimedAt,
        })),
        aparte: APARTE,
      };
    },
    async borrarCuenta() {
      if (pendingPaidSessions(reservas).length > 0) {
        throw new Error(
          "Todavía no puedes borrar tu cuenta: tienes sesiones pagadas pendientes.",
        );
      }
      eraseAccountData(direccion);
      logDataRequest({
        cuenta: direccion,
        tipo: "borrado",
        fecha: new Date().toISOString(),
      });
      alCambiar();
      wallet.logout();
    },
  };
}
