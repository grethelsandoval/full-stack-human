import { type FormEvent, useState } from "react";
import { LogOut } from "lucide-react";
import { formatear, type Monto } from "../../dominio/pagos";
import { Aviso, Boton, Campo, Dialogo, Tarjeta, Vacio } from "../../ui";
import { type Booking, sessionEnd } from "../bookings";
import { findModule, layerLabel } from "../catalog";
import type { CopiaDeDatos } from "../datos/perfil";
import { type CheckResult, lowestLayers } from "../humanStackCheck";
import {
  type About,
  parseAge,
  pendingPaidSessions,
  type TestStatus,
  type TestsStatus,
} from "../profile";
import { formatShort, formatTime } from "../scheduling";
import { TopBar } from "../ui";
import "../estilos/perfil.css";

/** «6 de octubre de 2026», en la zona de quien mira. */
function formatLongDate(iso: string, timeZone?: string) {
  return new Intl.DateTimeFormat("es-ES", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone,
  }).format(new Date(iso));
}

/** «Martes 6 de octubre, 19:00». */
function formatWhen(iso: string, timeZone?: string) {
  const day = new Intl.DateTimeFormat("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone,
  }).format(new Date(iso));
  const text = `${day}, ${formatTime(new Date(iso), timeZone)}`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

function SectionCard({
  title,
  value,
  detail,
  action,
  onOpen,
}: {
  title: string;
  value: string;
  detail: string;
  action: string;
  onOpen: () => void;
}) {
  return (
    <Tarjeta className="fa-perfil-acceso" aria-label={title}>
      <h2 className="fa-perfil-etiqueta">{title}</h2>
      <p className="fa-perfil-valor">{value}</p>
      <p className="fa-perfil-detalle">{detail}</p>
      <Boton variante="secundario" compacto onClick={onOpen}>
        {action}
      </Boton>
    </Tarjeta>
  );
}

/** Inicio del perfil: próxima sesión y accesos a cada sección (tablero K). */
export default function Profile({
  name,
  email,
  bookings,
  certificates,
  tests,
  hasBalance,
  now,
  timeZone,
  onOpenBooking,
  onCalendar,
  onCatalog,
  onSessions,
  onCertificates,
  onTests,
  onData,
  onPayments,
  onLogout,
}: {
  name: string;
  email: string;
  bookings: Booking[];
  certificates: number;
  tests: TestsStatus;
  hasBalance: boolean;
  now: Date;
  timeZone?: string;
  onOpenBooking: (booking: Booking) => void;
  onCalendar: () => void;
  onCatalog: () => void;
  onSessions: () => void;
  onCertificates: () => void;
  onTests: () => void;
  onData: () => void;
  onPayments: () => void;
  onLogout: () => void;
}) {
  const next = bookings
    .filter(
      (booking) =>
        booking.status === "funded" &&
        sessionEnd(booking, findModule(booking.moduleId)).getTime() > now.getTime(),
    )
    .sort((a, b) => a.sessionAt.localeCompare(b.sessionAt))[0];
  const nextModule = next ? findModule(next.moduleId) : undefined;
  const scheduled = bookings.filter((b) => b.status === "funded").length;
  const confirmed = bookings.filter((b) =>
    ["approved", "released"].includes(b.status),
  ).length;
  const testsDone =
    tests.bessi.estado === "completado" &&
    tests.bigFive.estado === "completado";
  const firstName = name.trim().split(/\s+/)[0];

  return (
    <main className="fa-main fa-with-tabs fa-perfil">
      <div className="fa-page">
        <header className="fa-perfil-cabecera">
          <div>
            <h1 className="fa-h1">
              {firstName ? `Hola, ${firstName}` : "Tu perfil"}
            </h1>
            {email && <p className="fa-muted">{email}</p>}
          </div>
          <Boton variante="secundario" compacto onClick={onLogout}>
            <LogOut size={18} aria-hidden="true" /> Cerrar sesión
          </Boton>
        </header>

        {next ? (
          <Tarjeta destacada aria-label="Tu próxima sesión">
            <h2 className="fa-perfil-etiqueta">Tu próxima sesión</h2>
            <p className="fa-perfil-valor">
              {formatWhen(next.sessionAt, timeZone)}
            </p>
            <p className="fa-perfil-detalle">
              Sesión {next.sessionNumber} de{" "}
              {nextModule?.sessions ?? next.sessionNumber}
              {nextModule &&
                ` · ${nextModule.sessionMinutes} minutos · con ${nextModule.psychologist.name}`}
              {nextModule && (
                <>
                  <br />
                  {nextModule.skill}
                </>
              )}
            </p>
            <div className="fa-perfil-acciones">
              <Boton compacto onClick={() => onOpenBooking(next)}>
                Ver mi sesión
              </Boton>
              <Boton variante="secundario" compacto onClick={onCalendar}>
                Ver en mi calendario
              </Boton>
            </div>
          </Tarjeta>
        ) : (
          <Vacio
            titulo="Aún no tienes sesiones"
            emocion="calma"
            accion={
              <Boton compacto onClick={onCatalog}>
                Ver módulos
              </Boton>
            }
          >
            Elige un módulo y agenda tu primera sesión individual.
          </Vacio>
        )}

        <div className="fa-perfil-accesos">
          <SectionCard
            title="Mis sesiones"
            value={
              bookings.length
                ? plural(bookings.length, "sesión", "sesiones")
                : "Sin sesiones"
            }
            detail={
              bookings.length
                ? `${plural(scheduled, "programada", "programadas")}, ${plural(confirmed, "confirmada", "confirmadas")}.`
                : "Cuando agendes, aquí verás el estado de cada una."
            }
            action="Ver sesiones"
            onOpen={onSessions}
          />
          <SectionCard
            title="Mis certificados"
            value={
              certificates
                ? plural(certificates, "certificado", "certificados")
                : "Sin certificados"
            }
            detail="Ganas uno por cada módulo que completes."
            action="Ver certificados"
            onOpen={onCertificates}
          />
          <SectionCard
            title="Mis pruebas"
            value={testsDone ? "Completadas" : "Pendientes"}
            detail={
              testsDone
                ? "BESSI y Big Five."
                : "Las respondes en tu primera sesión."
            }
            action="Ver mis pruebas"
            onOpen={onTests}
          />
          <SectionCard
            title="Mis datos"
            value="Nombre y correo"
            detail={
              hasBalance
                ? "Tu saldo, tu Human Stack Check y tu privacidad."
                : "Tu Human Stack Check y tu privacidad."
            }
            action="Ver mis datos"
            onOpen={onData}
          />
        </div>

        <Tarjeta suave className="fa-perfil-pagos" aria-label="Mis pagos">
          <div>
            <h2 className="fa-perfil-etiqueta">Mis pagos</h2>
            <p className="fa-perfil-detalle">
              Un pago se libera cuando confirmas la sesión.
            </p>
          </div>
          <Boton variante="secundario" compacto onClick={onPayments}>
            Ver mis pagos
          </Boton>
        </Tarjeta>
      </div>
    </main>
  );
}

// ---------- Mis pruebas ----------

const TESTS: { key: keyof TestsStatus; name: string; description: string }[] = [
  {
    key: "bessi",
    name: "BESSI",
    description: "Mide habilidades sociales, emocionales y conductuales.",
  },
  {
    key: "bigFive",
    name: "Prueba de personalidad (Big Five)",
    description:
      "Basada en el modelo de los Cinco Grandes. Ayuda a personalizar tu entrenamiento.",
  },
];

function TestState({
  status,
  timeZone,
}: {
  status: TestStatus;
  timeZone?: string;
}) {
  return status.estado === "completado" ? (
    <div className="fa-perfil-prueba-estado">
      <span className="fa-perfil-chip fa-perfil-chip--ok">
        <span aria-hidden="true">✓</span> Completado
      </span>
      <p>{formatLongDate(status.fecha, timeZone)}</p>
    </div>
  ) : (
    <div className="fa-perfil-prueba-estado">
      <span className="fa-perfil-chip">
        <span aria-hidden="true">○</span> Pendiente
      </span>
      <p>En tu primera sesión</p>
    </div>
  );
}

/** Mis pruebas: solo si están completas y cuándo, nunca resultados. */
export function MyTests({
  tests,
  timeZone,
  onBack,
}: {
  tests: TestsStatus;
  timeZone?: string;
  onBack: () => void;
}) {
  return (
    <main className="fa-main fa-with-tabs fa-perfil">
      <TopBar title="Mi perfil" onBack={onBack} />
      <div className="fa-page fa-pt-0">
        <h1 className="fa-h1">Mis pruebas</h1>
        <p className="fa-muted">
          Son dos y se responden <b>durante tu primera sesión</b>. Tu
          profesional te envía el enlace en ese momento y te da la devolución en
          tus sesiones.
        </p>
        {TESTS.map((test) => (
          <Tarjeta
            key={test.key}
            className="fa-perfil-prueba"
            aria-label={test.name}
          >
            <div>
              <h2 className="fa-perfil-valor">{test.name}</h2>
              <p className="fa-perfil-detalle">{test.description}</p>
            </div>
            <TestState status={tests[test.key]} timeZone={timeZone} />
          </Tarjeta>
        ))}
        <Aviso tono="info">
          <p>
            <b>Tus respuestas y resultados no se guardan en esta app.</b>
          </p>
          <p>Aquí solo ves si ya las completaste y cuándo.</p>
        </Aviso>
      </div>
    </main>
  );
}

// ---------- Mis datos ----------

const CONFIRM_WORD = "BORRAR";

function NameForm({
  name,
  onRename,
}: {
  name: string;
  onRename: (name: string) => Promise<void>;
}) {
  const [draft, setDraft] = useState(name);
  const [saved, setSaved] = useState(false);
  const changed = draft.trim().length >= 2 && draft.trim() !== name;

  return (
    <form
      className="fa-perfil-form"
      onSubmit={async (event) => {
        event.preventDefault();
        if (!changed) return;
        await onRename(draft.trim());
        setSaved(true);
      }}
    >
      <Campo
        etiqueta="Nombre en tu credencial"
        ayuda={
          draft.trim().length < 2 ? "Escribe al menos 2 letras." : undefined
        }
      >
        {(control) => (
          <input
            {...control}
            value={draft}
            autoComplete="name"
            onChange={(event) => {
              setDraft(event.target.value);
              setSaved(false);
            }}
          />
        )}
      </Campo>
      {changed && (
        <Boton type="submit" variante="secundario" compacto>
          Guardar nombre
        </Boton>
      )}
      {saved && (
        <Aviso tono="ok">
          Guardado. Tus próximos certificados usarán este nombre. Los que ya
          tienes no cambian.
        </Aviso>
      )}
    </form>
  );
}

function AboutForm({
  about,
  onSave,
}: {
  about: About;
  onSave: (about: About) => Promise<void>;
}) {
  const [profession, setProfession] = useState(about.profesion);
  const [age, setAge] = useState(about.edad === null ? "" : String(about.edad));
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const edad = parseAge(age);
    if (Number.isNaN(edad)) {
      setError("Escribe tu edad en años, solo con números.");
      return;
    }
    setError("");
    await onSave({ profesion: profession.trim(), edad });
    setSaved(true);
  }

  return (
    <form className="fa-perfil-form" onSubmit={submit}>
      <h2 className="fa-perfil-etiqueta">Sobre ti · opcional</h2>
      <p className="fa-perfil-detalle">
        Solo lo ve quien te acompaña en un módulo.
      </p>
      <div className="fa-perfil-dos">
        <Campo etiqueta="Profesión">
          {(control) => (
            <input
              {...control}
              value={profession}
              placeholder="Por ejemplo, diseño"
              maxLength={80}
              onChange={(event) => {
                setProfession(event.target.value);
                setSaved(false);
              }}
            />
          )}
        </Campo>
        <Campo etiqueta="Edad" error={error || undefined}>
          {(control) => (
            <input
              {...control}
              value={age}
              inputMode="numeric"
              maxLength={3}
              placeholder="Años"
              onChange={(event) => {
                setAge(event.target.value);
                setSaved(false);
              }}
            />
          )}
        </Campo>
      </div>
      <Boton type="submit" variante="secundario" compacto>
        Guardar profesión y edad
      </Boton>
      {saved && <Aviso tono="ok">Guardado.</Aviso>}
    </form>
  );
}

function DeleteDialog({
  bookings,
  timeZone,
  onDelete,
  onClose,
}: {
  bookings: Booking[];
  timeZone?: string;
  onDelete: () => Promise<void>;
  onClose: () => void;
}) {
  const [word, setWord] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = pendingPaidSessions(bookings);

  if (pending.length > 0) {
    return (
      <Dialogo titulo="Todavía no puedes borrar tu cuenta" onCerrar={onClose}>
        <p>
          Tienes sesiones pagadas pendientes. Cuando se realicen y se libere su
          pago, podrás borrar tu cuenta.
        </p>
        <ul className="fa-perfil-pendientes">
          {pending.map((booking) => (
            <li key={booking.id}>
              {findModule(booking.moduleId)?.skill ?? "Módulo"} · Sesión{" "}
              {booking.sessionNumber} ·{" "}
              {formatShort(new Date(booking.sessionAt), timeZone)}
            </li>
          ))}
        </ul>
        <div className="fa-perfil-acciones">
          <Boton onClick={onClose}>Entendido</Boton>
        </div>
      </Dialogo>
    );
  }

  return (
    <Dialogo titulo="¿Borrar tu cuenta y tus datos?" onCerrar={onClose}>
      <p>
        Se borran tus datos personales: nombre, correo, profesión, edad y tu
        Human Stack Check. También pedimos que se borren tus pruebas del sitio
        privado donde se guardan.
      </p>
      <p>
        Tus pagos quedan registrados, sin tu nombre. Tus certificados dejan de
        ser válidos. <b>No se puede deshacer.</b>
      </p>
      <Campo etiqueta={`Escribe ${CONFIRM_WORD} para confirmar`}>
        {(control) => (
          <input
            {...control}
            value={word}
            autoComplete="off"
            onChange={(event) => setWord(event.target.value)}
          />
        )}
      </Campo>
      {error && <Aviso tono="error">{error}</Aviso>}
      <div className="fa-perfil-acciones">
        <Boton variante="secundario" onClick={onClose}>
          Cancelar
        </Boton>
        <Boton
          variante="peligro"
          ocupado={busy}
          disabled={word.trim().toUpperCase() !== CONFIRM_WORD}
          onClick={async () => {
            setBusy(true);
            setError("");
            try {
              await onDelete();
            } catch (cause) {
              setError(
                cause instanceof Error
                  ? cause.message
                  : "No pudimos borrar tu cuenta. Inténtalo de nuevo.",
              );
              setBusy(false);
            }
          }}
        >
          Sí, borrar
        </Boton>
      </div>
    </Dialogo>
  );
}

/** Mis datos: nombre, sobre ti, correo, saldo, check y privacidad. */
export function MyData({
  name,
  email,
  balance,
  about,
  check,
  bookings,
  timeZone,
  onBack,
  onRename,
  onSaveAbout,
  onCheck,
  onDownload,
  onDelete,
  onPrivacy,
  onTerms,
}: {
  name: string;
  email: string;
  balance: Monto | null;
  about: About;
  check: CheckResult | null;
  bookings: Booking[];
  timeZone?: string;
  onBack: () => void;
  onRename: (name: string) => Promise<void>;
  onSaveAbout: (about: About) => Promise<void>;
  onCheck: () => void;
  onDownload: () => Promise<CopiaDeDatos>;
  onDelete: () => Promise<void>;
  onPrivacy: () => void;
  onTerms: () => void;
}) {
  const [deleting, setDeleting] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const [downloadError, setDownloadError] = useState("");

  async function download() {
    setDownloadError("");
    try {
      const copy = await onDownload();
      const file = new Blob([JSON.stringify(copy, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = "mis-datos-fsh.json";
      link.hidden = true;
      document.body.append(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setDownloaded(true);
    } catch {
      setDownloadError("No pudimos preparar tus datos. Inténtalo de nuevo.");
    }
  }

  return (
    <main className="fa-main fa-with-tabs fa-perfil">
      <TopBar title="Mi perfil" onBack={onBack} />
      <div className="fa-page fa-pt-0">
        <h1 className="fa-h1">Mis datos</h1>

        <Tarjeta aria-label="Nombre">
          <NameForm name={name} onRename={onRename} />
        </Tarjeta>

        <Tarjeta aria-label="Sobre ti">
          <AboutForm about={about} onSave={onSaveAbout} />
        </Tarjeta>

        <Tarjeta className="fa-perfil-cuenta" aria-label="Cuenta">
          <dl>
            {email && (
              <div>
                <dt>Correo</dt>
                <dd>{email}</dd>
              </div>
            )}
            {balance && (
              <div>
                <dt>Tu saldo</dt>
                <dd>{formatear(balance)}</dd>
              </div>
            )}
          </dl>
        </Tarjeta>

        <Tarjeta className="fa-perfil-check" aria-label="Human Stack Check">
          <div>
            <h2 className="fa-perfil-etiqueta">
              {check
                ? "Human Stack Check · ya lo hiciste"
                : "Human Stack Check · pendiente"}
            </h2>
            {check && (
              <p className="fa-perfil-detalle">
                Capa sugerida:{" "}
                <b>
                  {lowestLayers(check.scores)
                    .map((layer) => layerLabel(layer))
                    .join(", ")}
                </b>{" "}
                · {formatLongDate(check.completedAt, timeZone)}
              </p>
            )}
          </div>
          <Boton variante="secundario" compacto onClick={onCheck}>
            {check
              ? "Repetir el Human Stack Check"
              : "Hacer el Human Stack Check"}
          </Boton>
        </Tarjeta>

        <Tarjeta aria-label="Privacidad">
          <h2 className="fa-perfil-etiqueta">Privacidad</h2>
          <p className="fa-perfil-detalle">
            Guardamos tu nombre, correo, profesión y edad si las compartes,
            reservas, pagos y certificados. Tu check y tus pruebas se guardan
            aparte, en un sitio privado. Ninguna nota de tu profesional está en
            la app.
          </p>
          <div className="fa-perfil-acciones">
            <Boton variante="secundario" compacto onClick={download}>
              Descargar mis datos
            </Boton>
            <Boton
              variante="peligro"
              compacto
              onClick={() => setDeleting(true)}
            >
              Borrar mis datos
            </Boton>
          </div>
          {downloaded && (
            <Aviso tono="ok">
              Listo. Descargaste tus datos en «mis-datos-fsh.json».
            </Aviso>
          )}
          {downloadError && <Aviso tono="error">{downloadError}</Aviso>}
          <div className="fa-perfil-acciones">
            <button type="button" className="fa-link" onClick={onPrivacy}>
              Política de privacidad
            </button>
            <button type="button" className="fa-link" onClick={onTerms}>
              Términos
            </button>
          </div>
        </Tarjeta>
      </div>
      {deleting && (
        <DeleteDialog
          bookings={bookings}
          timeZone={timeZone}
          onDelete={onDelete}
          onClose={() => setDeleting(false)}
        />
      )}
    </main>
  );
}
