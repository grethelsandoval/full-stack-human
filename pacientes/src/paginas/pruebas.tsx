import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Lock } from "lucide-react";
import { Aviso, Boton, Carita, Cargando, ErrorConReintento } from "../../../src/ui";
import type { Emocion } from "../../../src/ui/carita";
import "./pruebas.css";

/** A test the builder answers. Real questions are not part of this build. */
export interface Instrumento {
  id: string;
  preguntas: readonly { id: string; texto: string }[];
  opciones: readonly { id: string; texto: string }[];
}

export type AlAbrir =
  | {
      estado: "bienvenida";
      venceEn: string;
      instrumentos: readonly Instrumento[];
    }
  | { estado: "vencido" | "usado" | "no_valido"; mensaje: string };

type Respuestas = Record<string, Record<string, string>>;

/** What the public page needs. Tests pass their own. */
export interface PuertaDePruebas {
  abrir(enlace: string): Promise<AlAbrir>;
  responder(enlace: string, respuestas: Respuestas): Promise<unknown>;
}

const TITULOS = {
  vencido: "Este enlace ya venció",
  usado: "Ya respondiste con este enlace",
  no_valido: "Este enlace no es válido",
} as const;

const EMOCION: Record<keyof typeof TITULOS, Emocion> = {
  vencido: "espera",
  usado: "cuida",
  no_valido: "busca",
};

const ALT: Record<keyof typeof TITULOS, string> = {
  vencido: "Carita espera con un reloj porque el enlace venció",
  usado: "Carita cuida con un candado el enlace que ya se usó",
  no_valido: "Carita busca el enlace y no lo encuentra",
};

const NOMBRE: Record<string, string> = {
  bessi: "BESSI",
  bigfive: "Big Five",
};

function mensajeDe(error: unknown, respaldo: string) {
  return error instanceof Error && error.message ? error.message : respaldo;
}

async function leerCuerpo(respuesta: Response): Promise<unknown> {
  return respuesta.json().catch(() => null);
}

function mensajeApi(cuerpo: unknown, respaldo: string) {
  if (typeof cuerpo !== "object" || cuerpo === null) return respaldo;
  const error = (cuerpo as { error?: { mensaje?: unknown } }).error;
  return typeof error?.mensaje === "string" && error.mensaje ? error.mensaje : respaldo;
}

const puertaReal: PuertaDePruebas = {
  async abrir(enlace) {
    const respuesta = await fetch("/api/pruebas", {
      headers: { "fsh-enlace": enlace },
      cache: "no-store",
    });
    const cuerpo = await leerCuerpo(respuesta);
    if (!respuesta.ok) {
      throw new Error(
        mensajeApi(cuerpo, "No pudimos abrir el enlace. Inténtalo otra vez."),
      );
    }
    return cuerpo as AlAbrir;
  },
  async responder(enlace, respuestas) {
    const respuesta = await fetch("/api/pruebas", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "fsh-enlace": enlace,
      },
      body: JSON.stringify({ respuestas }),
      cache: "no-store",
    });
    const cuerpo = await leerCuerpo(respuesta);
    if (!respuesta.ok) {
      throw new Error(
        mensajeApi(cuerpo, "No pudimos guardar tus respuestas. Inténtalo otra vez."),
      );
    }
    return cuerpo;
  },
};

type Paso = {
  instrumento: Instrumento;
  indiceInstrumento: number;
  pregunta: Instrumento["preguntas"][number];
  indicePregunta: number;
};

function pasosDe(instrumentos: readonly Instrumento[]): Paso[] {
  return instrumentos.flatMap((instrumento, indiceInstrumento) =>
    instrumento.preguntas.map((pregunta, indicePregunta) => ({
      instrumento,
      indiceInstrumento,
      pregunta,
      indicePregunta,
    })),
  );
}

function Franja() {
  return (
    <div className="pa-pruebas-franja" aria-hidden="true">
      <span />
      <span />
      <span />
      <span />
      <span />
    </div>
  );
}

function NotaPrivacidad() {
  return (
    <p className="pa-pruebas-nota">
      <Lock size={18} aria-hidden="true" />
      Solo las ve quien te acompaña en un módulo.
    </p>
  );
}

type Fase =
  | { tipo: "cargando" }
  | { tipo: "error"; mensaje: string }
  | { tipo: "aviso"; clave: keyof typeof TITULOS; mensaje: string }
  | { tipo: "bienvenida"; instrumentos: readonly Instrumento[] }
  | {
      tipo: "pregunta";
      instrumentos: readonly Instrumento[];
      indice: number;
      respuestas: Respuestas;
    }
  | { tipo: "final"; cuantas: number };

function faseDe(respuesta: AlAbrir): Fase {
  if (respuesta.estado === "bienvenida") {
    if (respuesta.instrumentos.length === 0) {
      return {
        tipo: "error",
        mensaje: "Estas pruebas no están disponibles por ahora.",
      };
    }
    return { tipo: "bienvenida", instrumentos: respuesta.instrumentos };
  }
  return { tipo: "aviso", clave: respuesta.estado, mensaje: respuesta.mensaje };
}

/** Public page of a one-time test link. The secret is never written on screen. */
export function PaginaPruebas({
  enlace,
  puerta = puertaReal,
}: {
  enlace: string;
  puerta?: PuertaDePruebas;
}) {
  const [fase, setFase] = useState<Fase>({ tipo: "cargando" });
  const [intento, setIntento] = useState(0);
  const [guardando, setGuardando] = useState(false);
  const [fallo, setFallo] = useState("");
  const ciclo = useRef(0);
  const leyendaRef = useRef<HTMLLegendElement>(null);
  const avanceId = useId();
  const indice = fase.tipo === "pregunta" ? fase.indice : -1;

  useEffect(() => {
    const id = ++ciclo.current;
    let cancelado = false;
    puerta.abrir(enlace).then(
      (respuesta) => {
        if (!cancelado && ciclo.current === id) setFase(faseDe(respuesta));
      },
      (error: unknown) => {
        if (cancelado || ciclo.current !== id) return;
        setFase({
          tipo: "error",
          mensaje: mensajeDe(error, "No pudimos abrir el enlace. Inténtalo otra vez."),
        });
      },
    );
    return () => {
      cancelado = true;
    };
  }, [enlace, puerta, intento]);

  useEffect(() => {
    if (indice >= 0) leyendaRef.current?.focus();
  }, [indice]);

  function reintentar() {
    setFallo("");
    setFase({ tipo: "cargando" });
    setIntento((valor) => valor + 1);
  }

  if (fase.tipo === "cargando") {
    return (
      <section className="pa-pruebas">
        <h1>Pruebas</h1>
        <Cargando texto="Abriendo el enlace…" />
      </section>
    );
  }

  if (fase.tipo === "error") {
    return (
      <section className="pa-pruebas">
        <ErrorConReintento mensaje={fase.mensaje} onReintentar={reintentar} />
      </section>
    );
  }

  if (fase.tipo === "aviso") {
    return (
      <section className="pa-pruebas">
        <Franja />
        <div className="pa-pruebas-hero">
          <Carita emocion={EMOCION[fase.clave]} alt={ALT[fase.clave]} ancho={160} />
          <div className="pa-pruebas-texto">
            <h1>{TITULOS[fase.clave]}</h1>
            <p>{fase.mensaje}</p>
          </div>
        </div>
      </section>
    );
  }

  if (fase.tipo === "final") {
    const titulo =
      fase.cuantas === 2
        ? "Listo, terminaste las dos pruebas"
        : fase.cuantas === 1
          ? "Listo, terminaste la prueba"
          : "Listo, terminaste las pruebas";
    return (
      <section className="pa-pruebas">
        <Franja />
        <div className="pa-pruebas-hero">
          <Carita
            emocion="feliz"
            alt="Carita feliz porque terminaste las pruebas"
            ancho={160}
          />
          <div className="pa-pruebas-texto">
            <h1>{titulo}</h1>
            <p>
              Vuelve a tu sesión en Google Meet. Tu profesional te da la
              devolución en tus sesiones.
            </p>
            <Aviso>
              En tu perfil verás solo «Completado» y la fecha.
            </Aviso>
            <p>Ya puedes cerrar esta página.</p>
          </div>
        </div>
      </section>
    );
  }

  if (fase.tipo === "bienvenida") {
    return (
      <section className="pa-pruebas">
        <Franja />
        <div className="pa-pruebas-hero">
          <Carita
            emocion="guia"
            alt="Carita guía con audífonos, lista para acompañarte en las pruebas"
            ancho={180}
          />
          <div className="pa-pruebas-texto">
            <h1>Dos pruebas para tu primera sesión</h1>
            <p>
              Son BESSI y Big Five. No hay respuestas buenas ni malas: ayudan
              a tu profesional a acompañarte mejor.
            </p>
            <p>
              Respóndelas ahora, en tu sesión. Tu profesional está contigo por
              si tienes dudas.
            </p>
            <NotaPrivacidad />
            <Boton
              onClick={() =>
                setFase({
                  tipo: "pregunta",
                  instrumentos: fase.instrumentos,
                  indice: 0,
                  respuestas: {},
                })
              }
            >
              Empezar
            </Boton>
          </div>
        </div>
      </section>
    );
  }

  const actual: Extract<Fase, { tipo: "pregunta" }> = fase;
  const pasos = pasosDe(actual.instrumentos);
  const paso = pasos[actual.indice];
  if (!paso) {
    return (
      <section className="pa-pruebas">
        <ErrorConReintento
          mensaje="Estas pruebas no están disponibles por ahora."
          onReintentar={reintentar}
        />
      </section>
    );
  }
  const elegida = actual.respuestas[paso.instrumento.id]?.[paso.pregunta.id] ?? "";
  const esUltima = actual.indice === pasos.length - 1;
  const totalPruebas = actual.instrumentos.length;
  const nombre = NOMBRE[paso.instrumento.id];
  const etiqueta = nombre
    ? `Prueba ${paso.indiceInstrumento + 1} de ${totalPruebas} · ${nombre}`
    : `Prueba ${paso.indiceInstrumento + 1} de ${totalPruebas}`;
  const avance = `Pregunta ${paso.indicePregunta + 1} de ${paso.instrumento.preguntas.length}`;
  const porcentaje = Math.round(
    ((paso.indicePregunta + 1) / paso.instrumento.preguntas.length) * 100,
  );

  function elegir(opcionId: string) {
    setFase({
      tipo: "pregunta",
      instrumentos: actual.instrumentos,
      indice: actual.indice,
      respuestas: {
        ...actual.respuestas,
        [paso.instrumento.id]: {
          ...actual.respuestas[paso.instrumento.id],
          [paso.pregunta.id]: opcionId,
        },
      },
    });
  }

  async function siguiente() {
    if (!elegida) return;
    if (!esUltima) {
      setFallo("");
      setFase({
        tipo: "pregunta",
        instrumentos: actual.instrumentos,
        indice: actual.indice + 1,
        respuestas: actual.respuestas,
      });
      return;
    }
    setGuardando(true);
    setFallo("");
    try {
      await puerta.responder(enlace, actual.respuestas);
      setFase({ tipo: "final", cuantas: actual.instrumentos.length });
    } catch (error) {
      setFallo(
        mensajeDe(error, "No pudimos guardar tus respuestas. Inténtalo otra vez."),
      );
    } finally {
      setGuardando(false);
    }
  }

  return (
    <section className="pa-pruebas">
      <Franja />
      <div className="pa-pruebas-avance">
        <p>{etiqueta}</p>
        <p id={avanceId}>{avance}</p>
        <div
          className="pa-pruebas-barra"
          role="progressbar"
          aria-valuemin={1}
          aria-valuemax={paso.instrumento.preguntas.length}
          aria-valuenow={paso.indicePregunta + 1}
          aria-labelledby={avanceId}
        >
          <span style={{ width: `${porcentaje}%` }} />
        </div>
      </div>
      <fieldset className="pa-pruebas-opciones">
        <legend ref={leyendaRef} tabIndex={-1}>
          {paso.pregunta.texto}
        </legend>
        {paso.instrumento.opciones.map((opcion) => (
          <label className="pa-pruebas-opcion" key={opcion.id}>
            <input
              type="radio"
              name={paso.pregunta.id}
              value={opcion.id}
              checked={elegida === opcion.id}
              onChange={() => elegir(opcion.id)}
            />
            {opcion.texto}
          </label>
        ))}
      </fieldset>
      {fallo && <p role="alert">{fallo}</p>}
      <div className="pa-pruebas-nav">
        <Boton
          variante="secundario"
          onClick={() => {
            setFallo("");
            if (actual.indice === 0) {
              setFase({ tipo: "bienvenida", instrumentos: actual.instrumentos });
              return;
            }
            setFase({
              tipo: "pregunta",
              instrumentos: actual.instrumentos,
              indice: actual.indice - 1,
              respuestas: actual.respuestas,
            });
          }}
        >
          <span aria-hidden="true">← </span>
          Anterior
        </Boton>
        <Boton disabled={!elegida} ocupado={guardando} onClick={() => void siguiente()}>
          Siguiente
        </Boton>
      </div>
      <NotaPrivacidad />
    </section>
  );
}

export function TextoBienvenida({ accion }: { accion?: ReactNode }) {
  return (
    <div className="pa-pruebas-texto">
      <h2>Dos pruebas para tu primera sesión</h2>
      <p>
        Son BESSI y Big Five. No hay respuestas buenas ni malas: ayudan a tu
        profesional a acompañarte mejor.
      </p>
      <p>
        Respóndelas ahora, en tu sesión. Tu profesional está contigo por si
        tienes dudas.
      </p>
      <NotaPrivacidad />
      {accion}
    </div>
  );
}
