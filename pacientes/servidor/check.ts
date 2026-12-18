import { validarMensaje } from "../../compartido/contrato.ts";
import { noValido } from "../../servidor/comun/errores.ts";
import {
  CHECK_VERSION,
  QUESTIONS,
  SCALE,
  scoreResponses,
  type CheckScores,
} from "../../src/dapp/humanStackCheck.ts";
import type { Contexto } from "./comun/contexto.ts";

/** Lo que envía el navegador: solo la versión y los 10 valores, en orden. */
export interface EntradaCheck {
  version: string;
  respuestas: number[];
}

/** El check de un builder, tal como lo devuelve el sitio. */
export interface CheckGuardado {
  version: string;
  respuestas: number[];
  /** Puntaje por capa, calculado aquí con la misma función que la app. */
  resultado: CheckScores;
  completado_en: string;
}

const VALORES = new Set(SCALE.map((opcion) => opcion.value));
const NO_VALIDO = "Revisa tus respuestas: son 10, cada una de 1 a 5.";

/** Valida el cuerpo. Un campo de más también se rechaza. */
export function leerEntradaCheck(cuerpo: unknown): EntradaCheck {
  if (typeof cuerpo !== "object" || cuerpo === null || Array.isArray(cuerpo)) {
    throw noValido(NO_VALIDO);
  }
  const campos = Object.keys(cuerpo).sort();
  if (campos.join(",") !== "respuestas,version") throw noValido(NO_VALIDO);
  const { version, respuestas } = cuerpo as Record<string, unknown>;
  if (version !== CHECK_VERSION) {
    throw noValido("Esta versión del check ya no se usa. Vuelve a empezarlo.");
  }
  if (
    !Array.isArray(respuestas) ||
    respuestas.length !== QUESTIONS.length ||
    !respuestas.every((v) => Number.isInteger(v) && VALORES.has(v))
  ) {
    throw noValido(NO_VALIDO);
  }
  return { version, respuestas: [...(respuestas as number[])] };
}

const calcular = (respuestas: number[]): CheckScores =>
  scoreResponses(
    QUESTIONS.map((pregunta, i) => ({
      question_id: pregunta.id,
      dimension: pregunta.dimension,
      response_value: respuestas[i],
      timestamp: "",
    })),
  );

/**
 * Guarda el check del builder dueño del código; uno nuevo reemplaza al
 * anterior. En la misma transacción avisa a la app que está completado:
 * solo el estado y la fecha, nunca las respuestas.
 */
export async function guardarCheck(
  { db, reloj }: Pick<Contexto, "db" | "reloj">,
  codigo: string,
  entrada: EntradaCheck,
): Promise<CheckGuardado> {
  const completado = reloj();
  const resultado = calcular(entrada.respuestas);
  const aviso = validarMensaje("a_app", {
    tipo: "estado_prueba",
    codigo,
    prueba: "check",
    estado: "completado",
    fecha: completado.toISOString(),
  });
  if (!aviso.ok) throw new Error(`Aviso a la app no válido: ${aviso.motivo}`);
  const { tipo, ...datos } = aviso.mensaje;

  await db.transaccion(async (tx) => {
    await tx.consultar(
      `insert into checks (codigo, version, respuestas, resultado, completado_en)
       values ($1, $2, $3, $4, $5)
       on conflict (codigo) do update set version = excluded.version,
         respuestas = excluded.respuestas, resultado = excluded.resultado,
         completado_en = excluded.completado_en`,
      [codigo, entrada.version, entrada.respuestas, resultado, completado],
    );
    await tx.consultar(
      "insert into mensajes_salida (tipo, datos, creado_en) values ($1, $2, $3)",
      [tipo, datos, completado],
    );
  });
  return {
    version: entrada.version,
    respuestas: entrada.respuestas,
    resultado,
    completado_en: completado.toISOString(),
  };
}

/** El check del builder dueño del código, o `null` si no lo hizo. */
export async function leerCheck(
  { db }: Pick<Contexto, "db">,
  codigo: string,
): Promise<CheckGuardado | null> {
  const [fila] = await db.consultar<{
    version: string;
    respuestas: number[];
    resultado: CheckScores;
    completado_en: Date;
  }>(
    "select version, respuestas, resultado, completado_en from checks where codigo = $1",
    [codigo],
  );
  return fila
    ? { ...fila, completado_en: fila.completado_en.toISOString() }
    : null;
}
