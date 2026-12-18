import { dbPostgres, type Db } from "../../servidor/comun/db.ts";
import { ErrorApi } from "../../servidor/comun/errores.ts";
import { verificadorSupabase } from "../../servidor/comun/identidad.ts";
import { crearEnrutador } from "../../servidor/comun/rutas.ts";
import { activarVerificador, identificar } from "../servidor/acceso.ts";
import { RUTA_CHECK, consultaPreviaCheck } from "../servidor/check.rutas.ts";
import type { Contexto } from "../servidor/comun/contexto.ts";
import { rutas } from "../servidor/modulos.ts";

// Se conserva entre peticiones de la misma instancia.
let db: Db | undefined;

function abrirBase(): Db {
  const url = process.env.DATABASE_URL;
  if (!url) throw new ErrorApi("no_disponible", 503, "Disponible pronto.");
  return (db ??= dbPostgres(url));
}

// Sin proyecto de Supabase configurado, nadie tiene sesión.
const urlSupabase = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
activarVerificador(urlSupabase ? verificadorSupabase(urlSupabase) : null);

/** Recibe todo `/api/*` del sitio de pacientes. */
const atender = crearEnrutador<Contexto>(rutas, async (solicitud) => {
  const base = abrirBase();
  const reloj = () => new Date();
  return {
    db: base,
    reloj,
    identidad: await identificar(base, solicitud, reloj()),
  };
});

export default {
  // El navegador consulta antes de enviar el check desde el origen de la app.
  fetch: (solicitud: Request) =>
    solicitud.method === "OPTIONS" &&
    new URL(solicitud.url).pathname === RUTA_CHECK
      ? consultaPreviaCheck(solicitud)
      : atender(solicitud),
};
