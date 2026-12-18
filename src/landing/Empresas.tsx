import { useId, useRef, useState, type FormEvent } from "react";
import { hayServidor as hayServidorPorDefecto } from "../cliente/modo";
import { enlaces, imagenes } from "../data";
import { Carita } from "../ui/Carita.tsx";
import { Figura } from "./Secciones";

const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TAMANOS = [
  ["1 a 10", "1 a 10 personas"],
  ["11 a 50", "11 a 50 personas"],
  ["51 a 200", "51 a 200 personas"],
  ["más de 200", "Más de 200 personas"],
] as const;

const ERROR_NOMBRE = "Escribe tu nombre.";
const ERROR_ORGANIZACION = "Escribe el nombre de tu empresa o comunidad.";
const ERROR_CORREO = "Escribe un correo válido, como nombre@empresa.com.";

interface DatosEmpresa {
  nombre: string;
  organizacion: string;
  correo: string;
  tamano: string;
  necesidad: string | null;
  sitio: string;
}

interface Props {
  /** Sin servidor configurado, la landing sigue en el modo de prueba y no pide datos. */
  hayServidor?: boolean;
  enviar?: (datos: DatosEmpresa) => Promise<{ confirmacion: string }>;
}

async function enviarAlServidor(datos: DatosEmpresa) {
  let respuesta: Response;
  try {
    respuesta = await fetch("/api/empresas", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(datos),
    });
  } catch {
    throw new Error(
      "No pudimos conectarnos. Revisa tu conexión e inténtalo otra vez.",
    );
  }
  const cuerpo = await leerRespuesta(respuesta);
  if (!respuesta.ok || typeof cuerpo?.confirmacion !== "string") {
    const mensaje = cuerpo?.error?.mensaje;
    throw new Error(
      typeof mensaje === "string" && mensaje
        ? mensaje
        : "No pudimos enviar el mensaje. Inténtalo otra vez.",
    );
  }
  return { confirmacion: cuerpo.confirmacion };
}

async function leerRespuesta(respuesta: Response) {
  try {
    const texto = await respuesta.text();
    return (
      texto ? JSON.parse(texto) : {}
    ) as {
      confirmacion?: unknown;
      error?: { mensaje?: unknown };
    };
  } catch {
    return undefined;
  }
}

function erroresDe(datos: Pick<DatosEmpresa, "nombre" | "organizacion" | "correo">) {
  return {
    nombre: datos.nombre.trim() ? "" : ERROR_NOMBRE,
    organizacion: datos.organizacion.trim() ? "" : ERROR_ORGANIZACION,
    correo: CORREO.test(datos.correo.trim()) ? "" : ERROR_CORREO,
  };
}

/** Invitación a empresas. El formulario solo aparece cuando hay servidor. */
export default function Empresas({
  hayServidor = hayServidorPorDefecto(),
  enviar = enviarAlServidor,
}: Props) {
  return (
    <section className="card emp" id="empresas">
      <div>
        <Figura imagen={imagenes.equipo} />
        <h2 className="h2 m">
          ¿Tu empresa o comunidad quiere entrenar a su equipo?
        </h2>
        <p>Cuéntanos qué necesitan y conversemos.</p>
      </div>
      {hayServidor && (
        <div>
          <Formulario enviar={enviar} />
        </div>
      )}
    </section>
  );
}

function Formulario({
  enviar,
}: {
  enviar: (datos: DatosEmpresa) => Promise<{ confirmacion: string }>;
}) {
  const base = useId();
  const [nombre, setNombre] = useState("");
  const [organizacion, setOrganizacion] = useState("");
  const [correo, setCorreo] = useState("");
  const [tamano, setTamano] = useState<(typeof TAMANOS)[number][0]>("1 a 10");
  const [necesidad, setNecesidad] = useState("");
  const [errores, setErrores] = useState({
    nombre: "",
    organizacion: "",
    correo: "",
  });
  const [aviso, setAviso] = useState("");
  const [confirmacion, setConfirmacion] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const enviando = useRef(false);
  const sitio = useRef<HTMLInputElement>(null);
  const nombreInput = useRef<HTMLInputElement>(null);
  const organizacionInput = useRef<HTMLInputElement>(null);
  const correoInput = useRef<HTMLInputElement>(null);

  async function alEnviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando.current) return;
    const fallos = erroresDe({ nombre, organizacion, correo });
    const primero = (
      ["nombre", "organizacion", "correo"] as const
    ).find((campo) => fallos[campo]);
    if (primero) {
      setErrores(fallos);
      setAviso("");
      if (primero === "nombre") nombreInput.current?.focus();
      else if (primero === "organizacion") organizacionInput.current?.focus();
      else correoInput.current?.focus();
      return;
    }

    enviando.current = true;
    setOcupado(true);
    setErrores({ nombre: "", organizacion: "", correo: "" });
    setAviso("");
    try {
      const respuesta = await enviar({
        nombre: nombre.trim(),
        organizacion: organizacion.trim(),
        correo: correo.trim(),
        tamano,
        necesidad: necesidad.trim() || null,
        sitio: sitio.current?.value ?? "",
      });
      setConfirmacion(respuesta.confirmacion);
    } catch (error) {
      setAviso(
        error instanceof Error && error.message
          ? error.message
          : "No pudimos enviar el mensaje. Inténtalo otra vez.",
      );
    } finally {
      enviando.current = false;
      setOcupado(false);
    }
  }

  if (confirmacion) {
    return (
      <div className="sent" role="status">
        <Carita emocion="feliz" ancho={170} />
        <h3>Recibimos tu mensaje</h3>
        <p>{confirmacion}</p>
        <button
          type="button"
          className="btn alt"
          onClick={() => {
            setConfirmacion(null);
            setNecesidad("");
          }}
        >
          Enviar otro mensaje
        </button>
      </div>
    );
  }

  return (
    <form className="form" noValidate onSubmit={alEnviar} aria-busy={ocupado}>
      <div className="trampa" aria-hidden="true">
        <label htmlFor={`${base}-sitio`}>Sitio web</label>
        <input
          ref={sitio}
          id={`${base}-sitio`}
          name="sitio"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          defaultValue=""
        />
      </div>
      <div className="two">
        <div className="fld">
          <label htmlFor={`${base}-nombre`}>Tu nombre</label>
          <input
            ref={nombreInput}
            id={`${base}-nombre`}
            type="text"
            autoComplete="name"
            maxLength={120}
            value={nombre}
            className={errores.nombre ? "bad" : undefined}
            aria-invalid={errores.nombre ? true : undefined}
            aria-describedby={errores.nombre ? `${base}-nombre-error` : undefined}
            onChange={(evento) => setNombre(evento.target.value)}
          />
          {errores.nombre && (
            <p className="err" id={`${base}-nombre-error`} role="alert">
              {errores.nombre}
            </p>
          )}
        </div>
        <div className="fld">
          <label htmlFor={`${base}-organizacion`}>Empresa o comunidad</label>
          <input
            ref={organizacionInput}
            id={`${base}-organizacion`}
            type="text"
            autoComplete="organization"
            maxLength={120}
            value={organizacion}
            className={errores.organizacion ? "bad" : undefined}
            aria-invalid={errores.organizacion ? true : undefined}
            aria-describedby={
              errores.organizacion ? `${base}-organizacion-error` : undefined
            }
            onChange={(evento) => setOrganizacion(evento.target.value)}
          />
          {errores.organizacion && (
            <p className="err" id={`${base}-organizacion-error`} role="alert">
              {errores.organizacion}
            </p>
          )}
        </div>
      </div>
      <div className="two">
        <div className="fld">
          <label htmlFor={`${base}-correo`}>Correo</label>
          <input
            ref={correoInput}
            id={`${base}-correo`}
            type="email"
            autoComplete="email"
            maxLength={254}
            value={correo}
            className={errores.correo ? "bad" : undefined}
            aria-invalid={errores.correo ? true : undefined}
            aria-describedby={errores.correo ? `${base}-correo-error` : undefined}
            onChange={(evento) => setCorreo(evento.target.value)}
          />
          {errores.correo && (
            <p className="err" id={`${base}-correo-error`} role="alert">
              {errores.correo}
            </p>
          )}
        </div>
        <div className="fld">
          <label htmlFor={`${base}-tamano`}>Tamaño del equipo</label>
          <select
            id={`${base}-tamano`}
            value={tamano}
            onChange={(evento) =>
              setTamano(evento.target.value as (typeof TAMANOS)[number][0])
            }
          >
            {TAMANOS.map(([valor, etiqueta]) => (
              <option key={valor} value={valor}>
                {etiqueta}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="fld">
        <label htmlFor={`${base}-necesidad`}>
          ¿Qué necesita tu equipo? <span>(opcional)</span>
        </label>
        <textarea
          id={`${base}-necesidad`}
          rows={3}
          maxLength={600}
          value={necesidad}
          placeholder="Por ejemplo, recibir feedback sin conflictos"
          onChange={(evento) => setNecesidad(evento.target.value)}
        />
      </div>
      {aviso && (
        <p className="err" role="alert">
          {aviso}
        </p>
      )}
      <button type="submit" className="btn pri" disabled={ocupado}>
        Enviar mensaje
      </button>
      <p className="fine">
        Usamos estos datos solo para responderte.{" "}
        <a href={enlaces.privacidad}>Lee nuestra privacidad</a>.
      </p>
    </form>
  );
}
