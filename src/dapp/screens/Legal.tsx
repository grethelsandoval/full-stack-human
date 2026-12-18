import { useId, useState } from "react";
import { Aviso, Boton, Carita, Tarjeta } from "../../ui";
import { TopBar } from "../ui";
import "../estilos/ayuda.css";

export type DocumentoLegal = "privacidad" | "terminos";

const PRIVACIDAD: [string, string][] = [
  [
    "Qué guardamos",
    "Tu nombre, tu correo, tu profesión y edad si las compartes, tus reservas, tus pagos y tus certificados.",
  ],
  [
    "Qué se guarda aparte",
    "Tu check, tus pruebas y las notas de tu profesional: en un sitio privado. El equipo de administración no puede verlos.",
  ],
  [
    "Quién lo ve",
    "Tu profesional ve lo necesario para tu sesión. Tu solicitud de acompañamiento la ve solo el equipo de psicología.",
  ],
  [
    "Tu certificado",
    "Solo lo ve quien tenga el link que tú compartes.",
  ],
  [
    "Qué puedes hacer",
    "Pedir una copia, corregir tu nombre o eliminar tu cuenta cuando quieras.",
  ],
  ["Cuánto tiempo", "Por definir."],
];

const TERMINOS: [string, string][] = [
  [
    "Tus sesiones",
    "Son sesiones individuales y en vivo. Tú y tu profesional confirman cada una.",
  ],
  [
    "Tu pago",
    "Queda protegido hasta que confirmas la sesión. Si tu profesional ya la marcó y no respondes en 48 horas, se libera solo.",
  ],
  [
    "Cambios y cancelaciones",
    "Cambias sin costo hasta 24 horas antes. Después cuenta como tu primera falta. Si ya la usaste, no puedes reprogramar. Devoluciones: Por definir.",
  ],
  [
    "Certificados",
    "Se crean al completar las sesiones de tu módulo. Cualquiera puede verificarlos con su link.",
  ],
  [
    "No es un servicio de emergencia",
    "Si tú u otra persona está en peligro, llama al número de emergencias de tu país.",
  ],
  ["Quién puede usarlo", "Edad mínima y países: Por definir."],
];

/**
 * Privacidad y términos (tablero K6). Los textos legales completos todavía
 * no existen: se dice que el documento está en preparación.
 */
export default function Legal({
  documento,
  vigenteDesde,
  debeAceptar,
  conCuenta,
  copiaLista,
  errorCopia,
  onDocumento,
  onVolver,
  onAceptar,
  onCopia,
}: {
  documento: DocumentoLegal;
  /** Fecha ya escrita, por ejemplo «17 de diciembre de 2026». */
  vigenteDesde: string | null;
  debeAceptar: boolean;
  conCuenta: boolean;
  copiaLista: boolean;
  errorCopia: string | null;
  onDocumento: (documento: DocumentoLegal) => void;
  onVolver: () => void;
  onAceptar: () => Promise<void>;
  onCopia: (() => Promise<void>) | null;
}) {
  const [leyendo, setLeyendo] = useState(false);
  const [acepta, setAcepta] = useState(false);
  const [aceptando, setAceptando] = useState(false);
  const [errorAceptar, setErrorAceptar] = useState("");
  const idCasilla = useId();
  const mostrarDocumento = !debeAceptar || leyendo;

  async function aceptar() {
    if (!acepta || aceptando) return;
    setAceptando(true);
    setErrorAceptar("");
    try {
      await onAceptar();
    } catch (causa) {
      setErrorAceptar(
        causa instanceof Error
          ? causa.message
          : "No pudimos guardar tu aceptación. Inténtalo de nuevo.",
      );
      setAceptando(false);
    }
  }

  return (
    <main className="fa-main fa-legal">
      <TopBar
        title={documento === "privacidad" ? "Privacidad" : "Términos"}
        onBack={onVolver}
      />
      <div className="fa-page fa-pt-0">
        {debeAceptar && !leyendo && (
          <header className="fa-legal-intro">
            <Carita emocion="avisa" ancho={140} />
            <div>
              <h1 className="fa-h1">Actualizamos nuestros términos</h1>
              <p className="fa-legal-bajada">
                Cambian en esta versión. Esto es lo nuevo:
              </p>
              <p className="fa-legal-nota">
                El documento completo está en preparación.
              </p>
              <Boton variante="secundario" onClick={() => setLeyendo(true)}>
                Leer los términos
              </Boton>
            </div>
          </header>
        )}

        {mostrarDocumento && (
          <Documento
            documento={documento}
            vigenteDesde={vigenteDesde}
            conCuenta={conCuenta}
            onDocumento={onDocumento}
            onCopia={onCopia}
          />
        )}

        {debeAceptar && (
          <form
            className="fa-legal-aceptar"
            onSubmit={(evento) => {
              evento.preventDefault();
              void aceptar();
            }}
          >
            <label className="fa-legal-casilla" htmlFor={idCasilla}>
              <input
                id={idCasilla}
                type="checkbox"
                checked={acepta}
                onChange={(evento) => setAcepta(evento.target.checked)}
              />
              Leí y acepto los cambios
            </label>
            {errorAceptar && <Aviso tono="error">{errorAceptar}</Aviso>}
            <Boton type="submit" disabled={!acepta} ocupado={aceptando}>
              Aceptar y continuar
            </Boton>
            {conCuenta && onCopia && (
              <p className="fa-legal-acuerdo">
                Si no estás de acuerdo, puedes{" "}
                <button
                  type="button"
                  className="fa-link"
                  onClick={() => void onCopia()}
                >
                  pedir tus datos
                </button>{" "}
                y{" "}
                <a className="fa-link" href="#/datos">
                  eliminar tu cuenta
                </a>
                .
              </p>
            )}
          </form>
        )}
        {copiaLista && (
          <Aviso tono="ok">
            Listo. Descargaste tus datos en «mis-datos-fsh.json».
          </Aviso>
        )}
        {errorCopia && <Aviso tono="error">{errorCopia}</Aviso>}
      </div>
    </main>
  );
}

function Documento({
  documento,
  vigenteDesde,
  conCuenta,
  onDocumento,
  onCopia,
}: {
  documento: DocumentoLegal;
  vigenteDesde: string | null;
  conCuenta: boolean;
  onDocumento: (documento: DocumentoLegal) => void;
  onCopia: (() => Promise<void>) | null;
}) {
  const privacidad = documento === "privacidad";
  const puntos = privacidad ? PRIVACIDAD : TERMINOS;

  return (
    <>
      <div className="fa-legal-docs" role="group" aria-label="Documentos">
        <button
          type="button"
          className="fa-legal-doc"
          aria-pressed={privacidad}
          onClick={() => onDocumento("privacidad")}
        >
          Privacidad
        </button>
        <button
          type="button"
          className="fa-legal-doc"
          aria-pressed={!privacidad}
          onClick={() => onDocumento("terminos")}
        >
          Términos
        </button>
      </div>

      <header className="fa-legal-intro">
        <div>
          <h1 className="fa-h1">
            {privacidad ? "Tu privacidad, en simple" : "Los términos, en simple"}
          </h1>
          <p className="fa-legal-bajada">
            {privacidad
              ? "Qué guardamos, quién lo ve y qué puedes hacer con tus datos."
              : "Las reglas para usar Full Stack Human."}
          </p>
        </div>
        <Carita
          emocion={privacidad ? "cuida" : "concentrada"}
          ancho={140}
          alt={
            privacidad
              ? "Carita cuida tus datos con un candado"
              : "Carita concentrada leyendo"
          }
        />
      </header>

      <ul className="fa-legal-resumen">
        {puntos.map(([titulo, texto]) => (
          <li key={titulo}>
            <Tarjeta className="fa-legal-tarjeta">
              <h2 className="fa-legal-etiqueta">{titulo}</h2>
              <p>{texto}</p>
            </Tarjeta>
          </li>
        ))}
      </ul>

      <p className="fa-legal-nota">El documento completo está en preparación.</p>
      <p className="fa-muted">
        Este resumen no reemplaza el documento completo.
        {vigenteDesde ? ` Vigente desde el ${vigenteDesde}.` : ""}
      </p>

      {privacidad && conCuenta && onCopia && (
        <div className="fa-legal-acciones">
          <Boton variante="secundario" onClick={() => void onCopia()}>
            Pedir una copia de mis datos
          </Boton>
          <a className="fa-link" href="#/datos">
            Corregir mis datos
          </a>
        </div>
      )}
    </>
  );
}
