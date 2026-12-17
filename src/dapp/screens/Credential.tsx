import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Check, Copy, Download, Share2 } from "lucide-react";
import { Aviso, Boton, BotonEnlace, Carita } from "../../ui";
import { textoFaltan } from "../../dominio/certificados";
import { LAYERS, layerLabel, type TrainingModule } from "../catalog";
import type { CertificadoEmitido } from "../datos/certificados";
import { formatDay } from "../scheduling";
import { Kv, LayerTag } from "../ui";
import "../estilos/certificados.css";

/** Cuántas sesiones del módulo ya cuentan para el certificado. */
export interface Avance {
  hechas: number;
  total: number;
}

function textoAvance({ hechas, total }: Avance) {
  const base = `${hechas} de ${total} sesiones confirmadas.`;
  const faltan = total - hechas;
  if (faltan <= 0) return base;
  return `${base} ${faltan === 1 ? "Te falta 1." : `Te faltan ${faltan}.`}`;
}

function Emblem({
  module,
  size = 132,
}: {
  module: TrainingModule;
  size?: number;
}) {
  return (
    <span
      className="fa-emblem"
      style={
        {
          width: size,
          height: size,
          "--c": LAYERS[module.layer].color,
        } as CSSProperties
      }
      aria-hidden="true"
    >
      <img
        src="/brand/fsh-simbolo-color-dark.svg"
        alt=""
        width={Math.round(size * 0.66)}
      />
    </span>
  );
}

function Barras({ hechas, total }: Avance) {
  return (
    <span className="fa-certs-barras" aria-hidden="true">
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={i < hechas ? "is-hecha" : undefined} />
      ))}
    </span>
  );
}

export function ClaimCredential({
  module,
  onClaim,
}: {
  module: TrainingModule;
  onClaim: () => Promise<void>;
}) {
  const [ocupado, setOcupado] = useState(false);
  return (
    <main className="fa-main fa-certs">
      <div className="fa-page fa-certs-centro">
        <Carita emocion="certificado" ancho={180} />
        <h1 className="fa-h1">
          ¡Completaste las {module.sessions} sesiones de {module.skill}!
        </h1>
        <p className="fa-muted">
          Tu certificado verificable está listo. Llevará el nombre de tu perfil
          y la fecha de hoy.
        </p>
        <Boton
          ocupado={ocupado}
          onClick={async () => {
            setOcupado(true);
            try {
              await onClaim();
            } finally {
              setOcupado(false);
            }
          }}
        >
          Reclama tu credencial
        </Boton>
      </div>
    </main>
  );
}

export function CredentialLocked({
  module,
  avance,
  onModule,
}: {
  module: TrainingModule;
  avance: Avance;
  onModule: () => void;
}) {
  return (
    <main className="fa-main fa-certs">
      <div className="fa-page fa-certs-bloqueado">
        <Carita emocion="camina" ancho={180} />
        <div className="fa-certs-texto">
          <h1 className="fa-h2">{textoFaltan(avance.total - avance.hechas)}</h1>
          <p>
            Llevas {avance.hechas} de {avance.total} en {module.skill}. Completa
            las sesiones del módulo para reclamar tu credencial.
          </p>
          <p className="fa-sm fa-muted">
            También cuenta una sesión que tu profesional inició y que no
            confirmaste en 48 horas. No cuentan las sesiones perdidas.
          </p>
          <Boton variante="secundario" onClick={onModule}>
            Ver mi módulo
          </Boton>
        </div>
      </div>
    </main>
  );
}

type Copiado = "texto" | "enlace" | "link" | null;

export function CredentialView({
  module,
  certificado,
  onExplore,
}: {
  module: TrainingModule;
  certificado: CertificadoEmitido;
  onExplore: () => void;
}) {
  const [copiado, setCopiado] = useState<Copiado>(null);
  const espera = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(espera.current), []);
  const { enlace, anulado } = certificado;
  const fecha = formatDay(new Date(certificado.emitidoEn));
  const alt = `Credencial de ${module.skill}, capa ${layerLabel(module.layer)}, a nombre de ${certificado.nombre}, emitida por Full Stack Human el ${fecha}. ID ${certificado.id}`;

  function avisar(que: Copiado) {
    setCopiado(que);
    window.clearTimeout(espera.current);
    espera.current = window.setTimeout(() => setCopiado(null), 2500);
  }

  async function compartir() {
    const texto = `Completé ${module.skill} · ${layerLabel(module.layer)} en Full Stack Human: ${module.sessions} sesiones individuales con mi profesional.`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: "Mi certificado de Full Stack Human",
          text: texto,
          ...(enlace ? { url: enlace } : {}),
        });
      } else {
        await navigator.clipboard.writeText(
          enlace ? `${texto} ${enlace}` : texto,
        );
        avisar(enlace ? "enlace" : "texto");
      }
    } catch {
      /* cerró el menú de compartir o el navegador no dejó copiar */
    }
  }

  async function copiarLink() {
    if (!enlace) return;
    try {
      await navigator.clipboard.writeText(enlace);
      avisar("link");
    } catch {
      /* el navegador no dejó copiar */
    }
  }

  return (
    <main className="fa-main fa-with-tabs fa-certs">
      <div className="fa-page fa-certs-vista">
        <div className="fa-certs-cabecera fa-noprint">
          <h1 className="fa-h2">Tu certificado</h1>
          <span
            className={`fa-certs-estado ${anulado ? "is-anulado" : "is-valido"}`}
          >
            {anulado ? "Anulado" : "Creado"}
          </span>
        </div>

        {anulado && (
          <Aviso tono="error">
            <b>Este certificado ya no es válido</b>
            <br />
            Full Stack Human lo anuló y ya no se puede compartir. Si crees que
            es un error, escríbenos desde Ayuda.
          </Aviso>
        )}

        <div className="fa-certs-cuerpo">
          <article
            className={`fa-certs-documento ${anulado ? "is-anulado" : ""}`}
            role="img"
            aria-label={alt}
          >
            <div className="fa-certs-franja" aria-hidden="true" />
            <div className="fa-certs-doc-cabecera">
              <span className="fa-certs-marca">
                <Emblem module={module} size={40} /> Full Stack Human
              </span>
              <span className="fa-mono fa-xs fa-muted">
                ID {certificado.id}
              </span>
            </div>
            <p className="fa-label fa-certs-tipo">Certificado verificable</p>
            <p className="fa-certs-nombre">{certificado.nombre}</p>
            <p className="fa-muted">completó el entrenamiento en</p>
            <p className="fa-certs-habilidad">
              {module.skill} <LayerTag layer={module.layer} />
            </p>
            <dl className="fa-certs-datos">
              <Kv k="Entrenamiento">
                {module.sessions} sesiones individuales en vivo
              </Kv>
              <Kv k="Fecha">{fecha}</Kv>
              <Kv k="Metodología">Marco BESSI</Kv>
              <Kv k="Con">
                {module.psychologist.name}, profesional en psicología
              </Kv>
            </dl>
            {!anulado && <span className="fa-certs-sello">Verificado</span>}
          </article>

          {!anulado && (
            <div className="fa-certs-acciones fa-noprint">
              {enlace && (
                <BotonEnlace
                  href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(enlace)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Compartir en LinkedIn
                </BotonEnlace>
              )}
              <Boton
                variante={enlace ? "secundario" : "principal"}
                onClick={() => void compartir()}
              >
                {copiado === "texto" || copiado === "enlace" ? (
                  <Check size={20} aria-hidden="true" />
                ) : (
                  <Share2 size={20} aria-hidden="true" />
                )}
                {copiado === "enlace"
                  ? "Enlace copiado"
                  : copiado === "texto"
                    ? "Texto copiado"
                    : "Compartir credencial"}
              </Boton>
              {enlace && (
                <Boton variante="secundario" onClick={() => void copiarLink()}>
                  <Copy size={20} aria-hidden="true" /> Copiar link
                </Boton>
              )}
              <Boton variante="secundario" onClick={() => window.print()}>
                <Download size={20} aria-hidden="true" /> Descargar PDF
              </Boton>
              <p role="status" className="fa-sm fa-certs-copiado">
                {copiado === "link" &&
                  "Link copiado. Quien lo abra verá la página pública de verificación."}
              </p>
            </div>
          )}
        </div>

        <div className="fa-noprint">
          <Boton variante="secundario" onClick={onExplore}>
            Explora otro módulo
          </Boton>
        </div>
      </div>
    </main>
  );
}

export interface FilaCertificado {
  module: TrainingModule;
  avance: Avance;
  certificado: CertificadoEmitido | null;
}

export function CredentialList({
  filas,
  onOpen,
  onCatalog,
}: {
  filas: FilaCertificado[];
  onOpen: (module: TrainingModule) => void;
  onCatalog: () => void;
}) {
  const ninguno = filas.every((fila) => !fila.certificado);
  return (
    <main className="fa-main fa-with-tabs fa-certs">
      <div className="fa-page fa-certs-lista-pagina">
        <h1 className="fa-h1">Mis certificados</h1>
        <p className="fa-muted">
          Puedes crear el certificado de un módulo cuando completas todas sus
          sesiones. Cada módulo tiene las suyas.
        </p>
        {ninguno && (
          <p>
            Aún no tienes credenciales. Ganas una por cada módulo que completes.
          </p>
        )}
        {filas.length > 0 ? (
          <ul className="fa-certs-lista" aria-label="Tus módulos">
            {filas.map(({ module, avance, certificado }) => {
              const listo = !certificado && avance.hechas >= avance.total;
              const id = `fa-cert-${module.id}`;
              return (
                <li
                  key={module.id}
                  className="fa-certs-fila"
                  aria-labelledby={id}
                >
                  <div className="fa-certs-fila-texto">
                    <p className="fa-certs-fila-titulo">
                      <b id={id}>{module.skill}</b>{" "}
                      <LayerTag layer={module.layer} />
                    </p>
                    <Barras {...avance} />
                    <p className="fa-sm fa-muted">
                      {textoAvance(avance)}{" "}
                      {certificado &&
                        (certificado.anulado
                          ? "Anulado: ya no es válido."
                          : `Creado el ${formatDay(new Date(certificado.emitidoEn))}.`)}
                    </p>
                  </div>
                  {certificado ? (
                    <Boton
                      variante="secundario"
                      compacto
                      onClick={() => onOpen(module)}
                    >
                      Ver certificado
                    </Boton>
                  ) : (
                    listo && (
                      <Boton compacto onClick={() => onOpen(module)}>
                        Lista para reclamar
                      </Boton>
                    )
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <div>
            <Boton onClick={onCatalog}>Ver módulos</Boton>
          </div>
        )}
        <div className="fa-certs-pie">
          <Carita emocion="cima" ancho={130} />
          <p className="fa-sm fa-muted">
            Después de crearlo, aquí lo encuentras siempre para verlo,
            descargarlo en PDF o compartirlo.
          </p>
        </div>
      </div>
    </main>
  );
}
