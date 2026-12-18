/**
 * La red, para saber si una cuenta existe y mover un activo.
 * `redSimulada` no habla con Horizon.
 */

export interface Activo {
  codigo: string;
  emisor: string;
}

export interface Envio {
  desde: string;
  hacia: string;
  /** Unidades del activo, no centavos. */
  monto: number;
  activo: Activo;
}

export interface RedStellar {
  existe(cuenta: string): Promise<boolean>;
  tieneLinea(cuenta: string, activo: Activo): Promise<boolean>;
  financiarConFriendbot(cuenta: string): Promise<void>;
  enviar(envio: Envio): Promise<void>;
}

export interface RedSimulada extends RedStellar {
  /** Abre la línea de una cuenta que ya existe. El emisor no la necesita. */
  abrirLinea(cuenta: string, activo: Activo): void;
  saldo(cuenta: string, activo: Activo): number;
}

const lineaDe = (cuenta: string, activo: Activo) =>
  `${cuenta}\n${activo.codigo}\n${activo.emisor}`;

export function redSimulada(): RedSimulada {
  const cuentas = new Set<string>();
  const saldos = new Map<string, number>();

  const exigirCuenta = (cuenta: string) => {
    if (!cuentas.has(cuenta)) throw new Error("La cuenta no existe.");
  };

  return {
    async existe(cuenta) {
      return cuentas.has(cuenta);
    },
    async tieneLinea(cuenta, activo) {
      return saldos.has(lineaDe(cuenta, activo));
    },
    async financiarConFriendbot(cuenta) {
      if (cuentas.has(cuenta)) throw new Error("La cuenta ya existe.");
      cuentas.add(cuenta);
    },
    abrirLinea(cuenta, activo) {
      exigirCuenta(cuenta);
      const linea = lineaDe(cuenta, activo);
      if (!saldos.has(linea)) saldos.set(linea, 0);
    },
    saldo(cuenta, activo) {
      return saldos.get(lineaDe(cuenta, activo)) ?? 0;
    },
    async enviar({ desde, hacia, monto, activo }) {
      if (!Number.isFinite(monto) || monto <= 0) {
        throw new Error("El monto debe ser mayor que cero.");
      }
      exigirCuenta(desde);
      exigirCuenta(hacia);
      const destino = lineaDe(hacia, activo);
      if (!saldos.has(destino)) {
        throw new Error("La cuenta no tiene línea de confianza.");
      }
      if (desde !== activo.emisor) {
        const origen = lineaDe(desde, activo);
        const saldo = saldos.get(origen) ?? 0;
        if (saldo < monto) throw new Error("Saldo insuficiente.");
        saldos.set(origen, saldo - monto);
      }
      saldos.set(destino, (saldos.get(destino) ?? 0) + monto);
    },
  };
}
