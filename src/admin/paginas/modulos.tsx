import { type FormEvent, useState } from "react";
import type { Capa } from "../../dominio/modulos";
import type { PropsPagina } from "../../panel/Marco";
import { ErrorDePeticion, useDatos } from "../../panel/usarDatos";
import {
  Aviso,
  Boton,
  Campo,
  Cargando,
  Dialogo,
  ErrorConReintento,
  Vacio,
} from "../../ui";
import "./modulos.css";

/** Un módulo que una profesional envió a revisión, como lo da el servidor. */
interface ModuloEnRevision {
  versionId: string;
  moduloId: string;
  numero: number;
  nombre: string;
  sesiones: number;
  minutos: number;
  capa: Capa;
  descripcion: string;
  pautas: string;
  enviadaEn: string;
  profesional: { id: string; nombre: string };
  anterior: { numero: number } | null;
}

const NOMBRE_CAPA: Record<Capa, string> = {
  runtime: "Runtime",
  api: "API",
  merge: "Merge",
  firewall: "Firewall",
  fork: "Fork",
};

const FALTA_COMENTARIO = "Escribe qué debe corregir.";
const INESPERADO = "No pudimos guardar la decisión. Inténtalo otra vez.";

type Resultado =
  | { tono: "ok"; titulo: string; detalle: string }
  | { tono: "error"; titulo: string };

const fecha = new Intl.DateTimeFormat("es", {
  day: "numeric",
  month: "long",
  hour: "2-digit",
  minute: "2-digit",
});

const mensajeDe = (error: unknown) =>
  error instanceof ErrorDePeticion ? error.message : INESPERADO;

export default function Modulos({ pedir }: PropsPagina) {
  const datos = useDatos<ModuloEnRevision[]>(
    pedir,
    "/api/admin/modulos/revision",
  );
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [devolviendo, setDevolviendo] = useState<ModuloEnRevision | null>(null);

  async function publicar(modulo: ModuloEnRevision) {
    setOcupado(modulo.versionId);
    setResultado(null);
    try {
      await pedir(`/api/admin/modulos/versiones/${modulo.versionId}/publicar`, {
        metodo: "POST",
      });
      setResultado({
        tono: "ok",
        titulo: `Publicaste «${modulo.nombre}».`,
        detalle: `Ya está en el catálogo, en la capa ${NOMBRE_CAPA[modulo.capa]}.`,
      });
    } catch (error) {
      setResultado({ tono: "error", titulo: mensajeDe(error) });
    } finally {
      setOcupado(null);
      datos.recargar();
    }
  }

  function alDevolver(modulo: ModuloEnRevision) {
    setDevolviendo(null);
    setResultado({
      tono: "ok",
      titulo: "Devolviste el módulo con tu comentario.",
      detalle: `No se publicó. ${modulo.profesional.nombre} puede corregirlo y enviarlo otra vez.`,
    });
    datos.recargar();
  }

  function alFallarDevolucion(error: unknown) {
    setDevolviendo(null);
    setResultado({ tono: "error", titulo: mensajeDe(error) });
    datos.recargar();
  }

  return (
    <div className="ad-modulos">
      <div className="ad-modulos-cabecera">
        <div>
          <h2>Módulos por revisar</h2>
          <p>
            Revisa el contenido y decide: publicar o devolver con comentarios.
          </p>
        </div>
        <Boton
          variante="secundario"
          compacto
          ocupado={datos.recargando}
          onClick={() => {
            setResultado(null);
            datos.recargar();
          }}
        >
          Actualizar
        </Boton>
      </div>

      {resultado && (
        <Aviso tono={resultado.tono}>
          <strong>{resultado.titulo}</strong>
          {resultado.tono === "ok" && <> {resultado.detalle}</>}
        </Aviso>
      )}

      {datos.estado === "cargando" && <Cargando />}
      {datos.estado === "error" && (
        <ErrorConReintento
          mensaje={datos.mensaje}
          onReintentar={datos.recargar}
          reintentando={datos.recargando}
        />
      )}
      {datos.estado === "listo" && datos.datos.length === 0 && (
        <Vacio titulo="No quedan módulos por revisar">
          Cuando una profesional envíe uno, aparece aquí.
        </Vacio>
      )}
      {datos.estado === "listo" && datos.datos.length > 0 && (
        <ul className="ad-modulos-lista">
          {datos.datos.map((modulo) => (
            <li key={modulo.versionId}>
              <TarjetaModulo
                modulo={modulo}
                ocupado={ocupado === modulo.versionId}
                bloqueado={ocupado !== null}
                onPublicar={() => void publicar(modulo)}
                onDevolver={() => {
                  setResultado(null);
                  setDevolviendo(modulo);
                }}
              />
            </li>
          ))}
        </ul>
      )}

      {devolviendo && (
        <DialogoDevolver
          modulo={devolviendo}
          pedir={pedir}
          onCerrar={() => setDevolviendo(null)}
          onDevuelto={() => alDevolver(devolviendo)}
          onFallo={alFallarDevolucion}
        />
      )}
    </div>
  );
}

function TarjetaModulo({
  modulo,
  ocupado,
  bloqueado,
  onPublicar,
  onDevolver,
}: {
  modulo: ModuloEnRevision;
  ocupado: boolean;
  bloqueado: boolean;
  onPublicar: () => void;
  onDevolver: () => void;
}) {
  const idTitulo = `modulo-${modulo.versionId}`;
  return (
    <article className="ad-modulo" aria-labelledby={idTitulo}>
      <header className="ad-modulo-cabecera">
        <div>
          <h3 id={idTitulo}>{modulo.nombre}</h3>
          <p className="ad-modulo-de">
            De {modulo.profesional.nombre} · enviado el{" "}
            {fecha.format(new Date(modulo.enviadaEn))}
            {modulo.anterior && (
              <> · cambia la versión {modulo.anterior.numero}</>
            )}
          </p>
        </div>
        <span className="ad-modulo-estado">
          <span aria-hidden="true">◐ </span>En revisión
        </span>
      </header>

      <p className="ad-modulo-descripcion">{modulo.descripcion}</p>

      <ul className="ad-modulo-datos">
        <li>
          <span className={`ad-modulo-capa ad-modulo-capa--${modulo.capa}`}>
            Capa {NOMBRE_CAPA[modulo.capa]}
          </span>
        </li>
        <li>
          {modulo.sesiones} {modulo.sesiones === 1 ? "sesión" : "sesiones"}{" "}
          individuales
        </li>
        <li>{modulo.minutos} minutos cada una</li>
      </ul>
      <p className="ad-modulo-nota">
        La capa la eligió la profesional. Aquí no se cambia.
      </p>

      <h4>Pautas</h4>
      <div className="ad-modulo-pautas">
        {modulo.pautas
          .split("\n")
          .map((linea, i) =>
            linea.trim() === "" ? null : <p key={i}>{linea}</p>,
          )}
      </div>

      <div className="ad-modulo-acciones">
        <Boton variante="secundario" disabled={bloqueado} onClick={onDevolver}>
          Devolver con comentarios
        </Boton>
        <Boton ocupado={ocupado} disabled={bloqueado} onClick={onPublicar}>
          Publicar
        </Boton>
      </div>
    </article>
  );
}

function DialogoDevolver({
  modulo,
  pedir,
  onCerrar,
  onDevuelto,
  onFallo,
}: {
  modulo: ModuloEnRevision;
  pedir: PropsPagina["pedir"];
  onCerrar: () => void;
  onDevuelto: () => void;
  onFallo: (error: unknown) => void;
}) {
  const [comentario, setComentario] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    if (comentario.trim() === "") {
      setError(FALTA_COMENTARIO);
      return;
    }
    setEnviando(true);
    try {
      await pedir(`/api/admin/modulos/versiones/${modulo.versionId}/devolver`, {
        metodo: "POST",
        cuerpo: { comentario },
      });
      onDevuelto();
    } catch (fallo) {
      setEnviando(false);
      // Un comentario que no sirve se corrige aquí; lo demás cierra y avisa.
      if (fallo instanceof ErrorDePeticion && fallo.estado === 422) {
        setError(fallo.message);
        return;
      }
      onFallo(fallo);
    }
  }

  return (
    <Dialogo titulo="¿Qué debe corregir?" onCerrar={onCerrar}>
      <form className="ad-devolver" onSubmit={(e) => void enviar(e)} noValidate>
        <p>
          {modulo.profesional.nombre} verá tu comentario y podrá corregir «
          {modulo.nombre}» para enviarlo otra vez.
        </p>
        <Campo etiqueta="Tu comentario para la profesional" error={error}>
          {(control) => (
            <textarea
              {...control}
              rows={5}
              maxLength={2000}
              value={comentario}
              onChange={(e) => {
                setComentario(e.target.value);
                if (error) setError(null);
              }}
            />
          )}
        </Campo>
        <div className="ad-devolver-acciones">
          <Boton type="button" variante="secundario" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton type="submit" ocupado={enviando}>
            Devolver
          </Boton>
        </div>
      </form>
    </Dialogo>
  );
}
