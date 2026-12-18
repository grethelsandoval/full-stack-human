import { useState, type CSSProperties, type ReactNode } from "react";
import {
  Check,
  CircleCheck,
  Clock,
  Fingerprint,
  Lock,
  RefreshCw,
  User,
  Video,
} from "lucide-react";
import { Aviso, Boton, Carita, type Emocion } from "../../ui";
import { LAYERS, layerLabel, type TrainingModule } from "../catalog";
import {
  AUTO_RELEASE_HOURS,
  autoReleaseAt,
  type Booking,
  canConfirm,
  canMakeUp,
  canReschedule,
  isAbsence,
  markedAt,
  makeUpDeadline,
  meetIsOpen,
  minutesUntil,
  type ModuleProgress,
  notStarted,
  rescheduleDeadline,
  sessionEnd,
  sessionHasPassed,
  START_GRACE_MINUTES,
  startDeadline,
} from "../bookings";
import { MEET_OPENS_MINUTES, RESCHEDULE_NOTICE_HOURS } from "../config";
import { formatDay, formatShort, formatTime, offsetLabel } from "../scheduling";
import { formatear } from "../../dominio/pagos";
import { STELLAR_EXPERT } from "../config";
import { formatAmount } from "../stellar";
import {
  Avatar,
  ExplorerLink,
  Hash,
  IconCredencial,
  Kv,
  Label,
  Segments,
  Spinner,
  TopBar,
  TxLink,
} from "../ui";
import "../estilos/sesion.css";

export type ConfirmStep = "idle" | "fund" | "approve" | "release" | "dispute";

export interface ConfirmState {
  step: ConfirmStep;
  error: string | null;
}

function textoMonto(booking: Booking) {
  if (booking.moneda === "BOB" || booking.moneda === "ARS") {
    return formatear({
      centavos: Math.round(booking.amount * 100),
      moneda: booking.moneda,
    });
  }
  return `${formatAmount(booking.amount)} USDC`;
}

/** Lo que el pago muestra en el ticket mientras sigue protegido. */
function PaymentStatus({ booking }: { booking: Booking }) {
  const amount = textoMonto(booking);
  const conMoneda = booking.moneda === "BOB" || booking.moneda === "ARS";
  const copy: Partial<
    Record<Booking["status"], { title: string; body: string }>
  > = conMoneda
    ? {
        created: {
          title: "Falta terminar el pago",
          body: "El horario sigue guardado. Continúa el mismo pago.",
        },
        funded: {
          title: `${amount} protegidos`,
          body: "Tu pago quedó retenido. Se libera a tu profesional cuando confirmes la sesión.",
        },
        disputed: {
          title: "Sesión en revisión",
          body: "El pago sigue protegido mientras el equipo lo revisa.",
        },
      }
    : {
        created: {
          title: "Falta completar el pago",
          body: "La reserva existe, pero todavía no recibimos tu pago.",
        },
        funded: {
          title: `${amount} retenidos en escrow`,
          body: "Tu pago está protegido. Se libera cuando tu profesional inicia la sesión y tú confirmas al terminar.",
        },
        disputed: {
          title: "Sesión en disputa",
          body: "El pago sigue protegido mientras el equipo de Full Stack Human revisa lo que pasó.",
        },
      };
  const text = copy[booking.status];
  if (!text) return null;
  return (
    <div className="fa-card fa-card--tight fa-mt-12">
      <div className="fa-row fa-top">
        <span
          className={booking.status === "disputed" ? "fa-warning" : "fa-cyan"}
        >
          <Lock size={24} aria-hidden="true" />
        </span>
        <div>
          <b>{text.title}</b>
          <p className="fa-sm fa-muted fa-mt-4">{text.body}</p>
        </div>
      </div>
      {conMoneda ? null : (
        <ExplorerLink href={`${STELLAR_EXPERT}/contract/${booking.contractId}`}>
          Ver escrow en el explorador
        </ExplorerLink>
      )}
    </div>
  );
}

export type EstadoTicket =
  | "sin_pagar"
  | "en_revision"
  | "programada"
  | "por_empezar"
  | "esperando"
  | "no_realizada"
  | "iniciada"
  | "falta_liberar"
  | "falta_reponible"
  | "perdida_por_liberar"
  | "perdida"
  | "confirmada"
  | "sin_respuesta";

/** En qué está la sesión para el builder, a esta hora. */
function estadoTicket(booking: Booking, now: Date): EstadoTicket {
  switch (booking.status) {
    case "created":
      return "sin_pagar";
    case "disputed":
      return "en_revision";
    case "released":
      if (isAbsence(booking)) return "perdida";
      return booking.autoReleasedAt ? "sin_respuesta" : "confirmada";
    case "approved":
      return "falta_liberar";
    case "funded":
      if (isAbsence(booking))
        return canMakeUp(booking, now)
          ? "falta_reponible"
          : "perdida_por_liberar";
      if (markedAt(booking)) return "iniciada";
      if (notStarted(booking, now)) return "no_realizada";
      if (sessionHasPassed(booking, now)) return "esperando";
      return meetIsOpen(booking, now) ? "por_empezar" : "programada";
  }
}

const CHIP: Record<EstadoTicket, { icon: string; text: string; tone: string }> =
  {
    sin_pagar: { icon: "○", text: "Sesión sin pagar", tone: "neutro" },
    en_revision: { icon: "!", text: "Sesión en revisión", tone: "neutro" },
    programada: { icon: "●", text: "Sesión programada", tone: "programada" },
    por_empezar: { icon: "●", text: "Sesión programada", tone: "programada" },
    esperando: {
      icon: "●",
      text: "Esperando a tu profesional",
      tone: "programada",
    },
    no_realizada: { icon: "✕", text: "Sesión no realizada", tone: "roja" },
    iniciada: { icon: "▶", text: "Sesión iniciada", tone: "iniciada" },
    falta_liberar: { icon: "▶", text: "Sesión iniciada", tone: "iniciada" },
    falta_reponible: { icon: "✕", text: "Sesión no realizada", tone: "roja" },
    perdida_por_liberar: {
      icon: "✕",
      text: "Sesión no realizada",
      tone: "roja",
    },
    perdida: { icon: "✕", text: "Sesión no realizada", tone: "roja" },
    confirmada: { icon: "✓", text: "Sesión confirmada", tone: "confirmada" },
    sin_respuesta: { icon: "✕", text: "Sin confirmar", tone: "roja" },
  };

const CARITA: Partial<Record<EstadoTicket, Emocion>> = {
  programada: "calendario",
  por_empezar: "concentrada",
  esperando: "espera",
  no_realizada: "agotada",
  iniciada: "feliz",
  falta_liberar: "sin-conexion",
  falta_reponible: "preocupada",
  perdida_por_liberar: "triste",
  perdida: "triste",
  sin_respuesta: "espera",
  sin_pagar: "cuida",
};

export function Ticket({
  booking,
  module,
  busy,
  error,
  fresh,
  onBack,
  onFund,
  onReschedule,
  onConfirm,
  onProblem,
  onNewSession,
  onModule,
  onSimulateStart,
  now = new Date(),
}: {
  booking: Booking;
  module: TrainingModule;
  busy: boolean;
  error: string | null;
  fresh: boolean;
  onBack: () => void;
  onFund: () => void;
  onReschedule: () => void;
  onConfirm: () => void;
  onProblem?: () => void;
  onNewSession?: () => void;
  onModule?: () => void;
  /** Solo en modo de prueba: marca el inicio como lo haría la profesional. */
  onSimulateStart?: () => void;
  now?: Date;
}) {
  const info = LAYERS[module.layer];
  const tz = booking.timezone;
  const start = new Date(booking.sessionAt);
  const estado = estadoTicket(booking, now);
  const chip = CHIP[estado];
  const meetUrl = module.psychologist.meetUrl;
  const open = meetIsOpen(booking, now);
  const opensAt = new Date(start.getTime() - MEET_OPENS_MINUTES * 60_000);
  const minutesLeft = Math.max(1, minutesUntil(booking, now));
  const marked = markedAt(booking);
  const autoRelease = autoReleaseAt(booking);
  const absentAt = booking.studentAbsentAt
    ? new Date(booking.studentAbsentAt)
    : null;
  const makeUpUntil = makeUpDeadline(booking);
  const carita = CARITA[estado];
  const withMeet = [
    "programada",
    "por_empezar",
    "esperando",
    "iniciada",
  ].includes(estado);
  const canSimulate =
    onSimulateStart && ["por_empezar", "esperando"].includes(estado);
  const firstSession =
    booking.sessionNumber === 1 &&
    ["programada", "por_empezar", "esperando", "iniciada"].includes(estado);

  const meet =
    withMeet &&
    (open && meetUrl ? (
      <a
        className="ui-boton ui-boton--principal"
        href={meetUrl}
        target="_blank"
        rel="noreferrer"
      >
        <Video size={20} aria-hidden="true" /> Entrar a Meet
      </a>
    ) : (
      estado === "programada" && (
        <Boton variante="secundario" disabled>
          <Video size={20} aria-hidden="true" />
          {!meetUrl
            ? "Enlace de Meet · pendiente"
            : `Entrar a Meet · se activa ${MEET_OPENS_MINUTES} min antes`}
        </Boton>
      )
    ));

  const moduleButton = onModule && (
    <Boton variante="secundario" onClick={onModule}>
      Ver mi módulo
    </Boton>
  );

  const reschedule = canReschedule(booking, now) && (
    <Boton variante="secundario" onClick={onReschedule}>
      <RefreshCw size={20} aria-hidden="true" /> Reprogramar
    </Boton>
  );

  let panel: {
    title?: string;
    body?: ReactNode;
    note?: ReactNode;
    tone?: "ok" | "atencion" | "info";
  } = {};
  let actions: ReactNode = null;
  switch (estado) {
    case "programada":
      panel = {
        body: (
          <>
            El botón para entrar se activa {MEET_OPENS_MINUTES} minutos antes, a
            las {formatTime(opensAt, tz)}, y queda abierto hasta que termina tu
            sesión.
          </>
        ),
        note: `Puedes reprogramar sin costo hasta ${RESCHEDULE_NOTICE_HOURS} h antes.`,
      };
      actions = (
        <>
          {meet}
          {reschedule}
        </>
      );
      break;
    case "por_empezar":
      panel = {
        title: `Tu sesión empieza en ${minutesLeft} ${minutesLeft === 1 ? "minuto" : "minutos"}`,
        body: (
          <>
            Ya puedes entrar. El botón queda abierto hasta las{" "}
            {formatTime(sessionEnd(booking, module), tz)} y funciona desde tu celular o
            tu computador.
          </>
        ),
      };
      actions = meet;
      break;
    case "esperando":
      panel = {
        title: "Esperando a tu profesional",
        body: (
          <>
            Tiene hasta las {formatTime(startDeadline(booking), tz)} para
            iniciarla. Si no lo hace, eliges otra fecha sin pagar de nuevo.
          </>
        ),
      };
      actions = (
        <>
          {meet}
          {onProblem && (
            <Boton variante="secundario" onClick={onProblem}>
              Mi profesional no llegó
            </Boton>
          )}
        </>
      );
      break;
    case "no_realizada":
      panel = {
        title: "Tu profesional no inició la sesión",
        body: `Pasaron más de ${START_GRACE_MINUTES} minutos desde la hora. La sesión queda como no realizada.`,
        note: "Eliges otra fecha sin pagar de nuevo. No cuenta como falta tuya.",
        tone: "ok",
      };
      actions = (
        <>
          {reschedule}
          {onProblem && (
            <Boton variante="secundario" onClick={onProblem}>
              Reportar un problema
            </Boton>
          )}
        </>
      );
      break;
    case "iniciada":
      panel = {
        title:
          now.getTime() > sessionEnd(booking, module).getTime()
            ? "Recordatorio: confirma tu sesión."
            : undefined,
        body: (
          <>
            Tu profesional inició esta sesión a las{" "}
            {marked && formatTime(marked, tz)}. ¿Ya terminó? Al confirmar, tu
            pago se libera.
          </>
        ),
        note: autoRelease && (
          <>
            Si no la confirmas ni reportas un problema antes del{" "}
            <b>{formatShort(autoRelease, tz)}</b> ({AUTO_RELEASE_HOURS} h desde
            que la inició), el pago se libera solo a tu profesional.
          </>
        ),
        tone: "info",
      };
      actions = (
        <>
          {meet}
          <Boton onClick={onConfirm}>
            <Check size={20} aria-hidden="true" /> Confirmar que recibí la
            sesión
          </Boton>
          {onProblem && (
            <Boton variante="secundario" onClick={onProblem}>
              Reportar un problema
            </Boton>
          )}
        </>
      );
      break;
    case "falta_liberar":
      panel = {
        title: "Falta un paso: liberar el pago",
        body: "Tu confirmación quedó guardada, pero el pago todavía no se liberó.",
        note: "Al reintentar solo se repite la liberación. No se te cobra nada.",
        tone: "info",
      };
      actions = <Boton onClick={onConfirm}>Reintentar</Boton>;
      break;
    case "falta_reponible":
      panel = {
        title: "Tu profesional registró que no te presentaste",
        body: (
          <>
            Lo registró el {absentAt && formatShort(absentAt, tz)}. Es tu
            primera falta: puedes reponer la sesión una vez, sin pagar de nuevo.
          </>
        ),
        note: makeUpUntil && (
          <>
            Elige otro horario antes del <b>{formatShort(makeUpUntil, tz)}</b>.
          </>
        ),
        tone: "atencion",
      };
      actions = (
        <>
          {reschedule}
          {onProblem && (
            <Boton variante="secundario" onClick={onProblem}>
              Sí asistí: pedir una revisión
            </Boton>
          )}
        </>
      );
      break;
    case "perdida_por_liberar":
    case "perdida":
      panel = {
        title: "Perdiste esta sesión",
        body:
          estado === "perdida"
            ? "Ya habías usado tu oportunidad o pasaron 48 horas sin elegir otro horario. El pago se liberó a tu profesional."
            : "Ya habías usado tu oportunidad o pasaron 48 horas sin elegir otro horario. El pago se liberará a tu profesional.",
        note: "No cuenta para tu certificado. Las sesiones que ya completaste se mantienen.",
        tone: "atencion",
      };
      actions = (
        <>
          {estado === "perdida" && onNewSession && (
            <Boton onClick={onNewSession}>Agenda una nueva sesión</Boton>
          )}
          {moduleButton}
        </>
      );
      break;
    case "confirmada":
      panel = {
        body: "Confirmaste tu sesión y el pago se liberó a tu profesional.",
        note: "Cuenta para tu certificado.",
        tone: "ok",
      };
      actions = moduleButton;
      break;
    case "sin_respuesta":
      panel = {
        title: "Pasaron 48 horas y no respondiste",
        body: (
          <>
            El pago se liberó a tu profesional el{" "}
            {booking.autoReleasedAt &&
              formatShort(new Date(booking.autoReleasedAt), tz)}
            .
          </>
        ),
        note: "Esta sesión sí cuenta para tu certificado.",
        tone: "ok",
      };
      actions = moduleButton;
      break;
    case "sin_pagar":
      panel = {
        title: "Esta sesión todavía no está pagada",
        body: "El botón para entrar y el de confirmar aparecen cuando tu pago queda protegido.",
      };
      actions = (
        <Boton ocupado={busy} onClick={onFund}>
          {!busy && <Lock size={20} aria-hidden="true" />}
          Depositar {formatAmount(booking.amount)} USDC en el escrow
        </Boton>
      );
      break;
    case "en_revision":
      break;
  }

  return (
    <main className="fa-main fa-with-tabs fa-sesion">
      <TopBar title={`Sesión ${booking.sessionNumber}`} onBack={onBack} />
      <div className="fa-page fa-pt-0">
        {fresh && booking.status === "funded" && (
          <p className="fa-row fa-gap-10 fa-mint fa-semibold">
            <CircleCheck size={24} aria-hidden="true" /> Sesión agendada y
            pagada
          </p>
        )}
        <p
          role="status"
          aria-label="Estado de la sesión"
          className={`fa-sesion-chip is-${chip.tone}`}
        >
          <span aria-hidden="true">{chip.icon}</span> <span>{chip.text}</span>
        </p>
        <article
          className="fa-ticket"
          style={{ "--c": info.color } as CSSProperties}
          aria-label="Ticket de la sesión"
        >
          <div className="fa-ticket-top">
            <Label color={info.color}>{layerLabel(module.layer)}</Label>
            <h1 className="fa-h2 fa-mt-10">{module.skill}</h1>
            <p className="fa-mono fa-sm fa-muted fa-mt-6">
              Sesión {booking.sessionNumber} de {module.sessions}
            </p>
          </div>
          <div className="fa-ticket-perf" aria-hidden="true" />
          <dl className="fa-ticket-bot">
            <Kv k="Fecha">{formatDay(start, tz)}</Kv>
            <Kv k="Hora">
              {formatTime(start, tz)} – {formatTime(sessionEnd(booking, module), tz)}{" "}
              <span className="fa-xs fa-muted">{offsetLabel(start, tz)}</span>
            </Kv>
            <Kv k="Con">
              <span className="fa-row fa-gap-8 fa-end">
                <Avatar initials={module.psychologist.initials} size={28} />
                {module.psychologist.name}
              </span>
            </Kv>
            <Kv k="Dónde">Google Meet</Kv>
          </dl>
        </article>

        {firstSession && (
          <Aviso tono="info">
            <b>En tu primera sesión respondes dos pruebas.</b> Tu profesional te
            envía el enlace durante la sesión: no tienes que preparar nada.
          </Aviso>
        )}

        {(panel.title || panel.body) && (
          <section className="fa-sesion-panel" aria-label="Qué sigue">
            {carita && <Carita emocion={carita} ancho={120} decorativa />}
            <div className="fa-sesion-panel-texto">
              {panel.title && <h2 className="fa-h3">{panel.title}</h2>}
              {panel.body && <p>{panel.body}</p>}
              {panel.note && (
                <p className={`fa-sesion-nota is-${panel.tone ?? "info"}`}>
                  {panel.note}
                </p>
              )}
            </div>
          </section>
        )}

        <PaymentStatus booking={booking} />

        {error && <Aviso tono="error">{error}</Aviso>}

        <div className="fa-sesion-acciones">
          {actions}
          {canSimulate && (
            <Boton variante="secundario" onClick={onSimulateStart}>
              Simular inicio (modo de prueba)
            </Boton>
          )}
        </div>
      </div>
    </main>
  );
}

export function Reschedule({
  booking,
  children,
}: {
  booking: Booking;
  children: (notice: ReactNode) => ReactNode;
}) {
  const now = new Date();
  const tz = booking.timezone;
  const makeUpUntil = makeUpDeadline(booking);
  const message = isAbsence(booking) ? (
    <>
      Es tu primera falta: repón la sesión sin pagar de nuevo. Elige otro
      horario antes del <b>{makeUpUntil && formatShort(makeUpUntil, tz)}</b>.
    </>
  ) : notStarted(booking, now) ? (
    <>
      Tu profesional no inició la sesión: eliges otra fecha sin pagar de nuevo y
      no cuenta como falta tuya.
    </>
  ) : (
    <>
      Puedes reprogramar sin costo hasta el{" "}
      <b>{formatShort(rescheduleDeadline(booking), tz)}</b> (
      {RESCHEDULE_NOTICE_HOURS} h antes).
    </>
  );
  const notice = (
    <div className="fa-stack fa-mb-20">
      <Aviso tono="info">{message}</Aviso>
      <div className="fa-card fa-card--tight">
        <p className="fa-xs fa-muted">Horario actual</p>
        <p className="fa-mt-4 fa-strike fa-muted">
          {formatShort(new Date(booking.sessionAt), tz)}
        </p>
      </div>
      <p className="fa-xs fa-muted">
        Tu pago sigue protegido para la nueva fecha.
      </p>
    </div>
  );
  return <>{children(notice)}</>;
}

export function ConfirmSession({
  booking,
  module,
  state,
  onClose,
  onConfirm,
  onDispute,
}: {
  booking: Booking;
  module: TrainingModule;
  state: ConfirmState;
  onClose: () => void;
  onConfirm: () => void;
  onDispute: () => void;
}) {
  const [disputeOpen, setDisputeOpen] = useState(false);
  const last = booking.sessionNumber >= module.sessions;
  const busy = state.step !== "idle";
  const psychologist = module.psychologist;
  const tz = booking.timezone;
  const marked = markedAt(booking);
  const autoRelease = autoReleaseAt(booking);
  // Con un reporte abierto el botón explica que no se puede confirmar.
  const confirmable =
    canConfirm(booking) || (booking.status === "disputed" && marked !== null);
  const stepLabel =
    state.step === "approve"
      ? "Registrando tu confirmación…"
      : state.step === "release"
        ? "Liberando el pago…"
        : state.step === "dispute"
          ? "Abriendo la disputa…"
          : null;

  return (
    <main className="fa-main fa-sesion">
      <TopBar close onBack={busy ? undefined : onClose} />
      <div className="fa-flow">
        <div className="fa-flow-body">
          <Label>
            {last
              ? `Sesión ${booking.sessionNumber} de ${module.sessions} · la última`
              : `Sesión ${booking.sessionNumber} · ${module.skill}`}
          </Label>
          <h1 className="fa-h1 fa-mt-12">
            {booking.status === "approved"
              ? "Falta un paso: liberar el pago"
              : !marked
                ? "Tu profesional todavía no inicia la sesión"
                : last
                  ? "¿Recibiste tu última sesión?"
                  : "¿Recibiste tu sesión?"}
          </h1>
          <p className="fa-muted fa-mt-12">
            {booking.status === "approved"
              ? "Tu confirmación quedó guardada. Al reintentar solo se repite la liberación."
              : !marked
                ? "Podrás confirmar cuando tu profesional la inicie. Si tuviste un problema, puedes reportarlo."
                : last
                  ? "Al confirmar se libera el último pago y completas el módulo."
                  : "Al confirmar, tu pago se libera a tu profesional."}
          </p>
          {last && (
            <div className="fa-mt-20">
              <Segments
                total={module.sessions}
                done={module.sessions - 1}
                current
              />
            </div>
          )}

          <ul
            className="fa-card fa-card--list fa-mt-24"
            aria-label="Confirmaciones"
          >
            <li className="fa-confirm-row">
              <span
                className={`fa-check-dot ${marked ? "is-done" : "is-pending"}`}
              >
                {marked ? (
                  <Check size={18} aria-hidden="true" />
                ) : (
                  <Clock size={16} aria-hidden="true" />
                )}
              </span>
              <div>
                <b>
                  {marked
                    ? `${psychologist.name} inició la sesión`
                    : `${psychologist.name} todavía no la inicia`}
                </b>
                <p className="fa-xs fa-muted">
                  {marked ? `A las ${formatTime(marked, tz)}` : "Pendiente"}
                </p>
              </div>
            </li>
            <li className="fa-confirm-row">
              <span
                className={`fa-check-dot ${booking.status === "approved" ? "is-done" : "is-pending"}`}
              >
                {booking.status === "approved" ? (
                  <Check size={18} aria-hidden="true" />
                ) : (
                  <User size={16} aria-hidden="true" />
                )}
              </span>
              <div>
                <b>Tu confirmación</b>
                <p
                  className={`fa-xs ${booking.status === "approved" ? "fa-muted" : "fa-cyan"}`}
                >
                  {booking.status === "approved"
                    ? "Registrada · falta liberar el pago"
                    : "Pendiente"}
                </p>
              </div>
            </li>
          </ul>

          {last && marked && (
            <div className="fa-card fa-card--tight fa-row fa-mt-16">
              <span className="fa-warning">
                <IconCredencial />
              </span>
              <p className="fa-sm">
                Después podrás crear tu <b>certificado verificable</b>.
              </p>
            </div>
          )}

          {autoRelease && booking.status === "funded" && (
            <p className="fa-xs fa-muted fa-mt-16">
              Si no confirmas ni reportas un problema antes del{" "}
              <b>{formatShort(autoRelease, tz)}</b> ({AUTO_RELEASE_HOURS} h
              desde que la inició), el pago se libera solo a tu profesional.
            </p>
          )}

          <div className="fa-stack fa-mt-12">
            {stepLabel && <Aviso tono="info">{stepLabel}</Aviso>}
            {state.error && <Aviso tono="error">{state.error}</Aviso>}
            {disputeOpen && !busy && (
              <div className="fa-card fa-card--tight">
                <b>¿Abrir una disputa?</b>
                <p className="fa-sm fa-muted fa-mt-4">
                  El pago queda protegido y el equipo de Full Stack Human
                  revisará qué pasó con tu sesión antes de liberarlo o
                  devolverlo.
                </p>
                <div className="fa-stack fa-mt-12">
                  <button
                    type="button"
                    className="fa-btn fa-btn--secondary"
                    onClick={onDispute}
                  >
                    Sí, abrir disputa
                  </button>
                  <button
                    type="button"
                    className="fa-link fa-center-self"
                    onClick={() => setDisputeOpen(false)}
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
        <div className="fa-cta">
          {confirmable && (
            <button
              type="button"
              className="fa-btn fa-btn--primary"
              disabled={busy}
              onClick={onConfirm}
            >
              {busy && state.step !== "dispute" ? (
                <Spinner />
              ) : (
                <Fingerprint size={20} aria-hidden="true" />
              )}
              {booking.status === "approved"
                ? "Liberar el pago"
                : last
                  ? "Confirmar y completar el módulo"
                  : "Confirmar que recibí la sesión"}
            </button>
          )}
          {!disputeOpen && (
            <button
              type="button"
              className="fa-link fa-center-self"
              disabled={busy}
              onClick={() => setDisputeOpen(true)}
            >
              Tuve un problema con la sesión
            </button>
          )}
        </div>
      </div>
    </main>
  );
}

export function Released({
  booking,
  progress,
  onNext,
  onHome,
  onClaim,
}: {
  booking: Booking;
  progress: ModuleProgress;
  onNext: () => void;
  onHome: () => void;
  onClaim: () => void;
}) {
  const hash = booking.txHashes.release;
  return (
    <main className="fa-main fa-glow-mint">
      <div className="fa-flow">
        <div className="fa-flow-body fa-pt-48">
          <span className="fa-success-dot" aria-hidden="true">
            <Check size={36} />
          </span>
          <h1 className="fa-h1 fa-mt-24">
            Sesión {booking.sessionNumber} confirmada.
          </h1>
          <p className="fa-muted fa-mt-10">
            Tu pago se liberó a tu profesional.{" "}
            {booking.sessionNumber === 1
              ? "Ya diste tu primer commit."
              : "Un commit más en tu stack."}
          </p>
          <dl className="fa-card fa-card--list fa-mt-24">
            <Kv k="Estado">
              <span className="fa-mint">Liberado</span>
            </Kv>
            <Kv k="Monto">{textoMonto(booking)}</Kv>
            {hash && (
              <Kv k="Transacción">
                <Hash value={hash} />
              </Kv>
            )}
          </dl>
          {hash && <TxLink hash={hash} />}
          <div className="fa-row fa-between fa-mt-24">
            <Label>Tu módulo</Label>
            <span className="fa-mono fa-xs fa-muted">
              {progress.released} / {progress.total}
            </span>
          </div>
          <div className="fa-mt-10">
            <Segments total={progress.total} done={progress.released} />
          </div>
        </div>
        <div className="fa-cta">
          {progress.completed ? (
            <button
              type="button"
              className="fa-btn fa-btn--primary"
              onClick={onClaim}
            >
              Continuar
            </button>
          ) : (
            <>
              <button
                type="button"
                className="fa-btn fa-btn--human"
                onClick={onNext}
              >
                Agenda tu siguiente sesión
              </button>
              <button
                type="button"
                className="fa-btn fa-btn--secondary"
                onClick={onHome}
              >
                Ir al inicio
              </button>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
