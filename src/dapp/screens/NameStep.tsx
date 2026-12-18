import { useId, useState } from "react";
import { Boton, Campo, Carita } from "../../ui";
import {
  clasificarErrorIngreso,
  leerEdad,
  nombreValido,
  type PrimerAcceso,
  VERSION_TERMINOS,
} from "../datos/cuenta";
import { Alert } from "../ui";
import "../estilos/acceso.css";

type Envio = "listo" | "guardando" | "sin-conexion" | { error: string };

/**
 * Primer acceso (tablero A): nombre para los certificados, profesión y edad
 * opcionales, y aceptación de los términos y la política de privacidad.
 */
export default function NameStep({
  initial,
  profesionInicial = "",
  edadInicial = null,
  onSave,
}: {
  initial: string;
  /** Si ya las escribió, no se piden en blanco al aceptar términos nuevos. */
  profesionInicial?: string;
  edadInicial?: number | null;
  onSave: (datos: PrimerAcceso) => Promise<void> | void;
}) {
  const [nombre, setNombre] = useState(initial);
  const [nombreTocado, setNombreTocado] = useState(false);
  const [profesion, setProfesion] = useState(profesionInicial);
  const [edadTexto, setEdadTexto] = useState(
    edadInicial == null ? "" : String(edadInicial),
  );
  const [acepta, setAcepta] = useState(false);
  const [envio, setEnvio] = useState<Envio>("listo");
  const idNota = useId();
  const idCasilla = useId();

  const nombreOk = nombreValido(nombre);
  const edad = leerEdad(edadTexto);
  const puede = nombreOk && edad.valida && acepta;
  const guardando = envio === "guardando";

  async function guardar() {
    if (!puede || guardando) return;
    setEnvio("guardando");
    try {
      await onSave({
        nombre: nombre.trim(),
        profesion: profesion.trim() || null,
        edad: edad.valida ? edad.edad : null,
        versionTerminos: VERSION_TERMINOS,
      });
      setEnvio("listo");
    } catch (causa) {
      const resultado = clasificarErrorIngreso(causa);
      setEnvio(
        resultado.tipo === "error"
          ? { error: resultado.mensaje }
          : "sin-conexion",
      );
    }
  }

  const conNota = (descrito?: string) =>
    [descrito, idNota].filter(Boolean).join(" ");

  return (
    <main className="fa-main fa-acceso">
      <form
        className="fa-acceso-portada"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void guardar();
        }}
      >
        <Carita emocion="feliz" ancho={220} />
        <div className="fa-acceso-texto fa-acceso-formulario">
          <p className="fa-acceso-etiqueta">Cuenta creada</p>
          <h1 className="fa-acceso-titulo">
            ¿Cómo quieres que aparezca tu nombre en tus certificados?
          </h1>

          <Campo
            etiqueta="Nombre y apellido"
            ayuda="Puedes cambiarlo después desde Perfil."
            error={
              nombreTocado && !nombreOk ? "Escribe al menos 2 letras." : null
            }
          >
            {(control) => (
              <input
                {...control}
                name="name"
                autoComplete="name"
                maxLength={60}
                value={nombre}
                onChange={(event) => {
                  setNombre(event.target.value);
                  setNombreTocado(true);
                }}
              />
            )}
          </Campo>

          <div className="fa-acceso-fila">
            <Campo etiqueta="Profesión (opcional)">
              {(control) => (
                <input
                  {...control}
                  aria-describedby={conNota(control["aria-describedby"])}
                  name="profesion"
                  autoComplete="organization-title"
                  maxLength={60}
                  placeholder="Por ejemplo, diseño"
                  value={profesion}
                  onChange={(event) => setProfesion(event.target.value)}
                />
              )}
            </Campo>
            <div className="fa-acceso-edad">
              <Campo
                etiqueta="Edad (opcional)"
                error={edad.valida ? null : "Escribe tu edad en años."}
              >
                {(control) => (
                  <input
                    {...control}
                    aria-describedby={conNota(control["aria-describedby"])}
                    name="edad"
                    inputMode="numeric"
                    maxLength={3}
                    placeholder="Años"
                    value={edadTexto}
                    onChange={(event) => setEdadTexto(event.target.value)}
                  />
                )}
              </Campo>
            </div>
          </div>
          <p id={idNota} className="fa-acceso-nota">
            Solo las ve tu profesional, para conocerte mejor.
          </p>

          <div className="fa-acceso-casilla">
            <input
              id={idCasilla}
              type="checkbox"
              checked={acepta}
              onChange={(event) => setAcepta(event.target.checked)}
            />
            <label htmlFor={idCasilla}>
              Acepto los{" "}
              <a href="#/terminos" target="_blank" rel="noopener">
                Términos
              </a>{" "}
              y la{" "}
              <a href="#/privacidad" target="_blank" rel="noopener">
                Política de privacidad
              </a>
              .
            </label>
          </div>

          {envio === "sin-conexion" && (
            <div className="fa-acceso-corte" role="alert">
              <Carita emocion="sin-conexion" ancho={120} />
              <div>
                <h2 className="fa-acceso-subtitulo">Se cortó la conexión</h2>
                <p>
                  No perdiste nada. Revisa tu internet y vuelve a intentarlo.
                </p>
                <Boton onClick={() => void guardar()}>Reintentar</Boton>
              </div>
            </div>
          )}
          {typeof envio === "object" && (
            <Alert tone="error">{envio.error}</Alert>
          )}

          {envio !== "sin-conexion" && (
            <Boton type="submit" disabled={!puede} ocupado={guardando}>
              Guardar y continuar
            </Boton>
          )}
        </div>
      </form>
    </main>
  );
}
