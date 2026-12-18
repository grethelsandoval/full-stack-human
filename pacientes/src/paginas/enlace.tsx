import { useId, useState } from "react";
import { Boton, Dialogo } from "../../../src/ui";
import { puertaReal } from "../sesion";
import { TextoBienvenida, type Instrumento } from "./pruebas";
import "./enlace.css";

const MOTIVO =
  "Falta la licencia de las pruebas. Todavía no se puede crear el enlace.";

async function mensajeDe(respuesta: Response) {
  const cuerpo = (await respuesta.json().catch(() => null)) as {
    error?: { mensaje?: unknown };
  } | null;
  const mensaje = cuerpo?.error?.mensaje;
  return typeof mensaje === "string" && mensaje
    ? mensaje
    : "No se pudo crear el enlace. Inténtalo otra vez.";
}

async function crearReal(codigo: string) {
  const token = await puertaReal.token();
  const respuesta = await fetch("/api/enlaces", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ codigo }),
  });
  if (!respuesta.ok) throw new Error(await mensajeDe(respuesta));
  const cuerpo = (await respuesta.json()) as { secreto?: unknown; venceEn?: unknown };
  if (typeof cuerpo.secreto !== "string" || typeof cuerpo.venceEn !== "string") {
    throw new Error("No se pudo crear el enlace. Inténtalo otra vez.");
  }
  return { secreto: cuerpo.secreto, venceEn: cuerpo.venceEn };
}

/**
 * «Crear enlace de pruebas» inside a folder. Without instruments the button
 * stays disabled and says why. The secret lives only in this dialog.
 */
export function EnlacePruebas({
  codigo,
  instrumentos = [],
  crear = crearReal,
}: {
  codigo: string;
  instrumentos?: readonly Instrumento[];
  crear?: (codigo: string) => Promise<{ secreto: string; venceEn: string }>;
}) {
  const motivoId = useId();
  const campoId = useId();
  const listo = instrumentos.length > 0;
  const [secreto, setSecreto] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const [copiado, setCopiado] = useState(false);
  const [vista, setVista] = useState(false);

  async function alCrear() {
    setError("");
    setOcupado(true);
    try {
      const alta = await crear(codigo);
      setCopiado(false);
      setVista(false);
      setSecreto(alta.secreto);
    } catch (fallo) {
      setError(
        fallo instanceof Error
          ? fallo.message
          : "No se pudo crear el enlace. Inténtalo otra vez.",
      );
    } finally {
      setOcupado(false);
    }
  }

  function cerrar() {
    setSecreto(null);
    setCopiado(false);
    setVista(false);
  }

  // En el fragmento: no llega al servidor ni a sus registros.
  const url = secreto ? `${window.location.origin}/pruebas#${secreto}` : "";

  async function copiar() {
    try {
      await navigator.clipboard.writeText(url);
      setCopiado(true);
      setError("");
    } catch {
      setCopiado(false);
      setError("No pudimos copiarlo. Selecciona el enlace y cópialo.");
    }
  }

  return (
    <div className="pa-enlace">
      {!listo && (
        <p id={motivoId} className="pa-enlace-motivo">
          {MOTIVO}
        </p>
      )}
      <Boton
        disabled={!listo}
        ocupado={ocupado}
        aria-describedby={listo ? undefined : motivoId}
        onClick={() => void alCrear()}
      >
        Crear enlace de pruebas
      </Boton>
      {error && !secreto && <p role="alert">{error}</p>}
      {secreto && (
        <Dialogo titulo="Enlace de pruebas" onCerrar={cerrar}>
          <p>
            Envíaselo en el chat de Google Meet durante la primera sesión.
            Incluye BESSI y Big Five.
          </p>
          <div className="pa-enlace-campo">
            <label htmlFor={campoId}>Enlace personal</label>
            <input
              id={campoId}
              readOnly
              spellCheck={false}
              autoComplete="off"
              value={url}
            />
          </div>
          <p>Se usa una sola vez. Vence a las 24 horas.</p>
          {error && <p role="alert">{error}</p>}
          <p role="status">{copiado ? "Enlace copiado." : ""}</p>
          {vista && (
            <div className="pa-enlace-vista" role="region" aria-label="Qué recibe">
              <TextoBienvenida />
            </div>
          )}
          <div className="pa-enlace-acciones">
            <Boton variante="secundario" onClick={() => setVista(true)}>
              Ver qué recibe
            </Boton>
            <Boton variante="secundario" onClick={cerrar}>
              Cerrar
            </Boton>
            <Boton onClick={() => void copiar()}>Copiar enlace</Boton>
          </div>
        </Dialogo>
      )}
    </div>
  );
}
