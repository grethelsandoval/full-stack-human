import {
  archivosSimulados,
  correoSimulado,
  pasarelaApagada,
  pasarelaSimulada,
} from "../servidor/comun/conectores.ts";
import { dbPostgres, type Db } from "../servidor/comun/db.ts";
import { ErrorApi } from "../servidor/comun/errores.ts";
import {
  identificar,
  verificadorSupabase,
  type Verificador,
} from "../servidor/comun/identidad.ts";
import { crearEnrutador } from "../servidor/comun/rutas.ts";
import { rutas } from "../servidor/modulos.ts";

// Se conservan entre peticiones de la misma instancia.
let db: Db | undefined;
const conectores = {
  pasarela:
    process.env.PAGOS_SIMULADOS === "si"
      ? pasarelaSimulada()
      : pasarelaApagada(),
  correo: correoSimulado(),
  archivos: archivosSimulados(),
};

function abrirBase(): Db {
  const url = process.env.DATABASE_URL;
  if (!url) throw new ErrorApi("no_disponible", 503, "Disponible pronto.");
  return (db ??= dbPostgres(url));
}

// Sin proyecto de Supabase configurado, nadie tiene sesión.
const urlSupabase = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
const verificador: Verificador | null = urlSupabase
  ? verificadorSupabase(urlSupabase)
  : null;

/** Recibe todo `/api/*`. */
const atender = crearEnrutador(rutas, async (solicitud) => {
  const base = abrirBase();
  const reloj = () => new Date();
  return {
    db: base,
    reloj,
    identidad: await identificar(base, solicitud, verificador, reloj()),
    ...conectores,
  };
});

export default { fetch: atender };
