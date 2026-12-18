import { useMemo, useState } from "react";
import { CalendarPlus, ChevronLeft, ChevronRight } from "lucide-react";
import { enZona, evento, semana } from "../../dominio/horarios";
import {
  Boton,
  Cargando,
  ErrorConReintento,
  EstadoSesion,
  type EstadoDeSesion,
  Tarjeta,
  Vacio,
} from "../../ui";
import { formatDay, formatTime } from "../scheduling";
import { TopBar } from "../ui";
import "../estilos/calendario.css";

/** Una sesión del builder, lista para mostrar. */
export interface SesionCalendario {
  id: string;
  iniciaEn: Date;
  minutos: number;
  /** «Sesión 2 de 5 · Regulación de metas» */
  titulo: string;
  profesional: string;
  estado: EstadoDeSesion;
  /** Si está confirmada: false mientras falta terminar de liberar el pago. */
  pagoLiberado?: boolean;
}

const DIA_MS = 24 * 60 * 60 * 1000;
const NOMBRE_DIA = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const MESES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

/** «Semana del lunes 5 de octubre» */
function tituloSemana(lunes: string) {
  const [, mes, dia] = lunes.split("-").map(Number);
  return `Semana del lunes ${dia} de ${MESES[mes - 1]}`;
}

const TEXTO_ESTADO: Record<EstadoDeSesion, string> = {
  disponible: "Disponible",
  programada: "Programada",
  iniciada: "Iniciada",
  confirmada: "Confirmada",
  "no-realizada": "No realizada",
  "sin-confirmar": "Sin confirmar",
};

/** La que se abre al entrar: la próxima, o si no, la última. */
function elegida(sesiones: readonly SesionCalendario[], ahora: Date) {
  const ordenadas = [...sesiones].sort(
    (a, b) => a.iniciaEn.getTime() - b.iniciaEn.getTime(),
  );
  return (
    ordenadas.find(
      (sesion) =>
        sesion.iniciaEn.getTime() + sesion.minutos * 60_000 >= ahora.getTime(),
    ) ?? ordenadas.at(-1)
  );
}

export default function Calendar({
  sesiones,
  zona,
  ahora,
  cargando = false,
  error = null,
  enlaceSesion,
  onReintentar,
  onVolver,
  onAbrirSesion,
  onReprogramar,
  onModulos,
}: {
  sesiones: readonly SesionCalendario[];
  /** Zona de quien mira. */
  zona: string;
  ahora: Date;
  cargando?: boolean;
  error?: string | null;
  /** Dirección de la sesión en la app, para el evento del calendario. */
  enlaceSesion: (id: string) => string;
  onReintentar?: () => void;
  onVolver: () => void;
  onAbrirSesion: (id: string) => void;
  onReprogramar: (id: string) => void;
  onModulos: () => void;
}) {
  const inicial = elegida(sesiones, ahora);
  const [elegidaId, setElegidaId] = useState(inicial?.id ?? null);
  const [referencia, setReferencia] = useState(inicial?.iniciaEn ?? ahora);
  const [agregada, setAgregada] = useState(false);

  const { dias, desde, hasta } = useMemo(
    () => semana(referencia, zona),
    [referencia, zona],
  );
  const hoy = enZona(ahora, zona).dia;
  const actual = sesiones.find((sesion) => sesion.id === elegidaId) ?? null;

  const moverSemana = (semanas: number) => {
    setReferencia(new Date(desde.getTime() + semanas * 7 * DIA_MS + DIA_MS));
  };
  const elegir = (sesion: SesionCalendario) => {
    setElegidaId(sesion.id);
    setAgregada(false);
  };

  let contenido;
  if (cargando) {
    contenido = <Cargando texto="Cargando tu calendario…" />;
  } else if (error) {
    contenido = (
      <ErrorConReintento
        mensaje={error}
        onReintentar={() => onReintentar?.()}
      />
    );
  } else if (sesiones.length === 0) {
    contenido = (
      <Vacio
        titulo="Todavía no tienes sesiones"
        emocion="calendario"
        accion={<Boton onClick={onModulos}>Ver módulos</Boton>}
      >
        Cuando agendes una sesión, aparecerá aquí con su estado.
      </Vacio>
    );
  } else {
    const deLaSemana = sesiones
      .filter(
        (sesion) =>
          sesion.iniciaEn >= desde &&
          sesion.iniciaEn.getTime() < hasta.getTime(),
      )
      .sort((a, b) => a.iniciaEn.getTime() - b.iniciaEn.getTime());
    contenido = (
      <div className="fa-calendario-cuerpo">
        <section
          className="fa-calendario-semana"
          aria-labelledby="fa-calendario-semana"
        >
          <div className="fa-calendario-navegar">
            <h2
              id="fa-calendario-semana"
              className="fa-calendario-titulo-semana"
            >
              {tituloSemana(dias[0])}
            </h2>
            <div className="fa-calendario-botones">
              <button
                type="button"
                className="fa-iconbtn"
                aria-label="Semana anterior"
                onClick={() => moverSemana(-1)}
              >
                <ChevronLeft size={22} />
              </button>
              <button
                type="button"
                className="fa-iconbtn"
                aria-label="Semana siguiente"
                onClick={() => moverSemana(1)}
              >
                <ChevronRight size={22} />
              </button>
            </div>
          </div>
          <ol className="fa-calendario-dias" aria-label="Días de la semana">
            {dias.map((dia, i) => {
              const delDia = deLaSemana.filter(
                (sesion) => enZona(sesion.iniciaEn, zona).dia === dia,
              );
              const esHoy = dia === hoy;
              return (
                <li
                  key={dia}
                  className={`fa-calendario-dia ${esHoy ? "is-hoy" : ""}`}
                  aria-current={esHoy ? "date" : undefined}
                >
                  <p className="fa-calendario-fecha">
                    {NOMBRE_DIA[i]} {Number(dia.slice(8))}
                    {esHoy && " · hoy"}
                  </p>
                  {delDia.map((sesion) => (
                    <button
                      key={sesion.id}
                      type="button"
                      className={`fa-calendario-sesion ${sesion.id === elegidaId ? "is-elegida" : ""}`}
                      aria-pressed={sesion.id === elegidaId}
                      aria-label={`${formatDay(sesion.iniciaEn, zona)}, ${formatTime(sesion.iniciaEn, zona)}. ${sesion.titulo}. ${TEXTO_ESTADO[sesion.estado]}`}
                      onClick={() => elegir(sesion)}
                    >
                      <span className="fa-calendario-hora">
                        {formatTime(sesion.iniciaEn, zona)}
                      </span>
                      <EstadoSesion estado={sesion.estado} />
                    </button>
                  ))}
                </li>
              );
            })}
          </ol>
          {deLaSemana.length === 0 && (
            <p className="fa-calendario-nada">
              No tienes sesiones esta semana.
            </p>
          )}
        </section>

        {actual && (
          <Detalle
            sesion={actual}
            zona={zona}
            ahora={ahora}
            enlace={enlaceSesion(actual.id)}
            agregada={agregada}
            onAgregar={() => setAgregada(true)}
            onAbrir={() => onAbrirSesion(actual.id)}
            onReprogramar={() => onReprogramar(actual.id)}
          />
        )}
      </div>
    );
  }

  return (
    <main className="fa-main fa-with-tabs fa-calendario">
      <TopBar onBack={onVolver} />
      <div className="fa-page">
        <header className="fa-calendario-cabecera">
          <h1 className="fa-h1">Mi calendario</h1>
          <p className="fa-muted">Todo en tu hora local · {zona}</p>
        </header>
        {contenido}
      </div>
    </main>
  );
}

function Detalle({
  sesion,
  zona,
  ahora,
  enlace,
  agregada,
  onAgregar,
  onAbrir,
  onReprogramar,
}: {
  sesion: SesionCalendario;
  zona: string;
  ahora: Date;
  enlace: string;
  agregada: boolean;
  onAgregar: () => void;
  onAbrir: () => void;
  onReprogramar: () => void;
}) {
  const verSesion = (
    <Boton variante="secundario" onClick={onAbrir}>
      Ver mi sesión
    </Boton>
  );
  return (
    <Tarjeta
      destacada
      className="fa-calendario-detalle"
      role="region"
      aria-label="Sesión elegida"
    >
      <EstadoSesion estado={sesion.estado} />
      <p className="fa-calendario-cuando">
        {formatDay(sesion.iniciaEn, zona)}, {formatTime(sesion.iniciaEn, zona)}
      </p>
      <h2 className="fa-calendario-que">{sesion.titulo}</h2>
      <p className="fa-muted">
        {sesion.minutos} minutos · con {sesion.profesional}
      </p>

      {sesion.estado === "programada" && (
        <>
          <div className="fa-calendario-acciones">
            <Boton onClick={onAbrir}>Ver mi sesión</Boton>
            <Boton variante="secundario" onClick={onReprogramar}>
              Reprogramar
            </Boton>
          </div>
          <Agregar
            sesion={sesion}
            enlace={enlace}
            ahora={ahora}
            agregada={agregada}
            onAgregar={onAgregar}
          />
        </>
      )}
      {sesion.estado === "iniciada" && (
        <>
          <p>Tu profesional la inició. Si ya terminó, confírmala.</p>
          <div className="fa-calendario-acciones">
            <Boton onClick={onAbrir}>Ver mi sesión</Boton>
          </div>
        </>
      )}
      {sesion.estado === "confirmada" &&
        (sesion.pagoLiberado === false ? (
          <>
            <p>
              La confirmaste. Falta terminar de liberar el pago: abre tu sesión
              para completarlo.
            </p>
            <div className="fa-calendario-acciones">
              <Boton onClick={onAbrir}>Ver mi sesión</Boton>
            </div>
          </>
        ) : (
          <>
            <p>La confirmaste y tu pago se liberó. No tienes nada pendiente.</p>
            <div className="fa-calendario-acciones">{verSesion}</div>
          </>
        ))}
      {(sesion.estado === "no-realizada" ||
        sesion.estado === "sin-confirmar") && (
        <>
          <p>Esta sesión no se completó. Abre la sesión para ver qué pasó.</p>
          <div className="fa-calendario-acciones">
            <Boton onClick={onAbrir}>Ver qué pasó</Boton>
          </div>
        </>
      )}
    </Tarjeta>
  );
}

function Agregar({
  sesion,
  enlace,
  ahora,
  agregada,
  onAgregar,
}: {
  sesion: SesionCalendario;
  enlace: string;
  ahora: Date;
  agregada: boolean;
  onAgregar: () => void;
}) {
  const { ics, google, outlook } = evento({
    id: sesion.id,
    iniciaEn: sesion.iniciaEn,
    minutos: sesion.minutos,
    enlace,
    ahora,
  });
  return (
    <div className="fa-calendario-agregar">
      <p className="fa-calendario-agregar-titulo">
        <CalendarPlus size={18} aria-hidden="true" /> Agrégala también a
      </p>
      <div className="fa-calendario-acciones">
        <a
          className="ui-boton ui-boton--secundario ui-boton--compacto"
          href={google}
          target="_blank"
          rel="noopener noreferrer"
          onClick={onAgregar}
        >
          Google Calendar
        </a>
        <a
          className="ui-boton ui-boton--secundario ui-boton--compacto"
          href={outlook}
          target="_blank"
          rel="noopener noreferrer"
          onClick={onAgregar}
        >
          Outlook
        </a>
        <a
          className="ui-boton ui-boton--secundario ui-boton--compacto"
          href={`data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}`}
          download="sesion-full-stack-human.ics"
          onClick={onAgregar}
        >
          Archivo .ics
        </a>
      </div>
      <p className="fa-xs fa-muted">
        En tu calendario externo se guarda solo como «Sesión en Full Stack
        Human».
      </p>
      {agregada && (
        <p role="status" className="fa-calendario-listo">
          Listo. La sesión quedó en tu calendario, con el enlace a la app para
          entrar.
        </p>
      )}
    </div>
  );
}
