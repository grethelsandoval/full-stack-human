import {
  archivosApagados,
  archivosSimulados,
  correoApagado,
} from "../servidor/comun/conectores.ts";
import { pasarelaDeEntorno } from "../servidor/comun/pasarela-entorno.ts";
import { dbPostgres, type Db } from "../servidor/comun/db.ts";
import { ErrorApi } from "../servidor/comun/errores.ts";
import { verificadorPollar } from "../servidor/comun/identidad-pollar.ts";
import { identificar } from "../servidor/comun/identidad.ts";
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

/** Recibe todo `/api/*`. Sin clave de Pollar, nadie tiene sesión. */
const atender = crearEnrutador(rutas, async (solicitud) => {
  const base = abrirBase();
  const reloj = () => new Date();
  const clave = process.env.POLLAR_SECRET_KEY;
  return {
    db: base,
    reloj,
    identidad: await identificar(
      base,
      solicitud,
      clave ? verificadorPollar(base, clave) : null,
      reloj(),
    ),
    ...conectores,
  };
});

export default { fetch: atender };
