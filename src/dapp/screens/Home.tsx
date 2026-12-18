import type { ReactNode } from "react";
import { Award, CalendarDays, ListChecks } from "lucide-react";
import { Boton, BotonEnlace } from "../../ui";
import { catalog, LAYER_ORDER, LAYERS, type TrainingModule } from "../catalog";
import {
  type Booking,
  meetIsOpen,
  minutesUntil,
  type ModuleProgress,
  moduleProgress,
} from "../bookings";
import { lowestLayers, type CheckResult } from "../humanStackCheck";
import { Avatar, RowLink, Segments, TopBar } from "../ui";
import "../estilos/panel.css";

/* ---------- Piezas comunes ---------- */

/** «Martes 6 de octubre, 19:00», en la zona de quien reservó. */
function fechaSesion(reserva: Booking) {
  const partes = new Intl.DateTimeFormat("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: reserva.timezone,
  }).formatToParts(new Date(reserva.sessionAt));
  const de = (tipo: string) => partes.find((p) => p.type === tipo)?.value ?? "";
  const dia = `${de("weekday")} ${de("day")} de ${de("month")}`.replace(
    /^\p{L}/u,
    (c) => c.toUpperCase(),
  );
  return `${dia}, ${de("hour")}:${de("minute")}`;
}

function saludo(now: Date) {
  return new Intl.DateTimeFormat("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
  })
    .format(now)
    .replace(/^\p{L}/u, (c) => c.toUpperCase());
}

/** Pago protegido: la sesión sigue su curso. */
const enCurso = (reserva: Booking) =>
  reserva.status === "funded" || reserva.status === "approved";

/** Una tarjeta con su etiqueta, que le da nombre, y su título. */
function Tarjeta({
  id,
  etiqueta,
  titulo,
  tono = "menta",
  children,
}: {
  id: string;
  etiqueta: string;
  titulo: ReactNode;
  tono?: "menta" | "coral" | "lima" | "amarillo" | "rojo";
  children?: ReactNode;
}) {
  return (
    <article
      className={`fa-card fa-hoy fa-hoy--${tono}`}
      aria-labelledby={`${id}-etiqueta`}
    >
      <p className="fa-hoy-etiqueta" id={`${id}-etiqueta`}>
        {etiqueta}
      </p>
      <h2 className="fa-hoy-titulo" id={`${id}-titulo`}>
        {titulo}
      </h2>
      {children}
    </article>
  );
}

function Acciones({ children }: { children: ReactNode }) {
  return <div className="fa-hoy-acciones">{children}</div>;
}

/* ---------- Panel principal ---------- */

interface ModuloEnCurso {
  module: TrainingModule;
  progress: ModuleProgress;
}

function LoProximo({
  check,
  enCursoAhora,
  modules,
  now,
  onCheck,
  onCatalog,
  onOpenBooking,
  onSchedule,
  onReschedule,
  onCertificate,
}: {
  check: CheckResult | null;
  enCursoAhora: ModuloEnCurso[];
  modules: TrainingModule[];
  now: Date;
  onCheck: () => void;
  onCatalog: () => void;
  onOpenBooking: (booking: Booking) => void;
  onSchedule: (module: TrainingModule) => void;
  onReschedule: (booking: Booking) => void;
  onCertificate: (module: TrainingModule) => void;
}) {
  const proxima = enCursoAhora
    .filter(({ progress }) => !progress.abandoned && progress.active)
    .map(({ module, progress }) => ({ module, booking: progress.active! }))
    .sort(
      (a, b) =>
        Date.parse(a.booking.sessionAt) - Date.parse(b.booking.sessionAt),
    )[0];

  if (proxima) {
    const { module, booking } = proxima;
    return (
      <Tarjeta
        id="fa-hoy-proxima"
        etiqueta={`Tu próxima sesión · Sesión ${booking.sessionNumber} de ${module.sessions}`}
        titulo={fechaSesion(booking)}
        tono="coral"
      >
        <p>
          En tu hora local · {module.skill} · {module.sessionMinutes} minutos
          por Google Meet, con tu profesional.
        </p>
        <Acciones>
          <Boton variante="principal" onClick={() => onOpenBooking(booking)}>
            Ver mi sesión
          </Boton>
          <BotonEnlace variante="secundario" href="#/calendario">
            Ver en mi calendario
          </BotonEnlace>
          {booking.status === "funded" && minutesUntil(booking, now) > 0 && (
            <Boton variante="secundario" onClick={() => onReschedule(booking)}>
              Reprogramar
            </Boton>
          )}
        </Acciones>
      </Tarjeta>
    );
  }

  if (!check) {
    return (
      <Tarjeta
        id="fa-hoy-check"
        etiqueta="Lo próximo"
        titulo="Empieza por saber dónde estás"
      >
        <p>
          10 preguntas, cerca de 1 minuto. Te muestra qué capa conviene entrenar
          primero.
        </p>
        <Acciones>
          <Boton variante="principal" onClick={onCheck}>
            Haz el Human Stack Check
          </Boton>
        </Acciones>
      </Tarjeta>
    );
  }

  const porAgendar = enCursoAhora.find(
    ({ progress }) => !progress.completed && !progress.abandoned,
  );
  if (porAgendar) {
    const { module, progress } = porAgendar;
    return (
      <Tarjeta
        id="fa-hoy-agendar"
        etiqueta={progress.released > 0 ? "¡Vas muy bien!" : "Lo que sigue"}
        titulo={`Agenda tu sesión ${progress.nextSessionNumber} de ${progress.total}`}
        tono="lima"
      >
        <p>
          Elige un horario de tu profesional, en tu hora local.
          {progress.paidInFull &&
            " No pagas de nuevo: ya pagaste el módulo completo."}
        </p>
        <Acciones>
          <Boton variante="principal" onClick={() => onSchedule(module)}>
            Agendar mi próxima sesión
          </Boton>
        </Acciones>
      </Tarjeta>
    );
  }

  const terminado = enCursoAhora.find(({ progress }) => progress.completed);
  if (terminado) {
    return (
      <Tarjeta
        id="fa-hoy-cima"
        etiqueta="Llegaste a la cima"
        titulo={`Terminaste ${terminado.module.skill}`}
        tono="amarillo"
      >
        <p>Tu certificado verificable está listo para crear.</p>
        <Acciones>
          <Boton
            variante="principal"
            onClick={() => onCertificate(terminado.module)}
          >
            Crear mi certificado
          </Boton>
        </Acciones>
      </Tarjeta>
    );
  }

  const capa = lowestLayers(check.scores)[0];
  const sugerido = modules.find((module) => module.layer === capa);
  return (
    <Tarjeta
      id="fa-hoy-sugerencia"
      etiqueta="Según tu check"
      titulo={`Te sugerimos entrenar tu capa ${LAYERS[capa].name}`}
    >
      {sugerido && (
        <p>
          Módulo disponible: <b>{sugerido.skill}</b>. {sugerido.summary}
        </p>
      )}
      <Acciones>
        <Boton variante="principal" onClick={onCatalog}>
          Explorar módulos sugeridos
        </Boton>
      </Acciones>
    </Tarjeta>
  );
}

function AvisoDeSesion({
  booking,
  now,
  onOpen,
}: {
  booking: Booking;
  now: Date;
  onOpen: () => void;
}) {
  const minutos = minutesUntil(booking, now);
  return (
    <div className="fa-hoy-aviso" role="status">
      <p>
        <b>
          {minutos > 0
            ? `Tu sesión empieza en ${minutos} ${minutos === 1 ? "minuto" : "minutos"}`
            : "Tu sesión ya empezó"}
        </b>
      </p>
      <Boton variante="principal" onClick={onOpen}>
        Entrar a mi sesión
      </Boton>
    </div>
  );
}

function Camino({
  enCursoAhora,
  onOpenModule,
}: {
  enCursoAhora: ModuloEnCurso[];
  onOpenModule: (module: TrainingModule) => void;
}) {
  return (
    <section className="fa-card fa-camino" aria-labelledby="fa-camino-titulo">
      <h2 className="fa-h3" id="fa-camino-titulo">
        Tu camino a la cima
      </h2>
      {enCursoAhora.length === 0 ? (
        <p className="fa-muted">
          Aquí verás tu avance cuando elijas tu primer módulo.
        </p>
      ) : (
        enCursoAhora.map(({ module, progress }) => (
          <div key={module.id} className="fa-camino-modulo">
            <p>
              <b>{module.skill}</b> · {LAYERS[module.layer].name}
            </p>
            <p className="fa-sm fa-muted">
              {progress.abandoned
                ? "Abandonado"
                : `${progress.released} de ${progress.total} sesiones confirmadas`}
            </p>
            <ol
              className="fa-camino-pasos"
              aria-label={`Sesiones de ${module.skill}`}
            >
              {Array.from({ length: progress.total }, (_, i) => {
                const hecha = i < progress.released;
                return (
                  <li key={i} className={hecha ? "is-hecha" : undefined}>
                    <span aria-hidden="true">{hecha ? "✓" : i + 1}</span>
                    <span className="fa-sr">
                      Sesión {i + 1}: {hecha ? "confirmada" : "pendiente"}
                    </span>
                  </li>
                );
              })}
            </ol>
            <Boton
              variante="secundario"
              compacto
              onClick={() => onOpenModule(module)}
            >
              Ver mi módulo
            </Boton>
          </div>
        ))
      )}
    </section>
  );
}

export default function Home({
  name,
  modules = catalog,
  bookings,
  check,
  onOpenBooking,
  onOpenModule,
  onCheck,
  onCatalog,
  onSchedule,
  onReschedule,
  onCertificate,
  now = new Date(),
}: {
  name: string;
  modules?: TrainingModule[];
  bookings: Booking[];
  check: CheckResult | null;
  onOpenBooking: (booking: Booking) => void;
  /** Abre «Mi módulo». */
  onOpenModule: (module: TrainingModule) => void;
  onCheck: () => void;
  onCatalog: () => void;
  onSchedule: (module: TrainingModule) => void;
  onReschedule: (booking: Booking) => void;
  onCertificate: (module: TrainingModule) => void;
  now?: Date;
}) {
  const enCursoAhora = modules
    .map((module) => ({
      module,
      progress: moduleProgress(bookings, module.id, module),
    }))
    .filter(({ progress }) => progress.sessions.length > 0);
  const abierta = enCursoAhora
    .map(({ progress }) => progress.active)
    .find(
      (reserva): reserva is Booking =>
        reserva !== null && enCurso(reserva) && meetIsOpen(reserva, now),
    );

  return (
    <main className="fa-main fa-with-tabs fa-glow-coral fa-panel">
      <div className="fa-page">
        {abierta && (
          <AvisoDeSesion
            booking={abierta}
            now={now}
            onOpen={() => onOpenBooking(abierta)}
          />
        )}
        <header>
          <p className="fa-sm fa-muted">{saludo(now)}</p>
          <h1 className="fa-h1 fa-h1--sm">Hola, {name}</h1>
        </header>

        <section className="fa-panel-proximo" aria-labelledby="fa-proximo">
          <h2 className="fa-sr" id="fa-proximo">
            Lo próximo
          </h2>
          <LoProximo
            check={check}
            enCursoAhora={enCursoAhora}
            modules={modules}
            now={now}
            onCheck={onCheck}
            onCatalog={onCatalog}
            onOpenBooking={onOpenBooking}
            onSchedule={onSchedule}
            onReschedule={onReschedule}
            onCertificate={onCertificate}
          />
        </section>

        <Camino enCursoAhora={enCursoAhora} onOpenModule={onOpenModule} />

        <nav className="fa-panel-accesos" aria-label="Accesos">
          <a className="fa-card fa-acceso" href="#/sesiones">
            <ListChecks size={24} aria-hidden="true" />
            <span>
              <b>Mis sesiones</b>
            </span>
          </a>
          <a className="fa-card fa-acceso" href="#/credenciales">
            <Award size={24} aria-hidden="true" />
            <span>
              <b>Certificados</b>
              <span className="fa-xs fa-muted fa-block">
                Tus logros verificables
              </span>
            </span>
          </a>
          <a className="fa-card fa-acceso" href="#/calendario">
            <CalendarDays size={24} aria-hidden="true" />
            <span>
              <b>Mi calendario</b>
            </span>
          </a>
        </nav>

        {check && (
          <RowLink onClick={onCheck}>
            <span className="fa-label">Tu Human Stack Check</span>
            <span className="fa-minibars fa-mt-10" aria-hidden="true">
              {LAYER_ORDER.map((layer) => (
                <i
                  key={layer}
                  style={{
                    height: `${check.scores[layer] * 10}%`,
                    background: LAYERS[layer].color,
                  }}
                />
              ))}
            </span>
            <span className="fa-xs fa-muted fa-block fa-mt-8">
              {LAYER_ORDER.map(
                (l) => `${LAYERS[l].name} ${check.scores[l]}`,
              ).join(" · ")}
            </span>
          </RowLink>
        )}
      </div>
    </main>
  );
}

/* ---------- Mi módulo ---------- */

type EstadoFila = {
  chip: string;
  tono: "programada" | "iniciada" | "confirmada" | "falta" | "pendiente";
  detalle: string;
};

function estadoDeFila(
  numero: number,
  reserva: Booking | undefined,
  progress: ModuleProgress,
): EstadoFila {
  if (reserva) {
    const fecha = fechaSesion(reserva);
    if (reserva.studentAbsentAt)
      return { chip: "✕ No realizada", tono: "falta", detalle: fecha };
    switch (reserva.status) {
      case "released":
        return { chip: "✓ Confirmada", tono: "confirmada", detalle: fecha };
      case "disputed":
        return { chip: "⚑ En revisión", tono: "falta", detalle: fecha };
      case "created":
        return { chip: "○ Sin pagar", tono: "pendiente", detalle: fecha };
      default:
        return reserva.psychologistMarkedAt
          ? { chip: "▶ Iniciada", tono: "iniciada", detalle: fecha }
          : { chip: "● Programada", tono: "programada", detalle: fecha };
    }
  }
  if (progress.abandoned)
    return {
      chip: "— Cerrada",
      tono: "pendiente",
      detalle: "Ya no se puede agendar",
    };
  const siguiente = !progress.active && numero === progress.nextSessionNumber;
  return {
    chip: "○ Por agendar",
    tono: "pendiente",
    detalle: siguiente
      ? "Elige cuándo"
      : "Se habilita al completar la anterior",
  };
}

function Ahora({
  module,
  progress,
  onOpenBooking,
  onConfirm,
  onReport,
  onSchedule,
  onCertificate,
  onCatalog,
}: {
  module: TrainingModule;
  progress: ModuleProgress;
  onOpenBooking: (booking: Booking) => void;
  onConfirm: (booking: Booking) => void;
  onReport: (booking: Booking) => void;
  onSchedule: () => void;
  onCertificate: () => void;
  onCatalog: () => void;
}) {
  const { active, total } = progress;

  if (progress.abandoned) {
    return (
      <Tarjeta
        id="fa-ahora"
        etiqueta="Módulo abandonado"
        titulo="Este módulo quedó como «Abandonado»"
        tono="rojo"
      >
        <p>
          Faltaste por segunda vez. Se liberó lo que quedaba retenido y ya no
          puedes agendar más sesiones de este módulo. Coordina con tu
          profesional cómo seguir.
        </p>
        <Acciones>
          <BotonEnlace variante="ayuda" href="#/ayuda">
            Pedir ayuda
          </BotonEnlace>
          <Boton variante="secundario" onClick={onCatalog}>
            Ver otros módulos
          </Boton>
        </Acciones>
      </Tarjeta>
    );
  }

  if (progress.completed) {
    return (
      <Tarjeta
        id="fa-ahora"
        etiqueta="Llegaste a la cima"
        titulo="Completaste el módulo"
        tono="amarillo"
      >
        <p>
          Tus {total} sesiones están confirmadas. Ya puedes crear tu
          certificado.
        </p>
        <Acciones>
          <Boton variante="principal" onClick={onCertificate}>
            Crear mi certificado
          </Boton>
        </Acciones>
      </Tarjeta>
    );
  }

  if (active) {
    if (
      enCurso(active) &&
      active.psychologistMarkedAt &&
      !active.studentAbsentAt
    ) {
      return (
        <Tarjeta
          id="fa-ahora"
          etiqueta="Falta tu confirmación"
          titulo={`¿Ya realizaste tu sesión ${active.sessionNumber}?`}
          tono="coral"
        >
          <p>
            Tu profesional la inició. Si ya terminó, confírmala y tu pago se
            libera.
          </p>
          <Acciones>
            <Boton variante="principal" onClick={() => onConfirm(active)}>
              Ya realicé mi sesión
            </Boton>
            <Boton variante="secundario" onClick={() => onReport(active)}>
              Reportar un problema
            </Boton>
          </Acciones>
        </Tarjeta>
      );
    }
    const primera = active.sessionNumber === 1;
    return (
      <Tarjeta
        id="fa-ahora"
        etiqueta={primera ? "Tu primera sesión" : "Tu próxima sesión"}
        titulo={fechaSesion(active)}
        tono="coral"
      >
        <p>
          {primera
            ? "Conoces a tu profesional y respondes dos pruebas. Te envía el enlace durante la sesión."
            : `Sesión ${active.sessionNumber} de ${total} · ${module.sessionMinutes} minutos · tu hora local`}
        </p>
        <Acciones>
          <Boton variante="principal" onClick={() => onOpenBooking(active)}>
            Ver mi sesión
          </Boton>
          <BotonEnlace variante="secundario" href="#/calendario">
            Ver en mi calendario
          </BotonEnlace>
        </Acciones>
      </Tarjeta>
    );
  }

  const titulo = `Agenda tu sesión ${progress.nextSessionNumber} de ${total}`;
  if (progress.paidInFull) {
    return (
      <Tarjeta
        id="fa-ahora"
        etiqueta="Módulo completo · ya pagado"
        titulo={titulo}
        tono="lima"
      >
        <p>
          No pagas de nuevo: ya pagaste las {total} sesiones. Se libera una
          parte por cada sesión que completas.
        </p>
        <p className="fa-sm fa-muted">
          Liberado: {progress.released} de {total} sesiones. El resto sigue
          protegido.
        </p>
        <Acciones>
          <Boton variante="principal" onClick={onSchedule}>
            Agendar la siguiente
          </Boton>
          <BotonEnlace variante="secundario" href="#/pagos">
            Ver mi pago
          </BotonEnlace>
        </Acciones>
      </Tarjeta>
    );
  }
  return (
    <Tarjeta id="fa-ahora" etiqueta="Lo que sigue" titulo={titulo} tono="lima">
      <p>Elige un horario de tu profesional, en tu hora local.</p>
      <Acciones>
        <Boton variante="principal" onClick={onSchedule}>
          Agendar la siguiente
        </Boton>
      </Acciones>
    </Tarjeta>
  );
}

export function MiModulo({
  module,
  bookings,
  onBack,
  onOpenBooking,
  onConfirm,
  onReport,
  onSchedule,
  onCertificate,
  onCatalog,
}: {
  module: TrainingModule;
  bookings: Booking[];
  onBack: () => void;
  onOpenBooking: (booking: Booking) => void;
  onConfirm: (booking: Booking) => void;
  onReport: (booking: Booking) => void;
  onSchedule: () => void;
  onCertificate: () => void;
  onCatalog: () => void;
}) {
  const progress = moduleProgress(bookings, module.id, module);
  const { total } = progress;
  const capa = LAYERS[module.layer];
  // La última reserva de cada número: una sesión repuesta reemplaza a la anterior.
  const porNumero = new Map(
    progress.sessions.map((reserva) => [reserva.sessionNumber, reserva]),
  );
  const primeraHecha = progress.sessions.some(
    (reserva) => reserva.sessionNumber === 1 && reserva.status === "released",
  );

  return (
    <main className="fa-main fa-panel fa-mi-modulo">
      <TopBar title="Mi módulo" onBack={onBack} />
      <div className="fa-page">
        <header className="fa-mi-modulo-cabecera">
          <p className="fa-label" style={{ color: capa.color }}>
            {capa.name} · {capa.domain}
          </p>
          <h1 className="fa-h1 fa-h1--sm">{module.skill}</h1>
          <p className="fa-sm fa-muted">
            {progress.abandoned
              ? "Abandonado"
              : `${progress.released} de ${total} sesiones confirmadas`}
          </p>
          <Segments total={total} done={progress.released} />
        </header>

        <section aria-label="Ahora">
          <Ahora
            module={module}
            progress={progress}
            onOpenBooking={onOpenBooking}
            onConfirm={onConfirm}
            onReport={onReport}
            onSchedule={onSchedule}
            onCertificate={onCertificate}
            onCatalog={onCatalog}
          />
        </section>

        <section className="fa-card" aria-labelledby="fa-sesiones-titulo">
          <h2 className="fa-h3" id="fa-sesiones-titulo">
            Tus {total} sesiones
          </h2>
          <ol
            className="fa-sesiones-modulo"
            aria-label={`Tus ${total} sesiones`}
          >
            {Array.from({ length: total }, (_, i) => {
              const numero = i + 1;
              const reserva = porNumero.get(numero);
              const fila = estadoDeFila(numero, reserva, progress);
              return (
                <li key={numero}>
                  <span
                    className={`fa-sesion-num${fila.tono === "confirmada" ? " is-hecha" : ""}`}
                    aria-hidden="true"
                  >
                    {numero}
                  </span>
                  <span className="fa-sesion-texto">
                    <b>Sesión {numero}</b>
                    <span className="fa-xs fa-muted fa-block">
                      {fila.detalle}
                    </span>
                  </span>
                  <span
                    className={`fa-chip-estado fa-chip-estado--${fila.tono}`}
                  >
                    {fila.chip}
                  </span>
                </li>
              );
            })}
          </ol>
        </section>

        <section className="fa-card" aria-labelledby="fa-pruebas-titulo">
          <h2 className="fa-h3" id="fa-pruebas-titulo">
            Mis pruebas
          </h2>
          {primeraHecha ? (
            <p className="fa-sm">
              Las respondes con el enlace que te envía tu profesional.
            </p>
          ) : (
            <p className="fa-sm">
              <span className="fa-chip-estado fa-chip-estado--pendiente">
                ○ Pendientes
              </span>{" "}
              Las respondes durante tu primera sesión.
            </p>
          )}
          <a className="fa-sm" href="#/pruebas">
            Ver mis pruebas
          </a>
        </section>

        <section className="fa-card" aria-labelledby="fa-quien-titulo">
          <h2 className="fa-h3" id="fa-quien-titulo">
            Quién te acompaña
          </h2>
          <div className="fa-quien">
            <Avatar initials={module.psychologist.initials} size={52} />
            <div>
              <b>{module.psychologist.name}</b>
              <p className="fa-xs fa-muted">{module.psychologist.role}</p>
              {module.psychologist.bio && (
                <p className="fa-sm">{module.psychologist.bio}</p>
              )}
              <p className="fa-sm fa-mt-8">
                Diseñó este módulo y te acompaña en las {total} sesiones.
              </p>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
