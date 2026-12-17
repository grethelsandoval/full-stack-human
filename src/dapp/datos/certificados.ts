import { type CredentialClaim, loadClaims, saveClaim } from "../profile";
import { type BaseLocal, useLectura } from "./base";

export interface DatosCertificados {
  emitidos: CredentialClaim[];
  /** El nombre queda fijo en el certificado. */
  emitir(moduleId: string, nombre: string): Promise<void>;
}

export function useCertificadosLocal(base: BaseLocal): DatosCertificados {
  return {
    emitidos: useLectura(base, loadClaims),
    async emitir(moduleId, nombre) {
      saveClaim({
        wallet: base.direccion,
        moduleId,
        holder: nombre,
        claimedAt: new Date().toISOString(),
      });
      base.alCambiar();
    },
  };
}
