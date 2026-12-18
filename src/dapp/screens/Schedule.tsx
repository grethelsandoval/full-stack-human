import { useId, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Globe } from "lucide-react";
import { enZona, semana } from "../../dominio/horarios";
import { Aviso, Boton } from "../../ui";
import type { Psychologist } from "../catalog";
import {
  browserTimezone,
  formatDay,
  formatShort,
  formatTime,
  offsetLabel,
} from "../scheduling";
import { Avatar, TopBar } from "../ui";
import "../estilos/agenda.css";

/** Una sesión del propio builder: explica por qué falta una hora. */
export interface SesionPropia {
  iniciaEn: Date;
  minutos: number;
  modulo: string;
}

const DIAS_HABILES = 5;

function nombreCiudad(zona: string) {
  return zona.split("/").at(-1)?.replace(/_/g, " ") ?? zona;
}

function tituloSemana(dias: string[]) {
  const formato = (dia: string, opciones: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("es-ES", { ...opciones, timeZone: "UTC" }).format(
      new Date(`${dia}T12:00:00Z`),
    );
  const [primero, ultimo] = [dias[0], dias[dias.length - 1]];
  return `Semana del ${formato(primero, { day: "numeric" })} al ${formato(
    ultimo,
    { day: "numeric", month: "long" },
  )}`;
}

function etiquetaDia(dia: string) {
  const fecha = new Date(`${dia}T12:00:00Z`);
  const corto = new Intl.DateTimeFormat("es-ES", {
    weekday: "short",
    timeZone: "UTC",
  })
    .format(fecha)
    .replace(".", "");
  return {
    corto: corto.charAt(0).toUpperCase() + corto.slice(1),
    numero: Number(dia.slice(8)),
    completo: new Intl.DateTimeFormat("es-ES", {
      dateStyle: "full",
      timeZone: "UTC",
    }).format(fecha),
  };
}

/**
 * Elegir día y hora por semana, de lunes a viernes, entre los horarios
 * abiertos de la profesional. Todo se ve en la hora de quien mira.
 */
export default function Schedule({
  title,
  step,
  heading = "Elige día y hora",
  psychologist,
  minutes,
  ctaLabel,
  horarios,
  zonaProfesional,
  propias = [],
  actual,
  ocupado,
  error,
  busy = false,
  notice,
  footnote,
  onBack,
  onConfirm,
  now = new Date(),
}: {
  title: string;
  step?: string;
  heading?: string;
  psychologist: Psychologist;
  minutes: number;
  ctaLabel: string;
  /** Inicio de cada horario que se puede reservar. */
  horarios: Date[];
  zonaProfesional: string;
  /** Sesiones del builder en otros módulos. */
  propias?: SesionPropia[];
  /** Fecha de la sesión que se está cambiando. */
  actual?: Date;
  /** Otra persona tomó el horario elegido: se ofrecen los cercanos. */
  ocupado?: { horario: Date; cercanos: Date[] } | null;
  error?: string | null;
  busy?: boolean;
  /** Aviso arriba. Como función, recibe cómo llevar el foco a los días. */
  notice?: ReactNode | ((irAlCalendario: () => void) => ReactNode);
  footnote?: ReactNode;
  onBack: () => void;
  onConfirm: (sessionAt: Date, timezone: string) => void;
  now?: Date;
}) {
  const zona = browserTimezone();
  const diaDe = (fecha: Date) => enZona(fecha, zona).dia;
  const horaDe = (fecha: Date) => formatTime(fecha, zona);

  const primera = horarios[0] ?? now;
  const [lunes, setLunes] = useState(() => semana(primera, zona).desde);
  const [dia, setDia] = useState<string | null>(null);
  const [eleccion, setElegido] = useState<Date | null>(null);
  // Si el horario dejó de estar libre, deja de estar elegido.
  const elegido =
    eleccion && horarios.some((h) => h.getTime() === eleccion.getTime())
      ? eleccion
      : null;
  const [verProfesional, setVerProfesional] = useState(false);
  const idDias = useId();

  const vista = semana(lunes, zona);
  const enSemana = horarios.filter((h) => h >= vista.desde && h < vista.hasta);
  const porDia = (d: string) => enSemana.filter((h) => diaDe(h) === d);
  // De lunes a viernes; el fin de semana solo si en la zona de quien mira
  // cae ahí un horario de la profesional (que es de lunes a viernes en la suya).
  const habiles = vista.dias.filter(
    (d, n) => n < DIAS_HABILES || porDia(d).length > 0,
  );
  // Todas las horas de la semana, para ver de un vistazo qué hay; se
  // activan las del día elegido.
  const horas = [...new Set(enSemana.map(horaDe))].sort();
  const delDia = dia ? porDia(dia) : [];
  const antes = horarios.some((h) => h < vista.desde);
  const despues = horarios.some((h) => h >= vista.hasta);
  const choques = dia ? propias.filter((p) => diaDe(p.iniciaEn) === dia) : [];
  const fin = elegido ? new Date(elegido.getTime() + minutes * 60_000) : null;

  function mover(semanas: number) {
    setLunes(
      (actual) =>
        semana(new Date(actual.getTime() + semanas * 7 * 86_400_000), zona)
          .desde,
    );
    setDia(null);
    setElegido(null);
  }

  function elegir(horario: Date) {
    setLunes(semana(horario, zona).desde);
    setDia(diaDe(horario));
    setElegido(horario);
  }

  function irAlCalendario() {
    document
      .getElementById(idDias)
      ?.querySelector<HTMLButtonElement>("button:not(:disabled)")
      ?.focus();
  }

  const subHora = (fecha: Date) =>
    verProfesional
      ? `${formatTime(fecha, zonaProfesional)} en ${nombreCiudad(zonaProfesional)}`
      : null;

  return (
    <main className="fa-main fa-agenda">
      <TopBar title={title} step={step} onBack={onBack} />
      <div className="fa-flow">
        <div className="fa-flow-body">
          {typeof notice === "function" ? notice(irAlCalendario) : notice}
          {actual && (
            <p className="fa-agenda-actual">
              Tu sesión actual: <b>{formatShort(actual, zona)}</b>
            </p>
          )}
          <p className="fa-row fa-sm fa-gap-10">
            <Avatar initials={psychologist.initials} size={36} />
            <span>
              Con <b>{psychologist.name}</b> · {minutes} min · Meet
            </span>
          </p>

          {ocupado && (
            <Aviso tono="atencion">
              <span>
                Otra persona acaba de reservar el{" "}
                <b>{formatShort(ocupado.horario, zona)}</b>.
                {ocupado.cercanos.length > 0
                  ? " Te guardamos estos horarios cercanos:"
                  : " Elige otro horario."}
              </span>
              {ocupado.cercanos.length > 0 && (
                <span className="fa-agenda-cercanos">
                  {ocupado.cercanos.map((h) => (
                    <Boton
                      key={h.toISOString()}
                      variante="secundario"
                      compacto
                      aria-pressed={elegido?.getTime() === h.getTime()}
                      onClick={() => elegir(h)}
                    >
                      {formatShort(h, zona)}
                    </Boton>
                  ))}
                </span>
              )}
            </Aviso>
          )}

          <h2 className="fa-h3 fa-mt-20">{heading}</h2>
          <p className="fa-xs fa-muted fa-row fa-gap-6 fa-mt-8">
            <Globe size={16} aria-hidden="true" /> Horario de tu zona: {zona} (
            {offsetLabel(elegido ?? now, zona)})
          </p>
          <div className="fa-agenda-herramientas">
            <Boton
              variante="secundario"
              compacto
              aria-pressed={verProfesional}
              onClick={() => setVerProfesional((v) => !v)}
            >
              Ver hora de mi profesional
            </Boton>
          </div>

          {horarios.length === 0 ? (
            <Aviso tono="info">
              Tu profesional no tiene horarios abiertos por ahora. Vuelve a
              mirar más tarde.
            </Aviso>
          ) : (
            <>
              <div className="fa-row fa-between fa-mt-12">
                <p className="fa-agenda-semana" id="fa-semana">
                  {tituloSemana(habiles)}
                </p>
                <div className="fa-row fa-gap-0">
                  <button
                    type="button"
                    className="fa-iconbtn"
                    aria-label="Semana anterior"
                    disabled={!antes}
                    onClick={() => mover(-1)}
                  >
                    <ChevronLeft size={22} />
                  </button>
                  <button
                    type="button"
                    className="fa-iconbtn"
                    aria-label="Semana siguiente"
                    disabled={!despues}
                    onClick={() => mover(1)}
                  >
                    <ChevronRight size={22} />
                  </button>
                </div>
              </div>
              <div
                id={idDias}
                className="fa-agenda-dias fa-mt-8"
                role="grid"
                aria-labelledby="fa-semana"
              >
                <div
                  role="row"
                  className="fa-agenda-fila"
                  style={{
                    gridTemplateColumns: `repeat(${habiles.length}, minmax(0, 1fr))`,
                  }}
                >
                  {habiles.map((d) => {
                    const { corto, numero, completo } = etiquetaDia(d);
                    const libres = porDia(d).length;
                    const seleccionado = d === dia;
                    return (
                      <button
                        key={d}
                        type="button"
                        role="gridcell"
                        className={`fa-agenda-dia ${libres ? "is-av" : ""} ${
                          seleccionado ? "is-sel" : ""
                        }`}
                        disabled={!libres}
                        aria-pressed={seleccionado}
                        aria-label={
                          libres ? completo : `${completo}, sin horarios`
                        }
                        onClick={() => {
                          setDia(d);
                          setElegido(null);
                        }}
                      >
                        <span>{corto}</span>
                        <b>{numero}</b>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {choques.map((p) => (
            <Aviso key={p.iniciaEn.toISOString()} tono="atencion">
              Ese día ya tienes una sesión: {p.modulo}, {horaDe(p.iniciaEn)}. No
              puedes agendar otra a esa hora; el mismo día a otra hora sí.
            </Aviso>
          ))}

          {horarios.length > 0 && (
            <>
              <h3 className="fa-agenda-dia-titulo">
                {dia
                  ? formatDay(new Date(`${dia}T12:00:00Z`), "UTC")
                  : "Elige un día"}
              </h3>
              <div
                className="fa-slots fa-mt-12"
                role="group"
                aria-label="Horarios"
              >
                {horas.map((hora) => {
                  const horario = delDia.find((h) => horaDe(h) === hora);
                  const seleccionado =
                    !!horario && elegido?.getTime() === horario.getTime();
                  const sub = horario && subHora(horario);
                  return (
                    <button
                      key={hora}
                      type="button"
                      className={`fa-slot ${seleccionado ? "is-sel" : ""}`}
                      disabled={!horario}
                      aria-pressed={seleccionado}
                      aria-label={sub ? `${hora}, ${sub}` : undefined}
                      onClick={() => horario && setElegido(horario)}
                    >
                      {hora}
                      {sub && (
                        <span className="fa-agenda-sub" aria-hidden="true">
                          {sub}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {elegido && fin && (
            <p className="fa-agenda-resumen" aria-live="polite">
              Elegiste: <b>{formatDay(elegido, zona)}</b> · {horaDe(elegido)}{" "}
              (tu hora)
              {verProfesional &&
                ` · ${formatTime(elegido, zonaProfesional)} en ${nombreCiudad(zonaProfesional)}`}{" "}
              · termina a las {horaDe(fin)}
            </p>
          )}
          {error && <Aviso tono="error">{error}</Aviso>}
          {footnote && <p className="fa-xs fa-muted fa-mt-12">{footnote}</p>}
        </div>
        <div className="fa-cta">
          <button
            type="button"
            className="fa-btn fa-btn--primary"
            disabled={!elegido || busy}
            aria-busy={busy || undefined}
            onClick={() => elegido && onConfirm(elegido, zona)}
          >
            {ctaLabel}
          </button>
        </div>
      </div>
    </main>
  );
}
