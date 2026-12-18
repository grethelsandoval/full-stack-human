import {
  archivosApagados,
  archivosSimulados,
  correoApagado,
} from "../servidor/comun/conectores.ts";
import { pasarelaDeEntorno } from "../servidor/comun/pasarela-entorno.ts";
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
// En producción no hay correo ni archivos simulados: parecería que el mensaje
// salió o que la foto quedó guardada. El correo sigue apagado hasta elegir
// proveedor (P10). La pasarela se elige en `pasarelaDeEntorno`.
const publicado = process.env.VERCEL_ENV === "production";
const conectores = {
  pasarela: pasarelaDeEntorno(),
  correo: correoApagado(),
  archivos:
    !publicado && process.env.ARCHIVOS_SIMULADOS === "si"
      ? archivosSimulados()
      : archivosApagados(),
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
