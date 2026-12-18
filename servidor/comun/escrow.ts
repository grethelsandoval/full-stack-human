/**
 * Escrow de un pago, en testnet. Un contrato por pago. La versión simulada
 * no despliega nada: guarda el contrato en memoria para las pruebas.
 */

export interface ActivoEscrow {
  codigo: string;
  emisor: string;
}

export interface PedidoEscrow {
  /** Una por pago: la misma clave no crea otro contrato. */
  clave: string;
  /** Billetera de la profesional. Es quien recibe al liberar. */
  receptor: string;
  /** Billetera del builder, que fondea. */
  pagador: string;
  /** Entero, en centavos del activo. */
  monto: number;
  activo: ActivoEscrow;
  /** Comisión de la plataforma, en porcentaje. */
  comisionPct: number;
}

export type EstadoEscrow =
  | "desplegado"
  | "fondeado"
  | "liberado"
  | "en_disputa"
  | "resuelto";

export interface ContratoEscrow {
  id: string;
  clave: string;
  estado: EstadoEscrow;
  receptor: string;
  pagador: string;
  monto: number;
  activo: ActivoEscrow;
  comisionPct: number;
  /** Centavos ya depositados. El fondeo está completo cuando llega a `monto`. */
  saldo: number;
}

/** Transacción que firma el builder para fondear. */
export interface FondeoEscrow {
  xdr: string;
  red: "testnet";
}

export interface Escrow {
  desplegar(pedido: PedidoEscrow): Promise<ContratoEscrow>;
  /** No cambia el estado: falta la firma de quien paga. */
  prepararFondeo(contratoId: string): Promise<FondeoEscrow>;
  consultar(contratoId: string): Promise<ContratoEscrow | null>;
  liberar(contratoId: string): Promise<ContratoEscrow>;
  disputar(contratoId: string): Promise<ContratoEscrow>;
  /**
   * Cierra la disputa y deja el fondeo de vuelta en quien pagó. `pagador` es su
   * billetera según la base, por si esta instancia no desplegó el contrato.
   */
  resolver(contratoId: string, pagador?: string): Promise<ContratoEscrow>;
}

/** `fallo` lanza y no cambia el estado. Sin nada programado, la operación sale bien. */
export type RespuestaEscrow = "ok" | "fallo";

export interface EscrowSimulado extends Escrow {
  /** Respuestas de las próximas operaciones que preparan o cambian un contrato. */
  programar(...respuestas: RespuestaEscrow[]): void;
  /**
   * El fondeo ya quedó firmado en la red simulada.
   * Sin `centavos`, completa el monto. Con menos, el estado sigue `desplegado`.
   */
  fondear(contratoId: string, centavos?: number): Promise<ContratoEscrow>;
}

function copiar(contrato: ContratoEscrow): ContratoEscrow {
  return { ...contrato, activo: { ...contrato.activo } };
}

function mismoPedido(contrato: ContratoEscrow, pedido: PedidoEscrow) {
  return (
    contrato.receptor === pedido.receptor &&
    contrato.pagador === pedido.pagador &&
    contrato.monto === pedido.monto &&
    contrato.comisionPct === pedido.comisionPct &&
    contrato.activo.codigo === pedido.activo.codigo &&
    contrato.activo.emisor === pedido.activo.emisor
  );
}

export function escrowSimulado(): EscrowSimulado {
  const porClave = new Map<string, ContratoEscrow>();
  const porId = new Map<string, ContratoEscrow>();
  const programadas: RespuestaEscrow[] = [];

  const exigir = (id: string) => {
    const contrato = porId.get(id);
    if (!contrato) throw new Error("No hay un escrow con ese contrato.");
    return contrato;
  };

  const fallarSiToca = () => {
    if (programadas.shift() === "fallo")
      throw new Error("Escrow sin conexión.");
  };

  const pasar = (contrato: ContratoEscrow, estado: EstadoEscrow) => {
    fallarSiToca();
    contrato.estado = estado;
    return copiar(contrato);
  };

  return {
    programar: (...respuestas) => void programadas.push(...respuestas),
    async desplegar(pedido) {
      const previo = porClave.get(pedido.clave);
      if (previo) {
        if (!mismoPedido(previo, pedido)) {
          throw new Error("La clave ya se usó en otro contrato.");
        }
        return copiar(previo);
      }
      if (!Number.isSafeInteger(pedido.monto) || pedido.monto <= 0) {
        throw new Error("El monto debe ser un entero positivo en centavos.");
      }
      fallarSiToca();
      const contrato: ContratoEscrow = {
        id: `escrow_${pedido.clave}`,
        clave: pedido.clave,
        estado: "desplegado",
        receptor: pedido.receptor,
        pagador: pedido.pagador,
        monto: pedido.monto,
        activo: { ...pedido.activo },
        comisionPct: pedido.comisionPct,
        saldo: 0,
      };
      porClave.set(pedido.clave, contrato);
      porId.set(contrato.id, contrato);
      return copiar(contrato);
    },
    async prepararFondeo(contratoId) {
      const contrato = exigir(contratoId);
      if (contrato.estado !== "desplegado") {
        throw new Error("El escrow no está pendiente de fondeo.");
      }
      fallarSiToca();
      return { xdr: `simulada:${contrato.clave}`, red: "testnet" };
    },
    async consultar(contratoId) {
      const contrato = porId.get(contratoId);
      return contrato ? copiar(contrato) : null;
    },
    async fondear(contratoId, centavos) {
      const contrato = exigir(contratoId);
      if (contrato.estado !== "desplegado") {
        throw new Error("El escrow no está pendiente de fondeo.");
      }
      const agregar =
        centavos === undefined ? contrato.monto - contrato.saldo : centavos;
      if (!Number.isSafeInteger(agregar) || agregar <= 0) {
        throw new Error("El monto debe ser un entero positivo en centavos.");
      }
      fallarSiToca();
      contrato.saldo = Math.min(contrato.monto, contrato.saldo + agregar);
      if (contrato.saldo === contrato.monto) contrato.estado = "fondeado";
      return copiar(contrato);
    },
    async liberar(contratoId) {
      const contrato = exigir(contratoId);
      if (contrato.estado !== "fondeado") {
        throw new Error("El escrow no tiene fondos.");
      }
      return pasar(contrato, "liberado");
    },
    async disputar(contratoId) {
      const contrato = exigir(contratoId);
      if (contrato.estado !== "fondeado") {
        throw new Error("El escrow no tiene fondos.");
      }
      return pasar(contrato, "en_disputa");
    },
    async resolver(contratoId) {
      const contrato = exigir(contratoId);
      if (contrato.estado !== "en_disputa") {
        throw new Error("El escrow no está en disputa.");
      }
      return pasar(contrato, "resuelto");
    },
  };
}
