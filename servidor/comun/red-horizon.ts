/**
 * Red de testnet: Horizon y Friendbot. La clave del emisor solo firma;
 * no sale en errores ni en registros.
 */
import {
  Asset,
  BASE_FEE,
  Horizon,
  Keypair,
  Networks,
  NotFoundError,
  Operation,
  TransactionBuilder,
} from "@stellar/stellar-sdk";
import type { Envio, RedStellar } from "./red-stellar.ts";

const HORIZON_TESTNET = "https://horizon-testnet.stellar.org";
const FRIENDBOT = "https://friendbot.stellar.org";

const servidor = new Horizon.Server(HORIZON_TESTNET);

function fallo(mensaje: string): never {
  throw new Error(mensaje);
}

function esNoEncontrada(error: unknown) {
  return error instanceof NotFoundError;
}

function parEmisor(clave: string): Keypair {
  try {
    return Keypair.fromSecret(clave);
  } catch {
    return fallo("No se pudo firmar el envío.");
  }
}

function cantidad(monto: number): string {
  if (!Number.isSafeInteger(monto) || monto <= 0) {
    return fallo("No se pudo enviar el saldo.");
  }
  return String(monto);
}

/** `RedStellar` contra Horizon de testnet. `claveEmisor` firma los envíos. */
export function redHorizon(claveEmisor: string): RedStellar {
  return {
    async existe(cuenta) {
      try {
        await servidor.loadAccount(cuenta);
        return true;
      } catch (error) {
        if (esNoEncontrada(error)) return false;
        return fallo("No se pudo consultar la cuenta.");
      }
    },

    async tieneLinea(cuenta, activo) {
      try {
        const datos = await servidor.loadAccount(cuenta);
        return datos.balances.some(
          (linea) =>
            linea.asset_type !== "native" &&
            linea.asset_type !== "liquidity_pool_shares" &&
            linea.asset_code === activo.codigo &&
            linea.asset_issuer === activo.emisor,
        );
      } catch (error) {
        if (esNoEncontrada(error)) return false;
        return fallo("No se pudo consultar la cuenta.");
      }
    },

    async financiarConFriendbot(cuenta) {
      let respuesta: Response;
      try {
        respuesta = await fetch(
          `${FRIENDBOT}?addr=${encodeURIComponent(cuenta)}`,
        );
      } catch {
        return fallo("No se pudo preparar la cuenta.");
      }
      if (respuesta.ok) {
        await respuesta.arrayBuffer().catch(() => undefined);
        return;
      }
      const texto = await respuesta.text().catch(() => "");
      if (
        respuesta.status === 400 &&
        texto.includes("createAccountAlreadyExist")
      ) {
        return;
      }
      fallo("No se pudo preparar la cuenta.");
    },

    async enviar(envio) {
      await firmarYEnviar(claveEmisor, envio);
    },
  };
}

async function firmarYEnviar(claveEmisor: string, envio: Envio) {
  const par = parEmisor(claveEmisor);
  if (par.publicKey() !== envio.desde) {
    fallo("No se pudo firmar el envío.");
  }
  try {
    const origen = await servidor.loadAccount(envio.desde);
    const tx = new TransactionBuilder(origen, {
      fee: BASE_FEE,
      networkPassphrase: Networks.TESTNET,
    })
      .addOperation(
        Operation.payment({
          destination: envio.hacia,
          asset: new Asset(envio.activo.codigo, envio.activo.emisor),
          amount: cantidad(envio.monto),
        }),
      )
      .setTimeout(180)
      .build();
    tx.sign(par);
    await servidor.submitTransaction(tx);
  } catch {
    fallo("No se pudo enviar el saldo.");
  }
}
