import { PollarProvider } from "@pollar/react";
import { development, TrustlessWorkConfig } from "@trustless-work/escrow";
import DApp from "./DApp";
import { env, NETWORK } from "./config";
import { useDatosLocales } from "./datos/local";
import { registrarDatosLocales } from "./datos/puente-local";
import Login from "./screens/Login";

registrarDatosLocales(useDatosLocales);

/** Proveedores de la billetera y el escrow. Solo se descarga sin servidor. */
export default function DAppLocal() {
  if (!env.pollarKey) {
    return (
      <div className="fa-app">
        <Login configured={false} onLogin={() => undefined} />
      </div>
    );
  }
  return (
    <PollarProvider client={{ apiKey: env.pollarKey, stellarNetwork: NETWORK }}>
      <TrustlessWorkConfig
        baseURL={development}
        apiKey={env.trustlessWorkKey ?? ""}
      >
        <DApp escrowConfigured={Boolean(env.trustlessWorkKey)} />
      </TrustlessWorkConfig>
    </PollarProvider>
  );
}
