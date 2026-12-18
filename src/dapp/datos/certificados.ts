import { moduleProgress } from "../bookings";
import { enlace as rutaVerificacion } from "../../dominio/certificados";
import {
  type CredentialClaim,
  credentialId,
  loadClaims,
  saveClaim,
} from "../profile";
import { type BaseLocal, useLectura } from "./base";

/**
 * Lo que guarda el navegador. Los campos opcionales los trae el servidor; el
 * modo de prueba solo escribe `id`.
 */
export type CertificadoGuardado = CredentialClaim & {
  id?: string;
  /** Código aleatorio de la página de verificación. */
  codigo?: string;
  anulado?: boolean;
};

/** Un certificado ya creado, tal como lo ve su dueño. */
export interface CertificadoEmitido {
  moduloId: string;
  /** ID visible del certificado. */
  id: string;
  /** El nombre queda fijo al emitir: cambiarlo en el perfil no lo altera. */
  nombre: string;
  /** ISO, en UTC. */
  emitidoEn: string;
  /** Administración lo anuló: ya no es válido y no se comparte. */
  anulado: boolean;
  /** Página pública de verificación. null mientras no exista. */
  enlace: string | null;
}

export interface DatosCertificados {
  emitidos: CertificadoEmitido[];
  /**
   * Crea el certificado del módulo con el nombre de hoy. No hace nada si faltan
   * sesiones o si ya existe.
   */
  emitir(moduleId: string, nombre: string): Promise<void>;
}

/** Enlace absoluto a la página de verificación, si el certificado tiene una. */
export function enlaceAbsoluto(
  claim: Pick<CertificadoGuardado, "id" | "codigo">,
  origen: string,
) {
  if (!claim.id || !claim.codigo) return null;
  return new URL(rutaVerificacion(claim.id, claim.codigo), origen).href;
}

/**
 * En modo de prueba no hay servidor: el certificado vive en el navegador y no
 * tiene página de verificación, así que se comparte sin enlace.
 */
export function useCertificadosLocal(base: BaseLocal): DatosCertificados {
  const claims: CertificadoGuardado[] = useLectura(base, loadClaims);
  const ultimaDe = (moduloId: string) =>
    moduleProgress(base.reservas, moduloId).lastReleased;
  return {
    emitidos: claims.map((claim) => {
      const ultima = ultimaDe(claim.moduleId);
      return {
        moduloId: claim.moduleId,
        id:
          claim.id ??
          (ultima ? credentialId(claim.moduleId, ultima) : "Por definir"),
        nombre: claim.holder,
        emitidoEn: claim.claimedAt,
        anulado: claim.anulado === true,
        enlace: enlaceAbsoluto(claim, window.location.origin),
      };
    }),
    async emitir(moduleId, nombre) {
      const avance = moduleProgress(base.reservas, moduleId);
      if (!avance.completed || !avance.lastReleased) return;
      if (claims.some((claim) => claim.moduleId === moduleId)) return;
      const nuevo: CertificadoGuardado = {
        wallet: base.direccion,
        moduleId,
        holder: nombre,
        claimedAt: new Date().toISOString(),
        id: credentialId(moduleId, avance.lastReleased),
      };
      saveClaim(nuevo);
      base.alCambiar();
    },
  };
}
