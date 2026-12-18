import { useState } from "react";
import { Bell, Check } from "lucide-react";
import {
  catalog,
  type Layer,
  LAYER_ORDER,
  LAYERS,
  layerLabel,
  type TrainingModule,
} from "../catalog";
import { type Booking, moduleProgress } from "../bookings";
import { Label, ModuleGlyph } from "../ui";
import "../estilos/catalogo.css";

export function ModuleCard({
  module,
  recommended,
  bookings,
  onSelect,
}: {
  module: TrainingModule;
  recommended: boolean;
  bookings: Booking[];
  onSelect: (module: TrainingModule) => void;
}) {
  const info = LAYERS[module.layer];
  const progress = moduleProgress(bookings, module.id, module);
  const status = progress.completed
    ? "Completado"
    : progress.sessions.length > 0
      ? `En curso · ${progress.released} de ${progress.total}`
      : null;
  return (
    <button
      type="button"
      className={`fa-mod cat-mod cat-capa-${module.layer} ${
        recommended && !status ? "is-sugerido" : ""
      }`}
      onClick={() => onSelect(module)}
    >
      <span className="fa-mod-stripe cat-banda" />
      <span className="fa-mod-body">
        <Label as="span" color={info.color}>
          {layerLabel(module.layer)}
        </Label>
        <span className="fa-row fa-top fa-mt-12">
          <span
            className="fa-mod-icon"
            style={{ color: `var(--ui-capa-${info.id}-tinta)` }}
          >
            <ModuleGlyph icon={module.icon} />
          </span>
          <span>
            <span className="fa-h3 fa-block">{module.skill}</span>
            <span className="fa-sm fa-muted fa-block fa-mt-4">
              {module.summary}
            </span>
          </span>
        </span>
        <span className="fa-row fa-between fa-mt-14 cat-pie">
          <span className="fa-xs fa-muted fa-mono">
            {status ??
              `${module.sessions} sesiones · ${module.sessionMinutes} min`}
          </span>
          {recommended && !status && (
            <span className="fa-tag cat-sugerido">Según tu check</span>
          )}
        </span>
        <span className="cat-accion">
          {status && !progress.completed
            ? "Seguir con mi módulo →"
            : "Ver módulo →"}
        </span>
      </span>
    </button>
  );
}

/** Un módulo que aún no abre: no se agenda, solo se pide aviso. */
function ModuloProximo({
  module,
  requested,
  onNotify,
}: {
  module: TrainingModule;
  requested: boolean;
  onNotify: (module: TrainingModule) => void;
}) {
  return (
    <li className={`cat-proximo cat-capa-${module.layer}`}>
      <span className="cat-etiqueta">Próximamente</span>
      <span className="fa-xs fa-muted fa-block fa-mt-8">
        {layerLabel(module.layer)}
      </span>
      <b className="fa-block fa-mt-4">{module.skill}</b>
      <span className="fa-sm fa-muted fa-block fa-mt-4">{module.summary}</span>
      {requested ? (
        <p className="fa-sm cat-listo fa-mt-10" role="status">
          <Check size={16} aria-hidden="true" /> Listo. Te avisaremos cuando
          abra.
        </p>
      ) : (
        <button
          type="button"
          className="fa-btn fa-btn--secondary cat-avisame fa-mt-10"
          onClick={() => onNotify(module)}
        >
          <Bell size={18} aria-hidden="true" /> Avísame cuando abra
        </button>
      )}
    </li>
  );
}

export default function Catalog({
  modules = catalog.filter((module) => !module.upcoming),
  upcoming = [],
  requested = [],
  recommendedLayers,
  bookings,
  onSelect,
  onNotify = () => {},
}: {
  modules?: TrainingModule[];
  upcoming?: TrainingModule[];
  /** Ids de los «próximamente» que ya pidió que le avisen. */
  requested?: string[];
  recommendedLayers: Layer[];
  bookings: Booking[];
  onSelect: (module: TrainingModule) => void;
  onNotify?: (module: TrainingModule) => void;
}) {
  const [filter, setFilter] = useState<Layer | "all">("all");
  const inLayer = (module: TrainingModule) =>
    filter === "all" || module.layer === filter;
  const ordered = [...modules].sort(
    (a, b) =>
      Number(recommendedLayers.includes(b.layer)) -
      Number(recommendedLayers.includes(a.layer)),
  );
  const visible = ordered.filter(inLayer);
  const soon = upcoming.filter(inLayer);

  return (
    <main className="fa-main fa-with-tabs">
      <div className="fa-page">
        <Label>Módulos</Label>
        <h1 className="fa-h1 fa-mt-12">¿Qué quieres entrenar?</h1>

        <div
          className="fa-chips fa-mt-20"
          role="group"
          aria-label="Filtrar por capa"
        >
          <button
            type="button"
            className={`fa-chip ${filter === "all" ? "is-on" : ""}`}
            aria-pressed={filter === "all"}
            onClick={() => setFilter("all")}
          >
            Todas
          </button>
          {LAYER_ORDER.map((layer) => (
            <button
              key={layer}
              type="button"
              className={`fa-chip ${filter === layer ? "is-on" : ""}`}
              aria-pressed={filter === layer}
              onClick={() => setFilter(layer)}
            >
              <span className={`cat-punto cat-capa-${layer}`} />
              {LAYERS[layer].name}
            </button>
          ))}
        </div>

        {filter !== "all" && (
          <p className={`cat-info cat-capa-${filter} fa-sm fa-mt-16`}>
            <b>{layerLabel(filter)}:</b> {LAYERS[filter].description}
          </p>
        )}

        <p className="fa-xs fa-muted fa-mt-16" aria-live="polite">
          {visible.length} disponibles ahora · {soon.length} próximamente
        </p>

        <Label as="h2">
          <span className="fa-block fa-mt-20">Disponibles ahora</span>
        </Label>
        <div className="fa-stack-16 fa-mt-12">
          {visible.map((module) => (
            <ModuleCard
              key={module.id}
              module={module}
              recommended={recommendedLayers.includes(module.layer)}
              bookings={bookings}
              onSelect={onSelect}
            />
          ))}
          {visible.length === 0 && filter !== "all" && (
            <p className="fa-sm fa-muted">
              Aún no hay módulos disponibles en {layerLabel(filter)}.
            </p>
          )}
        </div>

        {soon.length > 0 && (
          <>
            <Label as="h2">
              <span className="fa-block fa-mt-32">Próximamente</span>
            </Label>
            <p className="fa-sm fa-muted fa-mt-8">
              Nuestro equipo de psicología suma nuevas habilidades cada mes.
            </p>
            <ul className="cat-proximos fa-mt-12" aria-label="Próximamente">
              {soon.map((module) => (
                <ModuloProximo
                  key={module.id}
                  module={module}
                  requested={requested.includes(module.id)}
                  onNotify={onNotify}
                />
              ))}
            </ul>
          </>
        )}
      </div>
    </main>
  );
}
