import { useState } from "react";
import { type CheckResult, loadCheck, saveCheck } from "../humanStackCheck";
import { type BaseLocal, useLectura } from "./base";

/** Human Stack Check de la persona. */
export interface DatosCheck {
  cuenta: string;
  resultado: CheckResult | null;
  /** Eligió «Hacerlo más tarde» en esta visita. */
  pospuesto: boolean;
  posponer(): Promise<void>;
  guardar(resultado: CheckResult): Promise<void>;
}

export function useCheckLocal(base: BaseLocal): DatosCheck {
  const [pospuesto, setPospuesto] = useState(false);
  return {
    cuenta: base.direccion,
    resultado: useLectura(base, loadCheck),
    pospuesto,
    async posponer() {
      setPospuesto(true);
    },
    async guardar(resultado) {
      saveCheck(resultado);
      base.alCambiar();
    },
  };
}
