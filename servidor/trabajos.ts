// Una llamada ejecuta los trabajos de cada módulo. Si uno falla, siguen los demás.
import { createHash, timingSafeEqual } from "node:crypto";
import { ruta, type ContextoMinimo, type Ruta } from "./comun/rutas.ts";
import type { Trabajo } from "./comun/tipos.ts";

/** Clave propia de estas llamadas. No es la de una persona. */
export const VARIABLE_CLAVE = "FSH_CLAVE_TRABAJOS";
export const RUTA_TRABAJOS = "/api/trabajos";

/**
 * Tope de cada trabajo. El cron llama cada minuto: uno que se cuelga no se
 * queda con el resto de la vuelta.
 */
export const TIEMPO_MAXIMO_MS = 10_000;

export type ResultadoTrabajo = "listo" | "fallo";

interface Informe {
  nombre: string;
  resultado: ResultadoTrabajo;
}

function tokenBearer(cabeceras: Headers): string | null {
  const valor = cabeceras.get("authorization");
  if (!valor) return null;
  const espacio = valor.indexOf(" ");
  if (espacio <= 0) return null;
  const tipo = valor.slice(0, espacio);
  const token = valor.slice(espacio + 1).trim();
  if (tipo.toLowerCase() !== "bearer" || token === "") return null;
  return token;
}

function mismaClave(recibida: string, esperada: string) {
  const a = createHash("sha256").update(recibida).digest();
  const b = createHash("sha256").update(esperada).digest();
  return timingSafeEqual(a, b);
}

/** La clave del entorno coincide con `Authorization: Bearer`. Sin ella, no. */
export function autorizaTrabajos(cabeceras: Headers): boolean {
  const esperada = process.env[VARIABLE_CLAVE];
  const recibida = tokenBearer(cabeceras);
  if (!esperada || !recibida) return false;
  return mismaClave(recibida, esperada);
}

// En un mismo proceso las vueltas van una detrás de otra. En dos procesos, la
// base no repite avisos ni liberaciones: cada efecto tiene su clave.
let cola: Promise<void> = Promise.resolve();

function enOrden<T>(hacer: () => Promise<T>): Promise<T> {
  const turno = cola.then(hacer, hacer);
  cola = turno.then(
    () => undefined,
    () => undefined,
  );
  return turno;
}

async function conTope(promesa: Promise<void>, ms: number) {
  let temporizador: ReturnType<typeof setTimeout> | undefined;
  const limite = new Promise<never>((_, rechazar) => {
    temporizador = setTimeout(() => rechazar(new Error("tiempo")), ms);
  });
  try {
    await Promise.race([promesa, limite]);
  } finally {
    if (temporizador) clearTimeout(temporizador);
  }
}

/**
 * Ejecuta cada trabajo con un tiempo máximo. Un fallo se anota y la vuelta
 * sigue. Dos llamadas a la vez en este proceso no se mezclan.
 */
export function ejecutarTrabajos<C>(
  contexto: C,
  trabajos: readonly Trabajo<C>[],
  tiempoMaximoMs = TIEMPO_MAXIMO_MS,
): Promise<Informe[]> {
  return enOrden(async () => {
    const informes: Informe[] = [];
    for (const trabajo of trabajos) {
      const ejecucion = trabajo.ejecutar(contexto);
      // Si el tope gana, el rechazo posterior no queda suelto.
      void ejecucion.catch(() => undefined);
      try {
        await conTope(ejecucion, tiempoMaximoMs);
        informes.push({ nombre: trabajo.nombre, resultado: "listo" });
      } catch (error) {
        console.error("Un trabajo programado falló", {
          trabajo: trabajo.nombre,
          tipo: error instanceof Error ? error.name : typeof error,
        });
        informes.push({ nombre: trabajo.nombre, resultado: "fallo" });
      }
    }
    return informes;
  });
}

/** `POST /api/trabajos`, rol sistema, con la clave propia. */
export function rutasDeTrabajos<C extends ContextoMinimo>(
  trabajos: readonly Trabajo<C>[],
): Ruta<C>[] {
  return [
    ruta<C>(
      "POST",
      RUTA_TRABAJOS,
      "sistema",
      (contexto) => ejecutarTrabajos(contexto, trabajos),
      (_contexto, peticion) => autorizaTrabajos(peticion.cabeceras),
    ),
  ];
}
