/**
 * Qué pasarela usa este proceso. USDC va al escrow de testnet solo si
 * están sus variables. BOB y ARS siguen como hasta ahora.
 */
import {
  pasarelaApagada,
  pasarelaSimulada,
  type Pasarela,
} from "./conectores.ts";
import type { ActivoEscrow } from "./escrow.ts";
import { escrowTrustless } from "./escrow-trustless.ts";
import { pasarelaUsdc } from "./pasarela-usdc.ts";

const HORIZON = "https://horizon-testnet.stellar.org";

/** Los pagos simulados solo corren si `PAGOS_SIMULADOS=si`. */
function pasarelaDeHoy(): Pasarela {
  return process.env.PAGOS_SIMULADOS === "si" ? pasarelaSimulada() : pasarelaApagada();
}

function emisorDeTestnet() {
  if (process.env.STELLAR_RED !== "testnet") return null;
  if (!process.env.TRUSTLESS_WORK_API_KEY) return null;
  if (!process.env.FSH_STELLAR_CLAVE_PLATAFORMA) return null;
  if (!process.env.FSH_STELLAR_CLAVE_RESOLUTOR) return null;
  const emisor = process.env.FSH_USDC_EMISOR;
  if (!emisor) return null;
  return emisor;
}

function redDeTestnet() {
  return {
    async tieneLinea(cuenta: string, activo: ActivoEscrow) {
      let respuesta: Response;
      try {
        respuesta = await fetch(`${HORIZON}/accounts/${encodeURIComponent(cuenta)}`);
      } catch {
        throw new Error("No se pudo consultar la línea de confianza.");
      }
      if (respuesta.status === 404) return false;
      if (!respuesta.ok) throw new Error("No se pudo consultar la línea de confianza.");
      const cuerpo = (await respuesta.json()) as {
        balances?: { asset_code?: string; asset_issuer?: string }[];
      };
      return (cuerpo.balances ?? []).some(
        (linea) =>
          linea.asset_code === activo.codigo && linea.asset_issuer === activo.emisor,
      );
    },
  };
}

function compuesta(usdc: Pasarela, resto: Pasarela): Pasarela {
  const esUsdc = (moneda: string) => moneda === "USDC";
  return {
    cobrar: (datos) => (esUsdc(datos.moneda) ? usdc.cobrar(datos) : resto.cobrar(datos)),
    async consultar(clave, cobroId) {
      const deUsdc = await usdc.consultar(clave, cobroId);
      return deUsdc ?? resto.consultar(clave);
    },
    liberar: (datos) =>
      esUsdc(datos.moneda) ? usdc.liberar(datos) : resto.liberar(datos),
    devolver: (datos) =>
      esUsdc(datos.moneda) ? usdc.devolver(datos) : resto.devolver(datos),
  };
}

export function pasarelaDeEntorno(): Pasarela {
  const resto = pasarelaDeHoy();
  const emisor = emisorDeTestnet();
  if (!emisor) return resto;
  return compuesta(
    pasarelaUsdc({
      escrow: escrowTrustless(),
      red: redDeTestnet(),
      activo: { codigo: "USDC", emisor },
    }),
    resto,
  );
}
