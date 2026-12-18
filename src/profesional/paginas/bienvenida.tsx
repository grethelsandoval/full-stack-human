import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import type { PropsPagina } from "../../panel/Marco";
import { ErrorDePeticion, useDatos } from "../../panel/usarDatos";
import { Aviso, Boton, Campo, Cargando, ErrorConReintento } from "../../ui";
import "./bienvenida.css";

const IDIOMAS = ["Español", "Inglés", "Portugués", "Francés"] as const;
const MAXIMO_FOTO = 5 * 1024 * 1024;
const FOTO_NO_SIRVE =
  "Ese archivo no sirve: no es una imagen o pesa demasiado. Elige otro. Lo demás que escribiste sigue aquí.";
const FALTA_FOTO = "Agrega tu foto para que te reconozcan.";

export interface PerfilCargado {
  estado: "invitada" | "activa" | "baja";
  nombre: string | null;
  biografia: string | null;
  idiomas: string[];
  zona: string | null;
  salaMeet: string | null;
  fotoUrl: string | null;
  fotoEstado: "sin_foto" | "lista" | "no_disponible";
}

interface Errores {
  nombre: string;
  foto: string;
  biografia: string;
  idiomas: string;
}

const SIN_ERRORES: Errores = {
  nombre: "",
  foto: "",
  biografia: "",
  idiomas: "",
};

const ZONAS =
  typeof Intl.supportedValuesOf === "function"
    ? Intl.supportedValuesOf("timeZone")
    : ["America/La_Paz"];

function aBase64(bytes: Uint8Array) {
  let binario = "";
  const paso = 0x8000;
  for (let i = 0; i < bytes.length; i += paso) {
    binario += String.fromCharCode(...bytes.subarray(i, i + paso));
  }
  return btoa(binario);
}

function campoDe(mensaje: string): keyof Errores | null {
  if (
    mensaje.startsWith("Escribe tu nombre") ||
    mensaje === "Tu nombre es demasiado largo."
  ) {
    return "nombre";
  }
  if (
    mensaje === FALTA_FOTO ||
    mensaje === FOTO_NO_SIRVE ||
    mensaje === "La foto no está disponible por ahora."
  ) {
    return "foto";
  }
  if (
    mensaje === "Cuenta algo sobre ti." ||
    mensaje.startsWith("La biografía")
  ) {
    return "biografia";
  }
  if (
    mensaje.startsWith("Elige al menos un idioma") ||
    mensaje.startsWith("Elige un idioma")
  ) {
    return "idiomas";
  }
  return null;
}

function iniciales(nombre: string) {
  const partes = nombre.trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return "?";
  return partes
    .slice(0, 2)
    .map((parte) => parte[0]?.toUpperCase() ?? "")
    .join("");
}

/** Foto, nombre, biografía e idiomas, con la vista previa del prototipo. */
export function FormularioProfesional({
  pedir,
  perfil,
  ceja,
  titulo,
  conCuenta = false,
  onListo,
  onCancelar,
}: {
  pedir: PropsPagina["pedir"];
  perfil: PerfilCargado;
  ceja: string;
  titulo: string;
  /** Zona horaria y sala de Meet: solo en Mi perfil. */
  conCuenta?: boolean;
  onListo: (perfil: PerfilCargado) => void;
  onCancelar?: () => void;
}) {
  const idIdiomas = useId();
  const idErrorIdiomas = useId();
  const nombreRef = useRef<HTMLInputElement>(null);
  const fotoRef = useRef<HTMLInputElement>(null);
  const bioRef = useRef<HTMLTextAreaElement>(null);
  const idiomaRef = useRef<HTMLButtonElement>(null);
  const [nombre, setNombre] = useState(perfil.nombre ?? "");
  const [biografia, setBiografia] = useState(perfil.biografia ?? "");
  const [idiomas, setIdiomas] = useState<string[]>(perfil.idiomas);
  const [zona, setZona] = useState(perfil.zona ?? "");
  const [sala, setSala] = useState(perfil.salaMeet ?? "");
  const [archivo, setArchivo] = useState<File | null>(null);
  const [vistaLocal, setVistaLocal] = useState<string | null>(null);
  const [errores, setErrores] = useState<Errores>(SIN_ERRORES);
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    if (!archivo) return;
    let vigente = true;
    const lector = new FileReader();
    lector.onload = () => {
      if (vigente && typeof lector.result === "string") {
        setVistaLocal(lector.result);
      }
    };
    lector.readAsDataURL(archivo);
    return () => {
      vigente = false;
    };
  }, [archivo]);

  const fotoMostrada = vistaLocal ?? perfil.fotoUrl;
  const nombreVisible = nombre.trim() || "Tu nombre";
  const bioVisible = biografia.trim() || "Aquí aparecerá tu biografía.";
  const idiomasVisibles =
    idiomas.length > 0 ? idiomas.join(", ") : "Elige un idioma";

  function elegirFoto(elegido: File | null) {
    if (elegido && elegido.size > MAXIMO_FOTO) {
      setArchivo(null);
      setVistaLocal(null);
      setErrores((previo) => ({ ...previo, foto: FOTO_NO_SIRVE }));
      return;
    }
    setArchivo(elegido);
    if (!elegido) setVistaLocal(null);
    setErrores((previo) => ({ ...previo, foto: "" }));
  }

  function validar(): Errores {
    return {
      nombre: nombre.trim() ? "" : "Escribe tu nombre.",
      foto: archivo || perfil.fotoEstado !== "sin_foto" ? "" : FALTA_FOTO,
      biografia: biografia.trim() ? "" : "Cuenta algo sobre ti.",
      idiomas: idiomas.length > 0 ? "" : "Elige al menos un idioma.",
    };
  }

  function enfocar(siguientes: Errores) {
    const destino = siguientes.nombre
      ? nombreRef
      : siguientes.foto
        ? fotoRef
        : siguientes.biografia
          ? bioRef
          : siguientes.idiomas
            ? idiomaRef
            : null;
    destino?.current?.focus();
  }

  async function alEnviar(evento: FormEvent) {
    evento.preventDefault();
    const siguientes = validar();
    setErrores(siguientes);
    setAviso("");
    if (Object.values(siguientes).some(Boolean)) {
      enfocar(siguientes);
      return;
    }
    setOcupado(true);
    try {
      const foto = archivo
        ? {
            nombre: archivo.name,
            contenido: aBase64(new Uint8Array(await archivo.arrayBuffer())),
          }
        : undefined;
      const guardado = await pedir<PerfilCargado>("/api/profesional/perfil", {
        metodo: "PUT",
        cuerpo: {
          nombre: nombre.trim(),
          biografia: biografia.trim(),
          idiomas,
          ...(foto ? { foto } : {}),
          ...(conCuenta
            ? { zona: zona || null, salaMeet: sala.trim() || null }
            : {}),
        },
      });
      onListo(guardado);
    } catch (error) {
      const mensaje =
        error instanceof ErrorDePeticion
          ? error.message
          : "No pudimos guardar tu perfil. Inténtalo otra vez.";
      const campo = campoDe(mensaje);
      if (campo) setErrores((previo) => ({ ...previo, [campo]: mensaje }));
      else setAviso(mensaje);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className="prof-datos">
      <form className="prof-datos-form" noValidate onSubmit={alEnviar}>
        <p className="prof-datos-ceja">{ceja}</p>
        <h2>{titulo}</h2>
        {aviso && <Aviso tono="error">{aviso}</Aviso>}
        {perfil.fotoEstado === "no_disponible" && !errores.foto && (
          <Aviso tono="atencion">La foto no está disponible por ahora.</Aviso>
        )}
        <Campo
          etiqueta="Tu foto"
          ayuda="De frente y con buena luz. JPG o PNG, hasta 5 MB."
          error={errores.foto || undefined}
        >
          {(control) => (
            <input
              {...control}
              ref={fotoRef}
              type="file"
              accept="image/jpeg,image/png"
              onChange={(evento) => {
                elegirFoto(evento.target.files?.[0] ?? null);
                evento.target.value = "";
              }}
            />
          )}
        </Campo>
        <Campo
          etiqueta="Nombre que verán tus builders"
          error={errores.nombre || undefined}
        >
          {(control) => (
            <input
              {...control}
              ref={nombreRef}
              value={nombre}
              maxLength={120}
              autoComplete="name"
              onChange={(evento) => setNombre(evento.target.value)}
            />
          )}
        </Campo>
        <Campo
          etiqueta="Biografía"
          ayuda={`${[...biografia].length} de 400 caracteres`}
          error={errores.biografia || undefined}
        >
          {(control) => (
            <textarea
              {...control}
              ref={bioRef}
              value={biografia}
              maxLength={400}
              rows={5}
              onChange={(evento) => setBiografia(evento.target.value)}
            />
          )}
        </Campo>
        <div
          role="group"
          aria-labelledby={idIdiomas}
          aria-invalid={errores.idiomas ? true : undefined}
          aria-describedby={errores.idiomas ? idErrorIdiomas : undefined}
        >
          <p id={idIdiomas} className="prof-datos-etiqueta">
            Idiomas en los que atiendes
          </p>
          <div className="prof-idiomas">
            {IDIOMAS.map((idioma) => (
              <button
                key={idioma}
                ref={idioma === "Español" ? idiomaRef : undefined}
                type="button"
                aria-pressed={idiomas.includes(idioma)}
                onClick={() =>
                  setIdiomas((actuales) =>
                    actuales.includes(idioma)
                      ? actuales.filter((item) => item !== idioma)
                      : IDIOMAS.filter(
                          (item) => item === idioma || actuales.includes(item),
                        ),
                  )
                }
              >
                {idioma}
              </button>
            ))}
          </div>
          {errores.idiomas && (
            <p id={idErrorIdiomas} className="prof-datos-error" role="alert">
              {errores.idiomas}
            </p>
          )}
        </div>
        {conCuenta && (
          <>
            <Campo
              etiqueta="Zona horaria"
              ayuda="Así verás las horas de tus sesiones."
            >
              {(control) => (
                <select
                  {...control}
                  value={zona}
                  onChange={(evento) => setZona(evento.target.value)}
                >
                  <option value="">Por definir</option>
                  {zona && !ZONAS.includes(zona) && (
                    <option value={zona}>{zona}</option>
                  )}
                  {ZONAS.map((opcion) => (
                    <option key={opcion} value={opcion}>
                      {opcion}
                    </option>
                  ))}
                </select>
              )}
            </Campo>
            <Campo
              etiqueta="Sala de Meet"
              ayuda="Solo direcciones https://meet.google.com/."
            >
              {(control) => (
                <input
                  {...control}
                  value={sala}
                  inputMode="url"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="https://meet.google.com/abc-defg-hij"
                  onChange={(evento) => setSala(evento.target.value)}
                />
              )}
            </Campo>
          </>
        )}
        <div className="prof-datos-acciones">
          {onCancelar && (
            <Boton type="button" variante="secundario" onClick={onCancelar}>
              Cancelar
            </Boton>
          )}
          <Boton type="submit" ocupado={ocupado}>
            Guardar mi perfil
          </Boton>
        </div>
      </form>
      <aside className="prof-vista" aria-label="Así te verán">
        <p className="prof-vista-titulo">Así te verán</p>
        <div className="prof-vista-persona">
          {fotoMostrada ? (
            <img className="prof-foto" src={fotoMostrada} alt="" />
          ) : (
            <span className="prof-iniciales" aria-hidden="true">
              {iniciales(nombre)}
            </span>
          )}
          <p className="prof-vista-nombre">{nombreVisible}</p>
        </div>
        <p>{bioVisible}</p>
        <p>Atiende en: {idiomasVisibles}</p>
      </aside>
    </div>
  );
}

function YaLista({ ir }: { ir: (camino: string) => void }) {
  useEffect(() => {
    ir("");
  }, [ir]);
  return (
    <p role="status">Tu perfil ya está listo. Vamos a tu inicio.</p>
  );
}

/** Primer ingreso: pide los datos y, si ya están, lleva al inicio. */
export default function Bienvenida({ pedir, ir }: PropsPagina) {
  const datos = useDatos<PerfilCargado>(pedir, "/api/profesional/perfil");
  if (datos.estado === "cargando") return <Cargando />;
  if (datos.estado === "error") {
    return (
      <ErrorConReintento
        mensaje={datos.mensaje}
        onReintentar={datos.recargar}
        reintentando={datos.recargando}
      />
    );
  }
  if (datos.datos.estado === "activa") return <YaLista ir={ir} />;
  return (
    <FormularioProfesional
      pedir={pedir}
      perfil={datos.datos}
      ceja="Primer ingreso · un solo paso"
      titulo="Preséntate a tus builders"
      onListo={() => ir("")}
    />
  );
}
