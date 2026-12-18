import { useState } from "react";
import {
  Boton,
  EstadoSesion,
  Filtros,
  Tarjeta,
  Vacio,
  type EstadoDeSesion,
} from "../../ui";
import { type Booking, moduleProgress } from "../bookings";
import { catalog, type TrainingModule } from "../catalog";
import { formatShort } from "../scheduling";
import { LayerTag, TopBar } from "../ui";
import "../estilos/perfil.css";

/** Estado que ve el builder. La marca de inicio de la profesional aún no llega aquí. */
type State = "programada" | "confirmada" | "pago-pendiente" | "en-revision";
type Filter = "todas" | State;

function stateOf(booking: Booking): State {
  switch (booking.status) {
    case "created":
      return "pago-pendiente";
    case "funded":
      return "programada";
    case "approved":
    case "released":
      return "confirmada";
    case "disputed":
      return "en-revision";
  }
}

const NAMES: Record<State, { one: string; many: string }> = {
  programada: { one: "Programada", many: "Programadas" },
  confirmada: { one: "Confirmada", many: "Confirmadas" },
  "pago-pendiente": { one: "Pago pendiente", many: "Pago pendiente" },
  "en-revision": { one: "En revisión", many: "En revisión" },
};

const ORDER: State[] = [
  "programada",
  "confirmada",
  "pago-pendiente",
  "en-revision",
];

const CHIP: Partial<Record<State, EstadoDeSesion>> = {
  programada: "programada",
  confirmada: "confirmada",
};

function StateChip({ state }: { state: State }) {
  const chip = CHIP[state];
  if (chip) return <EstadoSesion estado={chip} />;
  return (
    <span className="fa-perfil-chip">
      <span aria-hidden="true">{state === "en-revision" ? "!" : "○"}</span>{" "}
      {NAMES[state].one}
    </span>
  );
}

/** La reserva vigente de cada número de sesión: la última guardada. */
function latestBySession(bookings: Booking[]) {
  const latest = new Map<number, Booking>();
  for (const booking of bookings) latest.set(booking.sessionNumber, booking);
  return [...latest.values()].sort((a, b) => a.sessionNumber - b.sessionNumber);
}

function ModuleSessions({
  module,
  bookings,
  filter,
  timeZone,
  onOpenBooking,
  onSchedule,
}: {
  module: TrainingModule;
  bookings: Booking[];
  filter: Filter;
  timeZone?: string;
  onOpenBooking: (booking: Booking) => void;
  onSchedule: (module: TrainingModule) => void;
}) {
  const progress = moduleProgress(bookings, module.id, module);
  const current = latestBySession(progress.sessions);
  const rows = current.filter(
    (booking) => filter === "todas" || stateOf(booking) === filter,
  );
  if (rows.length === 0) return null;
  const canBook = !progress.completed && !progress.active && !progress.disputed;
  const missing = progress.total - current.length;

  return (
    <Tarjeta className="fa-perfil-modulo" aria-label={module.skill}>
      <div className="fa-perfil-modulo-cabecera">
        <h2 className="fa-perfil-valor">
          {module.skill} <LayerTag layer={module.layer} />
        </h2>
        <p className="fa-perfil-detalle">
          {progress.released} de {progress.total} confirmadas
        </p>
      </div>
      <ul className="fa-perfil-filas">
        {rows.map((booking) => (
          <li key={booking.id} className="fa-perfil-fila">
            <div>
              <p>
                <b>Sesión {booking.sessionNumber}</b>
              </p>
              <p className="fa-perfil-detalle">
                {formatShort(new Date(booking.sessionAt), timeZone)} ·{" "}
                {module.psychologist.name}
              </p>
            </div>
            <StateChip state={stateOf(booking)} />
            <Boton
              variante="secundario"
              compacto
              onClick={() => onOpenBooking(booking)}
            >
              Ver mi sesión
            </Boton>
          </li>
        ))}
      </ul>
      {(missing > 0 || canBook) && (
        <div className="fa-perfil-modulo-pie">
          {missing > 0 && (
            <p className="fa-perfil-detalle">
              {missing === 1
                ? "Falta agendar 1 sesión."
                : `Faltan agendar ${missing} sesiones.`}
            </p>
          )}
          {canBook && (
            <Boton compacto onClick={() => onSchedule(module)}>
              Agendar la sesión {progress.nextSessionNumber}
            </Boton>
          )}
        </div>
      )}
    </Tarjeta>
  );
}

/** Mis sesiones, por módulo y con filtros por estado (tablero K). */
export default function Sessions({
  modules: available = catalog,
  bookings,
  timeZone,
  onBack,
  onOpenBooking,
  onSchedule,
  onCatalog,
  onCalendar,
}: {
  modules?: TrainingModule[];
  bookings: Booking[];
  timeZone?: string;
  onBack: () => void;
  onOpenBooking: (booking: Booking) => void;
  onSchedule: (module: TrainingModule) => void;
  onCatalog: () => void;
  onCalendar: () => void;
}) {
  const [filter, setFilter] = useState<Filter>("todas");
  const modules = available.filter(
    (module) => moduleProgress(bookings, module.id, module).sessions.length > 0,
  );
  const current = modules.flatMap((module) =>
    latestBySession(moduleProgress(bookings, module.id, module).sessions),
  );
  const count = (state: State) =>
    current.filter((booking) => stateOf(booking) === state).length;
  const options = [
    { valor: "todas" as Filter, texto: `Todas (${current.length})` },
    ...ORDER.filter(
      (state) =>
        count(state) > 0 || state === "programada" || state === "confirmada",
    ).map((state) => ({
      valor: state as Filter,
      texto: `${NAMES[state].many} (${count(state)})`,
    })),
  ];

  return (
    <main className="fa-main fa-with-tabs fa-perfil">
      <TopBar title="Mi perfil" onBack={onBack} />
      <div className="fa-page fa-pt-0">
        <div className="fa-perfil-cabecera">
          <h1 className="fa-h1">Mis sesiones</h1>
          {modules.length > 0 && (
            <Boton variante="secundario" compacto onClick={onCalendar}>
              Ver en mi calendario
            </Boton>
          )}
        </div>
        {modules.length === 0 ? (
          <Vacio
            titulo="Todavía no tienes sesiones"
            accion={
              <Boton compacto onClick={onCatalog}>
                Ver módulos
              </Boton>
            }
          >
            Elige un módulo y agenda la primera.
          </Vacio>
        ) : (
          <>
            <Filtros
              etiqueta="Filtrar por estado"
              opciones={options}
              valor={filter}
              onCambiar={setFilter}
            />
            {modules.map((module) => (
              <ModuleSessions
                key={module.id}
                module={module}
                bookings={bookings}
                filter={filter}
                timeZone={timeZone}
                onOpenBooking={onOpenBooking}
                onSchedule={onSchedule}
              />
            ))}
            <p className="fa-perfil-detalle">
              <b>Qué significa cada estado.</b> Programada: tiene fecha.
              Confirmada: la confirmaste tú. En revisión: reportaste un problema
              y lo estamos revisando.
            </p>
          </>
        )}
      </div>
    </main>
  );
}
