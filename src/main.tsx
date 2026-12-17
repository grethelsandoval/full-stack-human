import React, { Suspense } from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import LazyDApp from "./dapp/LazyDApp";
import { isDAppPath } from "./dapp/routes";
import "./index.css";
import "./dapp/dapp.css";

// Cada panel se descarga aparte, solo al abrir su dirección.
const paneles = {
  "/profesional": React.lazy(() => import("./profesional/Profesional")),
  "/admin": React.lazy(() => import("./admin/Admin")),
};
// Página pública de un certificado: se abre sin entrar a la app.
const publicas = {
  verificar: React.lazy(() => import("./verificar/Verificar")),
};

function elegir(pathname: string) {
  if (isDAppPath(pathname)) return <LazyDApp />;
  if (pathname.startsWith("/verificar/")) return diferido(publicas.verificar);
  const base = (Object.keys(paneles) as (keyof typeof paneles)[]).find(
    (b) => pathname === b || pathname.startsWith(`${b}/`),
  );
  if (!base) return <App />;
  return diferido(paneles[base]);
}

function diferido(Pagina: React.ComponentType) {
  return (
    <Suspense
      fallback={
        <p className="ui-cargando" role="status">
          Cargando…
        </p>
      }
    >
      {React.createElement(Pagina)}
    </Suspense>
  );
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>{elegir(window.location.pathname)}</React.StrictMode>,
);
