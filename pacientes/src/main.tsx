import React from "react";
import ReactDOM from "react-dom/client";
import { Pronto, Sitio } from "./Marco";

const configurado = Boolean(import.meta.env.VITE_SUPABASE_URL);
const urlApp = import.meta.env.VITE_URL_APP || undefined;

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {configurado ? <Sitio urlApp={urlApp} /> : <Pronto />}
  </React.StrictMode>,
);
