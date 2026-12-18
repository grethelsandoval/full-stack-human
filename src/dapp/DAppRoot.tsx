import { lazy, Suspense, useState } from "react";
import { hayServidor } from "../cliente/modo";
import DApp from "./DApp";

const DAppLocal = lazy(() => import("./DAppLocal"));

export default function DAppRoot() {
  const [servidor] = useState(() => hayServidor());
  if (servidor) return <DApp escrowConfigured={false} />;
  return (
    <Suspense
      fallback={
        <div className="fa-app">
          <p className="ui-cargando" role="status">
            Cargando…
          </p>
        </div>
      }
    >
      <DAppLocal />
    </Suspense>
  );
}
