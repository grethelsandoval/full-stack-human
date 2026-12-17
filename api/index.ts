import {
  archivosSimulados,
  correoSimulado,
  pasarelaApagada,
  pasarelaSimulada,
} from "../servidor/comun/conectores.ts";
import { dbPostgres, type Db } from "../servidor/comun/db.ts";
import { ErrorApi } from "../servidor/comun/errores.ts";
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

/** Recibe todo `/api/*`. */
const atender = crearEnrutador(rutas, () => ({
  db: abrirBase(),
  reloj: () => new Date(),
  // Nadie tiene sesión hasta que exista el registro de identidad.
  identidad: null,
  ...conectores,
}));

export default { fetch: atender };
