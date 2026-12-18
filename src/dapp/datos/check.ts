import { useMemo, useState } from "react";
import {
  type CheckDraft,
  type CheckResponse,
  type CheckResult,
  CHECK_VERSION,
  checkStorageWorks,
  clearDraft,
  loadCheck,
  loadDraft,
  saveCheck,
  saveDraft,
} from "../humanStackCheck";
import { type BaseLocal, useLectura } from "./base";

/** Avance de un check a medias. */
export interface AvanceCheck {
  /** Pregunta en pantalla, desde 0. */
  index: number;
  /** Respuestas de las primeras preguntas, en orden. */
  responses: CheckResponse[];
}

/** Human Stack Check de la persona. */
export interface DatosCheck {
  cuenta: string;
  resultado: CheckResult | null;
  /** Eligió «Hacerlo más tarde» en esta visita. */
  pospuesto: boolean;
  /** Se puede guardar el check. Si no, la app avisa y lo demás sigue. */
  disponible: boolean;
  /** Check a medias de esta cuenta, si lo hay. */
  borrador: AvanceCheck | null;
  posponer(): Promise<void>;
  /** Guarda el resultado y borra el borrador. */
  guardar(resultado: CheckResult): Promise<void>;
  /** Guarda el avance después de cada respuesta. */
  guardarBorrador(avance: AvanceCheck): Promise<void>;
  descartarBorrador(): Promise<void>;
}

export function useCheckLocal(base: BaseLocal): DatosCheck {
  const { direccion, alCambiar } = base;
  const [pospuesto, setPospuesto] = useState(false);
  const [fallo, setFallo] = useState(false);
  const funciona = useMemo(() => checkStorageWorks(direccion), [direccion]);
  const borrador: CheckDraft | null = useLectura(base, loadDraft);

  function escribir(guardarEnNavegador: () => void) {
    try {
      guardarEnNavegador();
    } catch (causa) {
      setFallo(true);
      throw causa;
    }
    alCambiar();
  }

  return {
    cuenta: direccion,
    resultado: useLectura(base, loadCheck),
    pospuesto,
    disponible: funciona && !fallo,
    borrador: borrador
      ? { index: borrador.index, responses: borrador.responses }
      : null,
    async posponer() {
      setPospuesto(true);
    },
    async guardar(resultado) {
      escribir(() => {
        saveCheck(resultado);
        clearDraft(resultado.wallet);
      });
    },
    async guardarBorrador(avance) {
      escribir(() =>
        saveDraft({ wallet: direccion, version: CHECK_VERSION, ...avance }),
      );
    },
    async descartarBorrador() {
      clearDraft(direccion);
      alCambiar();
    },
  };
}
