import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import {
  Aviso,
  Boton,
  Campo,
  Cargando,
  Dialogo,
  ErrorConReintento,
} from "../../../src/ui";
import { puertaReal } from "../sesion";
import "./notas.css";

interface NotaApi {
  id: string;
  sesion_id: string;
  autora: string;
  creada_en: string;
  corregida_en: string | null;
  numero: number;
  texto: string;
  anterior: string | null;
}

interface SesionDeNota {
  id: string;
  etiqueta: string;
}

interface Edicion {
  id: string | null;
  numero: number | null;
  inicial: string;
  sesionId: string;
}

const AVISO_CARGA = "No pudimos cargar las notas. Inténtalo otra vez.";
const AVISO_GUARDAR = "No pudimos guardar la nota. Inténtalo otra vez.";
const AVISO_CONFLICTO =
  "Esto cambió mientras lo veías. Actualiza e inténtalo otra vez.";
const AVISO_VACIO = "Escribe algo antes de guardar.";
const AVISO_SESION = "Elige la sesión.";
const CONFIRMAR_SALIDA =
  "Hay cambios sin guardar. ¿Quieres salir sin guardar?";
const CODIGOS_SEGUROS = new Set([
  "sin_sesion",
  "sin_permiso",
  "no_encontrado",
  "conflicto",
  "no_valido",
  "no_disponible",
  "interno",
]);

class ErrorDeNotas extends Error {
  codigo = "";
}

/** Calendar date in the viewer's zone. Today also says «hoy». */
function fechaDeNota(iso: string): string {
  const fecha = new Date(iso);
  const zona = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const dia = new Intl.DateTimeFormat("en-CA", {
    timeZone: zona,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const larga = new Intl.DateTimeFormat("es", {
    timeZone: zona,
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(fecha);
  return dia.format(fecha) === dia.format(new Date()) ? `hoy · ${larga}` : larga;
}

function etiquetaDe(sesiones: SesionDeNota[], id: string): string {
  return sesiones.find((sesion) => sesion.id === id)?.etiqueta ?? id;
}

function metaDe(nota: NotaApi): string {
  const base = `${nota.autora} · ${fechaDeNota(nota.creada_en)}`;
  return nota.corregida_en
    ? `${base} · corregida ${fechaDeNota(nota.corregida_en)}`
    : base;
}

async function pedir<T>(
  ruta: string,
  init: RequestInit | undefined,
  alFallar: string,
): Promise<T> {
  const acceso = await puertaReal.token();
  const headers = new Headers(init?.headers);
  headers.set("accept", "application/json");
  if (init?.body !== undefined) headers.set("content-type", "application/json");
  if (acceso) headers.set("authorization", `Bearer ${acceso}`);
  let respuesta: Response;
  try {
    respuesta = await fetch(ruta, { ...init, headers });
  } catch {
    throw new ErrorDeNotas(alFallar);
  }
  const bruto = await respuesta.text();
  let cuerpo: unknown;
  if (bruto !== "") {
    try {
      cuerpo = JSON.parse(bruto) as unknown;
    } catch {
      cuerpo = undefined;
    }
  }
  if (!respuesta.ok) {
    const error =
      typeof cuerpo === "object" && cuerpo !== null && "error" in cuerpo
        ? (cuerpo as { error?: { codigo?: unknown; mensaje?: unknown } }).error
        : undefined;
    const codigo = typeof error?.codigo === "string" ? error.codigo : "";
    const mensaje =
      typeof error?.mensaje === "string" && CODIGOS_SEGUROS.has(codigo)
        ? error.mensaje
        : alFallar;
    const fallo = new ErrorDeNotas(mensaje);
    fallo.codigo = codigo;
    throw fallo;
  }
  return cuerpo as T;
}

function rutaLista(codigo: string): string {
  return `/api/carpetas/${encodeURIComponent(codigo)}/notas`;
}

function Tarjeta({
  nota,
  etiqueta,
  onCorregir,
}: {
  nota: NotaApi;
  etiqueta: string;
  onCorregir: () => void;
}) {
  const tituloId = useId();
  return (
    <article className="pa-nota" aria-labelledby={tituloId}>
      <div className="pa-nota-cabeza">
        <h3 id={tituloId}>{etiqueta}</h3>
        <Boton compacto variante="secundario" onClick={onCorregir}>
          Corregir
        </Boton>
      </div>
      <p className="pa-nota-meta">{metaDe(nota)}</p>
      <p className="pa-nota-texto">{nota.texto}</p>
      {nota.anterior !== null && (
        <p className="pa-nota-anterior">
          <b>Versión anterior:</b> {nota.anterior}
        </p>
      )}
    </article>
  );
}

/** "Mis notas": write, correct, and show the previous version. */
export function Notas({
  codigo,
  sesiones = [],
}: {
  codigo: string;
  sesiones?: SesionDeNota[];
}) {
  const tituloId = useId();
  const solicitud = useRef(0);
  const [recarga, setRecarga] = useState(0);
  const [vista, setVista] = useState<{
    codigo: string;
    autora: string;
    notas: NotaApi[];
  } | null>(null);
  const [fallo, setFallo] = useState<{ codigo: string; mensaje: string } | null>(
    null,
  );
  const [edicion, setEdicion] = useState<Edicion | null>(null);
  const [texto, setTexto] = useState("");
  const [errorTexto, setErrorTexto] = useState("");
  const [errorSesion, setErrorSesion] = useState("");
  const [conflicto, setConflicto] = useState("");
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const lista = vista?.codigo === codigo ? vista : null;
  const error = fallo?.codigo === codigo ? fallo.mensaje : "";
  const sucio = edicion !== null && texto !== edicion.inicial;

  useEffect(() => {
    const id = ++solicitud.current;
    let vigente = true;
    void (async () => {
      try {
        const datos = await pedir<{ autora: string; notas: NotaApi[] }>(
          rutaLista(codigo),
          undefined,
          AVISO_CARGA,
        );
        if (!vigente || id !== solicitud.current) return;
        setVista({ codigo, autora: datos.autora, notas: datos.notas });
        setFallo(null);
      } catch (errorCarga) {
        if (!vigente || id !== solicitud.current) return;
        setFallo({
          codigo,
          mensaje:
            errorCarga instanceof Error ? errorCarga.message : AVISO_CARGA,
        });
      }
    })();
    return () => {
      vigente = false;
    };
  }, [codigo, recarga]);

  useEffect(() => {
    if (!sucio) return;
    const avisar = (evento: BeforeUnloadEvent) => {
      evento.preventDefault();
      evento.returnValue = "";
    };
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [sucio]);

  function abrirNueva() {
    setEdicion({
      id: null,
      numero: null,
      inicial: "",
      sesionId: sesiones.length === 1 ? sesiones[0].id : "",
    });
    setTexto("");
    setErrorTexto("");
    setErrorSesion("");
    setConflicto("");
    setAviso("");
  }

  function abrirCorreccion(nota: NotaApi) {
    setEdicion({
      id: nota.id,
      numero: nota.numero,
      inicial: nota.texto,
      sesionId: nota.sesion_id,
    });
    setTexto(nota.texto);
    setErrorTexto("");
    setErrorSesion("");
    setConflicto("");
    setAviso("");
  }

  function cerrar() {
    if (sucio && !window.confirm(CONFIRMAR_SALIDA)) return;
    setEdicion(null);
  }

  function ponerNota(nota: NotaApi) {
    // A load that started before this save must not wipe the note.
    solicitud.current += 1;
    setVista((actual) => ({
      codigo,
      autora: nota.autora,
      notas: [
        nota,
        ...(actual?.codigo === codigo
          ? actual.notas.filter((item) => item.id !== nota.id)
          : []),
      ],
    }));
  }

  async function guardar(evento: FormEvent) {
    evento.preventDefault();
    if (!edicion || ocupado) return;
    const limpio = texto.trim();
    const faltaTexto = limpio === "";
    const faltaSesion = edicion.id === null && edicion.sesionId === "";
    setErrorTexto(faltaTexto ? AVISO_VACIO : "");
    setErrorSesion(faltaSesion ? AVISO_SESION : "");
    if (faltaTexto || faltaSesion) return;
    setOcupado(true);
    setConflicto("");
    try {
      if (edicion.id) {
        const actual = await pedir<{ nota: NotaApi }>(
          `/api/notas/${encodeURIComponent(edicion.id)}`,
          undefined,
          AVISO_GUARDAR,
        );
        if (actual.nota.numero !== edicion.numero) {
          setConflicto(AVISO_CONFLICTO);
          ponerNota(actual.nota);
          return;
        }
        const guardada = await pedir<{ nota: NotaApi }>(
          `/api/notas/${encodeURIComponent(edicion.id)}`,
          {
            method: "POST",
            body: JSON.stringify({ texto: limpio, numero: edicion.numero }),
          },
          AVISO_GUARDAR,
        );
        ponerNota(guardada.nota);
        setAviso("Nota corregida. La versión anterior se conserva.");
      } else {
        const creada = await pedir<{ nota: NotaApi }>(
          rutaLista(codigo),
          {
            method: "POST",
            body: JSON.stringify({
              sesion_id: edicion.sesionId,
              texto: limpio,
            }),
          },
          AVISO_GUARDAR,
        );
        ponerNota(creada.nota);
        setAviso("Nota guardada.");
      }
      setTexto("");
      setEdicion(null);
    } catch (errorGuardar) {
      const falloGuardar =
        errorGuardar instanceof ErrorDeNotas ? errorGuardar : null;
      if (falloGuardar?.codigo === "conflicto") {
        setConflicto(falloGuardar.message || AVISO_CONFLICTO);
        setRecarga((n) => n + 1);
        return;
      }
      setConflicto(falloGuardar?.message || AVISO_GUARDAR);
    } finally {
      setOcupado(false);
    }
  }

  const contexto = edicion
    ? [
        lista?.autora ?? "",
        fechaDeNota(
          edicion.id
            ? (lista?.notas.find((nota) => nota.id === edicion.id)?.creada_en ??
              new Date().toISOString())
            : new Date().toISOString(),
        ),
        edicion.sesionId ? etiquetaDe(sesiones, edicion.sesionId) : "",
      ]
        .filter(Boolean)
        .join(" · ")
    : "";

  return (
    <section className="pa-notas" aria-labelledby={tituloId}>
      <div className="pa-notas-cabeza">
        <h2 id={tituloId}>Mis notas</h2>
        <Boton onClick={abrirNueva}>Escribir una nota</Boton>
      </div>
      {aviso !== "" && <Aviso tono="ok">{aviso}</Aviso>}
      {error !== "" ? (
        <ErrorConReintento
          mensaje={error}
          onReintentar={() => setRecarga((n) => n + 1)}
        />
      ) : lista === null ? (
        <Cargando />
      ) : lista.notas.length === 0 ? (
        <p className="pa-notas-vacio">Todavía no escribiste notas.</p>
      ) : (
        lista.notas.map((nota) => (
          <Tarjeta
            key={nota.id}
            nota={nota}
            etiqueta={etiquetaDe(sesiones, nota.sesion_id)}
            onCorregir={() => abrirCorreccion(nota)}
          />
        ))
      )}
      {edicion && (
        <Dialogo
          titulo={edicion.id ? "Corrige tu nota" : "Escribe una nota"}
          onCerrar={cerrar}
        >
          <form className="pa-notas-form" noValidate onSubmit={guardar}>
            {contexto !== "" && <p className="pa-notas-contexto">{contexto}</p>}
            {edicion.id === null && sesiones.length !== 1 && (
              <Campo etiqueta="Sesión" error={errorSesion || undefined}>
                {(control) => (
                  <select
                    {...control}
                    value={edicion.sesionId}
                    onChange={(evento) => {
                      const sesionId = evento.target.value;
                      setEdicion((actual) =>
                        actual ? { ...actual, sesionId } : actual,
                      );
                      setErrorSesion("");
                    }}
                  >
                    <option value="">Elige la sesión</option>
                    {sesiones.map((sesion) => (
                      <option key={sesion.id} value={sesion.id}>
                        {sesion.etiqueta}
                      </option>
                    ))}
                  </select>
                )}
              </Campo>
            )}
            <Campo etiqueta="Tu nota" error={errorTexto || undefined}>
              {(control) => (
                <textarea
                  {...control}
                  rows={6}
                  value={texto}
                  placeholder="Escribe tu nota"
                  autoComplete="off"
                  onChange={(evento) => {
                    setTexto(evento.target.value);
                    setErrorTexto("");
                  }}
                />
              )}
            </Campo>
            {edicion.id && (
              <p className="pa-nota-conserva">
                La versión anterior se conserva.
              </p>
            )}
            {conflicto !== "" && <Aviso tono="error">{conflicto}</Aviso>}
            <div className="pa-notas-acciones">
              <Boton variante="secundario" onClick={cerrar}>
                Cancelar
              </Boton>
              <Boton type="submit" ocupado={ocupado}>
                Guardar nota
              </Boton>
            </div>
          </form>
        </Dialogo>
      )}
    </section>
  );
}
