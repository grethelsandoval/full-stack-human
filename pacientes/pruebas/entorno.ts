import { dbPglite } from "../../servidor/comun/db.ts";
import {
  crearEnrutador,
  type Metodo,
  type Ruta,
} from "../../servidor/comun/rutas.ts";
import {
  cerrarBase,
  crearBase,
  type Respuesta,
} from "../../pruebas/entorno.ts";
import type { Contexto, Identidad } from "../servidor/comun/contexto.ts";
import { rutas as rutasReales } from "../servidor/modulos.ts";

export type { Respuesta };

interface Opciones {
  /** Quién pide. Sin ella, nadie tiene sesión. */
  identidad?: Identidad | null;
  /** Hora inicial. El reloj solo se mueve con `avanzar`. */
  ahora?: Date | string;
  /** Solo para probar el enrutador: reemplaza las rutas reales. */
  rutas?: readonly Ruta<Contexto>[];
}

export interface Entorno {
  contexto: Contexto;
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

/** Una profesional que pasó el segundo paso. Datos inventados. */
export function profesional(
  profesionalId = "profesional-1",
  correo = "profesional1@ejemplo.com",
): Identidad {
  return { rol: "profesional", profesionalId, correo, segundoFactor: true };
}

/**
 * Servidor del sitio de pacientes en memoria, con las migraciones reales de
 * su base (`supabase/pacientes/migrations`) y sin red.
 */
export async function crearEntorno({
  identidad = null,
  ahora = "2026-12-17T12:00:00Z",
  rutas = rutasReales,
}: Opciones = {}): Promise<Entorno> {
  let hora = new Date(ahora).getTime();
  if (Number.isNaN(hora)) throw new Error(`Hora no válida: ${String(ahora)}`);
  const pglite = await crearBase("pacientes");
  const compartido = {
    db: dbPglite(pglite),
    reloj: () => new Date(hora),
  };

  const vistoPor = (quien: Identidad | null): Entorno => {
    const contexto: Contexto = { ...compartido, identidad: quien };
    const atender = crearEnrutador(rutas, () => contexto);
    return {
      contexto,
      atender,
      async pedir(metodo, ruta, cuerpo, cabeceras) {
        const respuesta = await atender(
          new Request(new URL(ruta, "https://pacientes.ejemplo.com"), {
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
