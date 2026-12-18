import { type FormEvent, useId, useState } from "react";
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
import "./profesionales.css";

type Estado = "invitada" | "activa" | "baja";

interface Profesional {
  id: string;
  correo: string;
  nombre: string | null;
  estado: Estado;
}

interface SesionPendiente {
  id: string;
  builder: string;
  numero: number;
  total: number;
  iniciaEn: string;
  cuando: string;
}

const ETIQUETA: Record<Estado, string> = {
  activa: "Activa",
  invitada: "Invitada",
  baja: "Baja",
};

const INESPERADO = "No pudimos guardar el cambio. Inténtalo otra vez.";

type Resultado = { tono: "ok" | "error"; titulo: string; detalle?: string };

type Ventana =
  | { tipo: "agregar" }
  | { tipo: "confirmar"; profesional: Profesional }
  | {
      tipo: "pendientes";
      profesional: Profesional;
      sesiones: SesionPendiente[];
    };

const nombreDe = (profesional: Profesional) =>
  profesional.nombre ?? profesional.correo;

const mensajeDe = (error: unknown) =>
  error instanceof ErrorDePeticion ? error.message : INESPERADO;

function pendientesDe(error: unknown): SesionPendiente[] | null {
  if (
    !(error instanceof ErrorDePeticion) ||
    error.codigo !== "sesiones_pendientes"
  ) {
    return null;
  }
  const cuerpo = error.cuerpo;
  if (typeof cuerpo !== "object" || cuerpo === null) return null;
  const sesiones = (cuerpo as { error?: { sesiones?: unknown } }).error
    ?.sesiones;
  return Array.isArray(sesiones) ? (sesiones as SesionPendiente[]) : null;
}

function resumen(lista: readonly Profesional[]) {
  const n = (estado: Estado) => lista.filter((p) => p.estado === estado).length;
  const texto = (cantidad: number, uno: string, varios: string) =>
    `${cantidad} ${cantidad === 1 ? uno : varios}`;
  return [
    texto(n("activa"), "activa", "activas"),
    texto(n("invitada"), "invitada", "invitadas"),
    texto(n("baja"), "de baja", "de baja"),
  ].join(" · ");
}

export default function Profesionales({ pedir }: PropsPagina) {
  const datos = useDatos<Profesional[]>(pedir, "/api/admin/profesionales");
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [ventana, setVentana] = useState<Ventana | null>(null);
  const [ocupado, setOcupado] = useState(false);

  function agregada(profesional: Profesional) {
    setVentana(null);
    setResultado({
      tono: "ok",
      titulo: `Agregaste ${profesional.correo}.`,
      detalle:
        "Ya puede entrar con Google. Pasa a «Activa» cuando completa sus datos.",
    });
    datos.recargar();
  }

  async function confirmarBaja(profesional: Profesional) {
    setOcupado(true);
    setResultado(null);
    try {
      await pedir(`/api/admin/profesionales/${profesional.id}/baja`, {
        metodo: "POST",
      });
      setVentana(null);
      setResultado({
        tono: "ok",
        titulo: `Diste de baja a ${nombreDe(profesional)}.`,
        detalle:
          "Ya no puede entrar ni recibir reservas. Su historial se conserva.",
      });
    } catch (error) {
      const sesiones = pendientesDe(error);
      if (sesiones) {
        setVentana({ tipo: "pendientes", profesional, sesiones });
        return;
      }
      setVentana(null);
      setResultado({ tono: "error", titulo: mensajeDe(error) });
    } finally {
      setOcupado(false);
      datos.recargar();
    }
  }

  return (
    <div className="ad-profesionales">
      <div className="ad-profesionales-cabecera">
        <div>
          <h2>Profesionales</h2>
          {datos.estado === "listo" && datos.datos.length > 0 && (
            <p>{resumen(datos.datos)}</p>
          )}
        </div>
        {datos.estado === "listo" && (
          <div className="ad-profesionales-acciones">
            <Boton
              variante="secundario"
              compacto
              ocupado={datos.recargando}
              onClick={() => datos.recargar()}
            >
              Actualizar
            </Boton>
            <Boton onClick={() => setVentana({ tipo: "agregar" })}>
              Agregar profesional
            </Boton>
          </div>
        )}
      </div>

      {resultado && (
        <Aviso tono={resultado.tono === "ok" ? "ok" : "error"}>
          <strong>{resultado.titulo}</strong>
          {resultado.detalle && <> {resultado.detalle}</>}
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
        <Vacio titulo="Todavía no hay profesionales">
          Agrega a una con su correo de Google. Con ese correo entra a su
          panel.
        </Vacio>
      )}
      {datos.estado === "listo" && datos.datos.length > 0 && (
        <ul className="ad-prof-lista">
          {datos.datos.map((profesional) => (
            <li key={profesional.id}>
              <Tarjeta
                profesional={profesional}
                onBaja={() =>
                  setVentana({ tipo: "confirmar", profesional })
                }
              />
            </li>
          ))}
        </ul>
      )}

      {ventana?.tipo === "agregar" && (
        <DialogoAgregar
          pedir={pedir}
          onCerrar={() => setVentana(null)}
          onAgregada={agregada}
          onFallo={(error) => {
            setVentana(null);
            setResultado({ tono: "error", titulo: mensajeDe(error) });
          }}
        />
      )}
      {ventana?.tipo === "confirmar" && (
        <Dialogo
          titulo={`¿Dar de baja a ${nombreDe(ventana.profesional)}?`}
          onCerrar={() => setVentana(null)}
        >
          <p>
            Ya no podrá entrar a su panel ni al sitio de pacientes, y los
            builders no podrán reservar con ella. Su historial se conserva.
          </p>
          <div className="ad-prof-dialogo-acciones">
            <Boton variante="secundario" onClick={() => setVentana(null)}>
              Cancelar
            </Boton>
            <Boton
              variante="peligro"
              ocupado={ocupado}
              onClick={() => void confirmarBaja(ventana.profesional)}
            >
              Dar de baja
            </Boton>
          </div>
        </Dialogo>
      )}
      {ventana?.tipo === "pendientes" && (
        <Dialogo
          titulo="Todavía tiene sesiones pagadas"
          onCerrar={() => setVentana(null)}
        >
          <p>
            No se puede dar de baja hasta resolver{" "}
            {ventana.sesiones.length === 1
              ? "esta sesión"
              : `estas ${ventana.sesiones.length} sesiones`}
            :
          </p>
          <ul className="ad-prof-pendientes">
            {ventana.sesiones.map((sesion) => (
              <li key={sesion.id}>
                <p>
                  {sesion.builder} · Sesión {sesion.numero} de {sesion.total}
                </p>
                <p>{sesion.cuando}</p>
              </li>
            ))}
          </ul>
          <p>
            El equipo les propone otra profesional. Después puedes darla de
            baja.
          </p>
          <div className="ad-prof-dialogo-acciones">
            <Boton onClick={() => setVentana(null)}>Entendido</Boton>
          </div>
        </Dialogo>
      )}
    </div>
  );
}

function Tarjeta({
  profesional,
  onBaja,
}: {
  profesional: Profesional;
  onBaja: () => void;
}) {
  const tituloId = useId();
  const visible = profesional.nombre ?? "Sin completar";
  return (
    <article className="ad-prof" aria-labelledby={tituloId}>
      <header className="ad-prof-cabecera">
        <div>
          <h3 id={tituloId}>{visible}</h3>
          <p className="ad-prof-correo">{profesional.correo}</p>
        </div>
        <span className={`ad-prof-estado ad-prof-estado--${profesional.estado}`}>
          {ETIQUETA[profesional.estado]}
        </span>
      </header>
      {profesional.estado !== "baja" && (
        <div className="ad-prof-acciones">
          <Boton variante="secundario" compacto onClick={onBaja}>
            Dar de baja a {nombreDe(profesional)}
          </Boton>
        </div>
      )}
    </article>
  );
}

function DialogoAgregar({
  pedir,
  onCerrar,
  onAgregada,
  onFallo,
}: {
  pedir: PropsPagina["pedir"];
  onCerrar: () => void;
  onAgregada: (profesional: Profesional) => void;
  onFallo: (error: unknown) => void;
}) {
  const [correo, setCorreo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    setEnviando(true);
    setError(null);
    try {
      onAgregada(
        await pedir<Profesional>("/api/admin/profesionales", {
          metodo: "POST",
          cuerpo: { correo },
        }),
      );
    } catch (fallo) {
      setEnviando(false);
      if (fallo instanceof ErrorDePeticion && fallo.estado === 422) {
        setError(fallo.message);
        return;
      }
      onFallo(fallo);
    }
  }

  return (
    <Dialogo titulo="Agregar profesional" onCerrar={onCerrar}>
      <form className="ad-prof-form" onSubmit={(e) => void enviar(e)} noValidate>
        <p>Escribe su correo de Google. Con ese correo entra a su panel.</p>
        <Campo etiqueta="Correo de Google" error={error ?? undefined}>
          {(control) => (
            <input
              {...control}
              type="email"
              inputMode="email"
              autoComplete="off"
              maxLength={254}
              placeholder="nombre@ejemplo.com"
              value={correo}
              onChange={(evento) => {
                setCorreo(evento.target.value);
                if (error) setError(null);
              }}
            />
          )}
        </Campo>
        <div className="ad-prof-dialogo-acciones">
          <Boton type="button" variante="secundario" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton type="submit" ocupado={enviando}>
            Agregar
          </Boton>
        </div>
      </form>
    </Dialogo>
  );
}
