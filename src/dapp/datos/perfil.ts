import { loadName, saveName } from "../profile";
import type { WalletState } from "../useWallet";
import { type BaseLocal, useLectura } from "./base";

/** Datos personales que la persona puede ver y cambiar. */
export interface DatosPerfil {
  nombre: string;
  /** Correo y saldo actuales, hasta que exista el conector de pagos (P2). */
  wallet: WalletState;
  cambiarNombre(nombre: string): Promise<void>;
}

export function usePerfilLocal(base: BaseLocal): DatosPerfil {
  return {
    nombre: useLectura(base, loadName) ?? "",
    wallet: base.wallet,
    async cambiarNombre(nombre) {
      saveName(base.direccion, nombre);
      base.alCambiar();
    },
  };
}
