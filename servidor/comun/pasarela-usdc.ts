/**
 * Pasarela de USDC sobre un escrow. El pagador firma el fondeo.
 * Liberar aprueba y suelta. Devolver abre la disputa y la resuelve
 * con todo de vuelta en quien pagó.
 */
import type { Pasarela, Operacion } from "./conectores.ts";
import type { ActivoEscrow, ContratoEscrow, Escrow } from "./escrow.ts";

interface Importe {
  clave: string;
  monto: number;
  moneda: string;
  pagador?: string;
  destino?: string;
  comisionPct?: number;
  cobroId?: string;
  profesionalId?: string;
}

export interface DependenciasUsdc {
  escrow: Escrow;
  red: {
    tieneLinea(cuenta: string, activo: ActivoEscrow): Promise<boolean>;
  };
  activo: ActivoEscrow;
}

export function pasarelaUsdc({ escrow, red, activo }: DependenciasUsdc): Pasarela {
  const porClave = new Map<string, { id: string; firmar?: Operacion["firmar"] }>();

  const publicada = (
    id: string,
    estado: Operacion["estado"],
    firmar?: Operacion["firmar"],
  ): Operacion =>
    estado === "pendiente" && firmar ? { id, estado, firmar } : { id, estado };

  const exigir = (datos: Importe) => {
    if (datos.moneda !== "USDC") throw new Error("Esta pasarela solo cobra USDC.");
    if (!datos.pagador || !datos.destino || typeof datos.comisionPct !== "number") {
      throw new Error("El cobro en USDC exige pagador, destino y comisión.");
    }
    return {
      pagador: datos.pagador,
      destino: datos.destino,
      comisionPct: datos.comisionPct,
    };
  };

  const idDe = (datos: Importe) => datos.cobroId ?? porClave.get(datos.clave)?.id;

  return {
    async cobrar(datos) {
      const partes = exigir(datos);
      if (!(await red.tieneLinea(partes.destino, activo))) {
        return { id: datos.clave, estado: "rechazada" };
      }
      const contrato = await escrow.desplegar({
        clave: datos.clave,
        receptor: partes.destino,
        pagador: partes.pagador,
        monto: datos.monto,
        activo: { ...activo },
        comisionPct: partes.comisionPct,
      });
      porClave.set(datos.clave, { id: contrato.id });
      const firmar = await escrow.prepararFondeo(contrato.id);
      porClave.set(datos.clave, { id: contrato.id, firmar });
      return publicada(contrato.id, "pendiente", firmar);
    },

    async consultar(clave, cobroId) {
      const guardado = porClave.get(clave);
      const id = guardado?.id ?? cobroId;
      if (!id) return null;
      const contrato = await escrow.consultar(id);
      if (!contrato) {
        // Hay un contrato guardado y no se pudo leer: no es «nunca llegó».
        if (cobroId) throw new Error("No se pudo leer el escrow guardado.");
        return null;
      }
      if (cobrado(contrato)) return publicada(contrato.id, "hecha");
      return publicada(contrato.id, "pendiente", guardado?.firmar);
    },

    async liberar(datos) {
      const id = idDe(datos);
      if (!id) throw new Error("No hay un cobro con esa clave.");
      // Un intento anterior pudo liberar y perder la respuesta.
      const previo = await escrow.consultar(id);
      if (previo?.estado === "liberado") return publicada(id, "hecha");
      const contrato = await escrow.liberar(id);
      return publicada(contrato.id, "hecha");
    },

    async devolver(datos) {
      const id = idDe(datos);
      if (!id) throw new Error("No hay un cobro con esa clave.");
      // Sigue desde donde quedó el intento anterior.
      const previo = await escrow.consultar(id);
      if (previo?.estado === "resuelto") return publicada(id, "hecha");
      if (previo?.estado !== "en_disputa") await escrow.disputar(id);
      const contrato = await escrow.resolver(id, datos.pagador);
      return publicada(contrato.id, "hecha");
    },
  };
}

/** El cobro está hecho cuando el escrow tiene el monto, o ya se movió. */
function cobrado(contrato: ContratoEscrow) {
  return contrato.saldo >= contrato.monto || contrato.estado !== "desplegado";
}
