import type { CSSProperties } from "react";
import { Bell, Check, Lock } from "lucide-react";
import { formatear, type Monto } from "../../dominio/pagos";
import { LAYERS, layerLabel, type TrainingModule } from "../catalog";
import type { ModuleProgress } from "../bookings";
import { Alert, Avatar, Label, ModuleGlyph, Segments, TopBar } from "../ui";
import "../estilos/catalogo.css";

export default function ModuleDetail({
  module,
  progress,
  prices = [],
  requested = false,
  onBack,
  onSchedule,
  onOpenSession,
  onClaim,
  onNotify = () => {},
}: {
  module: TrainingModule;
  progress: ModuleProgress;
  /** Precio por sesión en cada moneda activa. Vacío: «En evaluación». */
  prices?: Monto[];
  /** Ya pidió que le avisen cuando abra (solo «próximamente»). */
  requested?: boolean;
  onBack: () => void;
  onSchedule: () => void;
  onOpenSession: (id: string) => void;
  onClaim: () => void;
  onNotify?: () => void;
}) {
  const info = LAYERS[module.layer];
  const started = progress.sessions.length > 0;
  // Quien ya lo empezó lo termina aunque haya pasado a «próximamente» (D-37).
  const upcoming = Boolean(module.upcoming) && !started;
  const psychologist = module.psychologist;

  let cta;
  if (upcoming) {
    cta = requested ? (
      <p className="fa-sm cat-listo" role="status">
        <Check size={16} aria-hidden="true" /> Listo. Te avisaremos cuando abra.
      </p>
    ) : (
      <button
        type="button"
        className="fa-btn fa-btn--secondary"
        onClick={onNotify}
      >
        <Bell size={20} aria-hidden="true" /> Avísame cuando abra
      </button>
    );
  } else if (progress.abandoned) {
    cta = (
      <Alert tone="warn">
        Este módulo quedó como «Abandonado»: ya no puedes agendar más sesiones.
        Coordina con tu profesional cómo seguir.
      </Alert>
    );
  } else if (progress.completed) {
    cta = (
      <button
        type="button"
        className="fa-btn fa-btn--primary"
        onClick={onClaim}
      >
        Ver mi credencial
      </button>
    );
  } else if (progress.active) {
    const active = progress.active;
    cta = (
      <button
        type="button"
        className="fa-btn fa-btn--primary"
        onClick={() => onOpenSession(active.id)}
      >
        Ver mi sesión {active.sessionNumber}
      </button>
    );
  } else if (progress.disputed) {
    cta = (
      <Alert tone="warn">
        Tu sesión {progress.disputed.sessionNumber} está en disputa. El equipo
        FSH la revisará antes de agendar la siguiente.
      </Alert>
    );
  } else {
    cta = (
      <button
        type="button"
        className="fa-btn fa-btn--human"
        onClick={onSchedule}
      >
        {started
          ? `Agenda tu sesión ${progress.nextSessionNumber}`
          : "Agenda tu primera sesión"}
      </button>
    );
  }

  return (
    <main className="fa-main">
      <TopBar title="Módulo" onBack={onBack} />
      <div className="fa-flow">
        <div className="fa-flow-body">
          <div
            className="fa-thumb"
            style={{ "--c": info.color } as CSSProperties}
          >
            <Label color={info.color}>Módulos · {info.domain}</Label>
            <div className="fa-row fa-between fa-bottom">
              <div>
                <p className="fa-brk">
                  <span className="fa-cyan">&lt;</span>
                  {info.name}
                  <span className="fa-mint">&gt;</span>
                </p>
                <p className="fa-muted fa-mt-6">({info.domain})</p>
              </div>
              <span style={{ color: `var(--ui-capa-${info.id}-tinta)` }}>
                <ModuleGlyph icon={module.icon} size={48} />
              </span>
            </div>
          </div>

          {upcoming && <p className="cat-etiqueta fa-mt-24">Próximamente</p>}
          <h1 className="fa-h1 fa-mt-24">{module.skill}</h1>
          <p
            className="fa-sm fa-mt-6"
            style={{ color: `var(--ui-capa-${info.id}-tinta)` }}
          >
            {module.skill} · {layerLabel(module.layer)}
          </p>
          <p className="fa-muted fa-mt-12">{module.summary}</p>
          {upcoming && (
            <p className="fa-sm fa-mt-8">
              Esta habilidad todavía no está disponible. Te avisamos cuando
              abramos el módulo.
            </p>
          )}

          {started && (
            <div className="fa-mt-20">
              <div className="fa-row fa-between">
                <Label>Tu avance</Label>
                <span className="fa-mono fa-xs fa-muted">
                  {progress.released} / {module.sessions}
                </span>
              </div>
              <div className="fa-mt-10">
                <Segments total={module.sessions} done={progress.released} />
              </div>
            </div>
          )}

          <dl className="fa-facts fa-mt-20">
            <div className="fa-fact">
              <dt>~{module.sessions}</dt>
              <dd>sesiones</dd>
            </div>
            <div className="fa-fact">
              <dt>{module.sessionMinutes} min</dt>
              <dd>por sesión</dd>
            </div>
            <div className="fa-fact">
              <dt>Individuales</dt>
              <dd>en vivo por Google Meet</dd>
            </div>
          </dl>

          {!upcoming && (
            <div
              className="cat-precio fa-mt-20"
              role="group"
              aria-label="Precio por sesión"
            >
              <Label>Precio por sesión</Label>
              {prices.length > 0 ? (
                <ul className="cat-precios">
                  {prices.map((price) => (
                    <li key={price.moneda} className="fa-mono">
                      {formatear(price)}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="fa-mono fa-mt-6">En evaluación</p>
              )}
              {prices.length > 1 && (
                <p className="fa-xs fa-muted fa-mt-6">
                  Eliges la moneda al pagar. El precio es el mismo en todas las
                  sesiones.
                </p>
              )}
            </div>
          )}

          {module.guidelines && (
            <>
              <Label as="h2">
                <span className="fa-block fa-mt-28">
                  Pautas del módulo · qué se trabaja en cada sesión
                </span>
              </Label>
              <p className="cat-pautas fa-mt-8">{module.guidelines}</p>
            </>
          )}

          <Label as="h2">
            <span className="fa-block fa-mt-28">Quién te acompaña</span>
          </Label>
          <div className="fa-card fa-card--tight fa-row fa-top fa-mt-12">
            {psychologist.photo ? (
              <img
                className="cat-foto"
                src={psychologist.photo}
                alt={`Foto de ${psychologist.name}`}
                width={56}
                height={56}
              />
            ) : (
              <Avatar initials={psychologist.initials} />
            )}
            <div>
              <b>{psychologist.name}</b>
              <p className="fa-sm fa-muted">{psychologist.role}</p>
              {psychologist.bio && (
                <p className="fa-sm fa-mt-6">{psychologist.bio}</p>
              )}
              {psychologist.languages && psychologist.languages.length > 0 && (
                <p className="fa-xs fa-muted fa-mt-6">
                  Idiomas: {psychologist.languages.join(" · ")}
                </p>
              )}
            </div>
          </div>

          <Label as="h2">
            <span className="fa-block fa-mt-28">Cómo funciona</span>
          </Label>
          <ol className="fa-steps fa-mt-6">
            <li>
              <span>
                <b>Sesión 1:</b> se aplica el BESSI y un test Big Five. El BESSI
                dice qué entrenar; el Big Five, cómo.
              </span>
            </li>
            <li>
              <span>
                <b>Sesiones 2 a {module.sessions}:</b> práctica aplicada a tu
                trabajo real.
              </span>
            </li>
            <li>
              <span>Cada sesión se confirma y agendas la siguiente.</span>
            </li>
            <li>
              <span>
                Al confirmar la última, recibes tu certificado verificable.
              </span>
            </li>
          </ol>
          <p className="fa-xs fa-muted">
            Definición oficial de la habilidad: «{module.definition}» Licencia
            comercial del BESSI en gestión.
          </p>
          <div className="fa-mt-12">
            <Alert tone="ok" icon={<Lock size={20} />}>
              <b>Pago protegido.</b> Tu pago se libera cuando la sesión ocurre.
            </Alert>
          </div>
        </div>
        <div className="fa-cta">{cta}</div>
      </div>
    </main>
  );
}
