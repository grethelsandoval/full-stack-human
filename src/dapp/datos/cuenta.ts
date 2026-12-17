import { loadName, saveName } from "../profile";
import { type BaseLocal, useLectura } from "./base";

/** Entrar, salir y completar los datos del primer acceso. */
export interface DatosCuenta {
  autenticada: boolean;
  /** null mientras falta el primer acceso. */
  nombre: string | null;
  /** El que entrega Google, para proponerlo. */
  nombreSugerido: string;
  entrar(): Promise<void>;
  salir(): Promise<void>;
  guardarNombre(nombre: string): Promise<void>;
}

export function useCuentaLocal(base: BaseLocal): DatosCuenta {
  const { direccion, wallet, alCambiar } = base;
  return {
    autenticada: wallet.isAuthenticated && direccion !== "",
    nombre: useLectura(base, loadName),
    nombreSugerido: wallet.profileName ?? "",
    async entrar() {
      wallet.login();
    },
    async salir() {
      wallet.logout();
    },
    async guardarNombre(nombre) {
      saveName(direccion, nombre);
      alCambiar();
    },
  };
}
