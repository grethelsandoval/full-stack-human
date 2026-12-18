import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { afterAll } from "vitest";
import {
  archivosSimulados,
  correoSimulado,
  pasarelaSimulada,
  type ArchivosSimulados,
  type CorreoSimulado,
  type PasarelaSimulada,
} from "../servidor/comun/conectores.ts";
import { dbPglite } from "../servidor/comun/db.ts";
import {
  crearEnrutador,
  type Metodo,
  type Ruta,
} from "../servidor/comun/rutas.ts";
import type { Contexto, Identidad } from "../servidor/comun/tipos.ts";
import { rutas as rutasReales } from "../servidor/modulos.ts";

interface Opciones {
  /** Qué migraciones usa. */
  base?: "app" | "pacientes";
  /** Quién pide. Sin ella, nadie tiene sesión. */
  identidad?: Identidad | null;
  /** Hora inicial. El reloj solo se mueve con `avanzar`. */
  ahora?: Date | string;
  /** Solo para probar el enrutador: reemplaza las rutas reales. */
  rutas?: readonly Ruta[];
}

export interface Respuesta {
  estado: number;
  /** Cuerpo JSON ya leído, o `undefined` si no hay. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- cada prueba comprueba su forma
  cuerpo: any;
  cabeceras: Headers;
}

export interface Entorno {
  contexto: Contexto & {
    pasarela: PasarelaSimulada;
    correo: CorreoSimulado;
    archivos: ArchivosSimulados;
  };
  /** Un `cuerpo` de texto se envía tal cual; lo demás, como JSON. */
  pedir(
    metodo: Metodo,
    ruta: string,
    cuerpo?: unknown,
    cabeceras?: Record<string, string>,
  ): Promise<Respuesta>;
  /** El servidor como función, para reemplazar `fetch` en las pantallas. */
  atender(solicitud: Request): Promise<Response>;
  /** El mismo entorno, con los mismos datos y reloj, visto por otra persona. */
  como(identidad: Identidad | null): Entorno;
  avanzar(ms: number): void;
  /** Libera la memoria. Al final de cada archivo se hace solo. */
  cerrar(): Promise<void>;
}

const abiertas = new Set<PGlite>();
/** Cierra una base creada con `crearBase`. */
export const cerrarBase = async (base: PGlite) => {
  if (abiertas.delete(base)) await base.close();
};
afterAll(async () => {
  for (const base of [...abiertas]) await cerrarBase(base);
});

// Los roles y permisos que Supabase ya trae en un proyecto nuevo.
const COMO_SUPABASE = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public
    grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public
    grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public
    grant execute on functions to anon, authenticated, service_role;
`;

/** Postgres en memoria con las migraciones de una de las dos bases. Se cierra sola al final del archivo. */
export async function crearBase(nombre: "app" | "pacientes") {
  const base = await PGlite.create({ extensions: { btree_gist } });
  abiertas.add(base);
  await base.exec(COMO_SUPABASE);
  const carpeta = resolve(process.cwd(), "supabase", nombre, "migrations");
  const archivos = existsSync(carpeta)
    ? readdirSync(carpeta)
        .filter((a) => a.endsWith(".sql"))
        .sort()
    : [];
  for (const archivo of archivos) {
    await base.exec(readFileSync(join(carpeta, archivo), "utf8"));
  }
  return base;
}

/** Servidor completo en memoria, con las migraciones reales y sin red. */
export async function crearEntorno({
  base = "app",
  identidad = null,
  ahora = "2026-12-17T12:00:00Z",
  rutas = rutasReales,
}: Opciones = {}): Promise<Entorno> {
  let hora = new Date(ahora).getTime();
  if (Number.isNaN(hora)) throw new Error(`Hora no válida: ${String(ahora)}`);
  const pglite = await crearBase(base);
  const compartido = {
    db: dbPglite(pglite),
    reloj: () => new Date(hora),
    pasarela: pasarelaSimulada(),
    correo: correoSimulado(),
    archivos: archivosSimulados(),
  };

  const vistoPor = (quien: Identidad | null): Entorno => {
    const contexto = { ...compartido, identidad: quien };
    const atender = crearEnrutador(rutas, () => contexto);
    return {
      contexto,
      atender,
      async pedir(metodo, ruta, cuerpo, cabeceras) {
        const respuesta = await atender(
          new Request(new URL(ruta, "https://app.ejemplo.com"), {
            method: metodo,
            headers: { "content-type": "application/json", ...cabeceras },
            body:
              cuerpo === undefined || typeof cuerpo === "string"
                ? cuerpo
                : JSON.stringify(cuerpo),
          }),
        );
        const texto = await respuesta.text();
        return {
          estado: respuesta.status,
          cuerpo: texto === "" ? undefined : JSON.parse(texto),
          cabeceras: respuesta.headers,
        };
      },
      como: vistoPor,
      avanzar: (ms) => void (hora += ms),
      cerrar: () => cerrarBase(pglite),
    };
  };
  return vistoPor(identidad);
}
