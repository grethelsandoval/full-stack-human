import { useEffect, useState, type MouseEvent } from "react";
import { User, Video } from "lucide-react";
import { enZona } from "../../dominio/horarios";
import { formatear } from "../../dominio/pagos";
import type { PropsPagina } from "../../panel/Marco";
import { ErrorDePeticion, useDatos } from "../../panel/usarDatos";
import {
  Aviso,
  Boton,
  BotonEnlace,
  Cargando,
  Dialogo,
  ErrorConReintento,
  EstadoSesion,
  type EstadoDeSesion,
} from "../../ui";
import "./builder.css";
import "./sesion.css";

/** La hora la pone el servidor. Este lapso solo vuelve a pedirla. */
const RELOJ_MS = 400;

interface BuilderDeSesion {
  id: string;
  nombre: string | null;
}

interface PagoDeSesion {
  texto: string | null;
  centavos: number | null;
}

interface DetalleSesion {
  id: string;
  numero: number;
  total: number;
  modulo: string;
  estado: string;
  iniciaEn: string;
  fecha: string;
  hora: string;
  horaAlumno: string;
  zona: string;
  ahora: string;
  sala: string | null;
  salaAbierta: boolean;
  puedeIniciar: boolean;
  puedeRegistrarFalta: boolean;
  faltaEn: string | null;
  pago: PagoDeSesion | null;
}

function useRelojServidor(estado: string, recargar: () => void) {
  useEffect(() => {
    if (estado !== "listo") return undefined;
    const id = window.setInterval(recargar, RELOJ_MS);
    return () => window.clearInterval(id);
  }, [estado, recargar]);
}

function inicialDe(nombre: string | null) {
  const letra = nombre?.trim().match(/\p{L}/u)?.[0];
  return (letra ?? "?").toUpperCase();
}

function chipDe(estado: string): EstadoDeSesion {
  switch (estado) {
    case "reservada":
      return "programada";
    case "iniciada":
      return "iniciada";
    case "confirmada":
      return "confirmada";
    case "sin_respuesta":
      return "sin-confirmar";
    default:
      return "no-realizada";
  }
}

function lineaPago(pago: PagoDeSesion) {
  const texto = pago.texto ?? "Por definir";
  if (pago.centavos === null) return texto;
  return `${texto} · ${formatear({ centavos: pago.centavos, moneda: "BOB" })}`;
}

function alIr(
  evento: MouseEvent<HTMLAnchorElement>,
  ir: (camino: string) => void,
  camino: string,
) {
  if (
    evento.metaKey ||
    evento.ctrlKey ||
    evento.shiftKey ||
    evento.altKey ||
    evento.button !== 0
  ) {
    return;
  }
  evento.preventDefault();
  ir(camino);
}

function mensajeDe(error: unknown) {
  return error instanceof ErrorDePeticion
    ? error.message
    : "No se pudo guardar el cambio. Inténtalo otra vez.";
}

/** Detalle: estado, hora de los dos, sala, pago, inicio y falta. */
export default function Sesion({ pedir, parametro, ir }: PropsPagina) {
  const detalle = useDatos<DetalleSesion>(
    pedir,
    parametro ? `/api/profesional/sesiones/${parametro}` : null,
  );
  const builder = useDatos<BuilderDeSesion>(
    pedir,
    parametro ? `/api/profesional/sesiones/${parametro}/builder` : null,
  );
  useRelojServidor(detalle.estado, detalle.recargar);
  const [confirmarFalta, setConfirmarFalta] = useState(false);
  const [ocupado, setOcupado] = useState<"iniciar" | "falta" | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!parametro) {
    return (
      <ErrorConReintento
        mensaje="No encontramos lo que buscas."
        onReintentar={() => ir("calendario")}
      />
    );
  }
  if (detalle.estado === "cargando" || builder.estado === "cargando") {
    return <Cargando texto="Cargando la sesión…" />;
  }
  if (detalle.estado === "error") {
    return (
      <ErrorConReintento
        mensaje={detalle.mensaje}
        onReintentar={detalle.recargar}
        reintentando={detalle.recargando}
      />
    );
  }
  if (builder.estado === "error") {
    return (
      <ErrorConReintento
        mensaje={builder.mensaje}
        onReintentar={builder.recargar}
        reintentando={builder.recargando}
      />
    );
  }

  const sesion = detalle.datos;
  const { id, nombre } = builder.datos;
  const antesDeLaSala =
    !sesion.salaAbierta && Date.parse(sesion.ahora) < Date.parse(sesion.iniciaEn);
  const horaFalta = sesion.faltaEn
    ? enZona(new Date(sesion.faltaEn), sesion.zona).hora
    : null;

  async function iniciar() {
    setOcupado("iniciar");
    setError(null);
    try {
      await pedir(`/api/sesiones/${sesion.id}/iniciar`, { metodo: "POST" });
      detalle.recargar();
    } catch (fallo) {
      setError(mensajeDe(fallo));
    } finally {
      setOcupado(null);
    }
  }

  async function registrarFalta() {
    setOcupado("falta");
    setError(null);
    try {
      await pedir(`/api/sesiones/${sesion.id}/falta`, { metodo: "POST" });
      setConfirmarFalta(false);
      detalle.recargar();
    } catch (fallo) {
      setError(mensajeDe(fallo));
    } finally {
      setOcupado(null);
    }
  }

  return (
    <div className="prof-sesion">
      <a
        className="prof-sesion-volver"
        href="/profesional"
        onClick={(evento) => alIr(evento, ir, "")}
      >
        Volver a la semana
      </a>
      <article className="prof-sesion-detalle" aria-labelledby="prof-sesion-titulo">
        <h2 id="prof-sesion-titulo">
          Sesión {sesion.numero} de {sesion.total}
        </h2>
        <p className="prof-sesion-modulo">{sesion.modulo}</p>
        <div aria-live="polite">
          <EstadoSesion estado={chipDe(sesion.estado)} />
          {horaFalta && <p>Quedó registrado a las {horaFalta}.</p>}
        </div>
        <p>{sesion.fecha}</p>
        <p>Tu hora {sesion.hora}</p>
        <p>Hora del alumno {sesion.horaAlumno}</p>
        <p>{sesion.pago ? lineaPago(sesion.pago) : "Por definir"}</p>
        {sesion.salaAbierta && sesion.sala ? (
          <BotonEnlace
            href={sesion.sala}
            variante="secundario"
            target="_blank"
            rel="noreferrer"
          >
            <Video aria-hidden="true" size={20} />
            Entrar a la sala
          </BotonEnlace>
        ) : (
          <p>
            {!sesion.sala
              ? "Por definir"
              : antesDeLaSala
                ? "La sala se abre 10 minutos antes."
                : "La sala ya no está abierta."}
          </p>
        )}
        <div className="prof-sesion-acciones">
          {sesion.puedeIniciar && (
            <Boton ocupado={ocupado === "iniciar"} onClick={() => void iniciar()}>
              Marcar como iniciada
            </Boton>
          )}
          {sesion.puedeRegistrarFalta && (
            <Boton variante="peligro" onClick={() => setConfirmarFalta(true)}>
              El alumno no se presentó
            </Boton>
          )}
        </div>
        {error && !confirmarFalta && <Aviso tono="error">{error}</Aviso>}
      </article>

      <section className="prof-sesion-builder" aria-label="Tu builder">
        <p className="prof-builder-ceja">Tu builder</p>
        <div className="prof-builder-persona">
          <span className="prof-builder-inicial" aria-hidden="true">
            {inicialDe(nombre)}
          </span>
          <p>
            <strong>{nombre?.trim() || "Sin completar"}</strong>
          </p>
        </div>
        <Boton variante="secundario" onClick={() => ir(`builder/${id}`)}>
          <User aria-hidden="true" size={20} />
          Ver su perfil
        </Boton>
      </section>

      {confirmarFalta && (
        <Dialogo
          titulo="¿El alumno no se presentó?"
          onCerrar={() => setConfirmarFalta(false)}
        >
          <p>
            Queda registrado con la hora y <strong>no se puede cambiar después</strong>.
            Si es su primera falta, tiene 48 horas para reponer la sesión sin pagar de
            nuevo.
          </p>
          {error && <Aviso tono="error">{error}</Aviso>}
          <div className="prof-sesion-acciones">
            <Boton variante="secundario" onClick={() => setConfirmarFalta(false)}>
              Cancelar
            </Boton>
            <Boton
              variante="peligro"
              ocupado={ocupado === "falta"}
              onClick={() => void registrarFalta()}
            >
              Registrar la falta
            </Boton>
          </div>
        </Dialogo>
      )}
    </div>
  );
}
