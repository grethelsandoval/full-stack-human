import { type ReactNode, useId, useState } from "react";
import { Aviso, Boton, Campo, EstadoSesion, Tarjeta } from "../../ui";
import type {
  Caso,
  Decision,
  EstadoCaso,
  MotivoCaso,
  Reporte,
} from "../datos/casos";
import { MOTIVOS } from "../datos/casos";
import { TopBar } from "../ui";
import "../estilos/problema.css";

/** Datos de la sesión que se muestran en cada paso. */
export interface ResumenSesion {
  numero: number;
  total: number;
  modulo: string;
  profesional: string;
  /** «Martes 6 de octubre, 19:00», ya en la zona de quien mira. */
  fecha: string;
  /** Qué pasa con su pago, p. ej. «congelado hasta que el equipo revise tu caso». */
  pago: string;
}

function Pantalla({
  sesion,
  onVolver,
  children,
}: {
  sesion: ResumenSesion;
  onVolver: () => void;
  children: ReactNode;
}) {
  return (
    <main className="fa-main fa-problema">
      <TopBar onBack={onVolver} />
      <div className="fa-page fa-problema-cuerpo">
        <div className="fa-problema-principal">{children}</div>
        <Tarjeta suave aria-label="La sesión" className="fa-problema-sesion">
          <h2 className="fa-problema-titulo">La sesión</h2>
          <p>
            <b>
              Sesión {sesion.numero} de {sesion.total} · {sesion.modulo}
            </b>
          </p>
          <p className="fa-sm fa-muted">
            {sesion.fecha} (tu hora). Con {sesion.profesional}.
          </p>
          <p className="fa-sm">
            <b>Tu pago:</b> {sesion.pago}
          </p>
        </Tarjeta>
      </div>
    </main>
  );
}

export function ProblemForm({
  sesion,
  motivoInicial,
  ocupado,
  error,
  onEnviar,
  onCancelar,
}: {
  sesion: ResumenSesion;
  motivoInicial?: MotivoCaso;
  ocupado: boolean;
  error: string | null;
  onEnviar: (reporte: Reporte) => void;
  onCancelar: () => void;
}) {
  const [motivo, setMotivo] = useState<MotivoCaso | null>(
    motivoInicial ?? null,
  );
  const [comentario, setComentario] = useState("");
  const [falta, setFalta] = useState(false);
  const idMotivo = useId();

  function enviar() {
    if (!motivo) {
      setFalta(true);
      return;
    }
    onEnviar({ motivo, comentario });
  }

  return (
    <Pantalla sesion={sesion} onVolver={onCancelar}>
      <h1 className="fa-h1">¿Qué pasó en tu sesión?</h1>
      <fieldset
        className="fa-problema-motivos fa-mt-20"
        aria-describedby={falta && !motivo ? `${idMotivo}-error` : undefined}
      >
        <legend className="fa-problema-titulo">Elige el motivo</legend>
        <div className="fa-problema-pildoras">
          {(Object.keys(MOTIVOS) as MotivoCaso[]).map((clave) => (
            <label key={clave} className="fa-problema-pildora">
              <input
                type="radio"
                name="motivo"
                value={clave}
                checked={motivo === clave}
                onChange={() => setMotivo(clave)}
              />
              <span>{MOTIVOS[clave]}</span>
            </label>
          ))}
        </div>
        {falta && !motivo && (
          <p id={`${idMotivo}-error`} className="ui-campo-error" role="alert">
            Elige un motivo para enviar tu reporte.
          </p>
        )}
      </fieldset>
      <div className="fa-mt-16">
        <Campo etiqueta="Cuéntanos un poco más (opcional)">
          {(control) => (
            <textarea
              {...control}
              rows={4}
              maxLength={1000}
              value={comentario}
              onChange={(evento) => setComentario(evento.target.value)}
            />
          )}
        </Campo>
      </div>
      <p className="fa-sm fa-mt-16">
        Al enviarlo, tu pago queda congelado: nadie lo recibe hasta que el
        equipo revise tu caso.
      </p>
      {error && (
        <div className="fa-mt-12">
          <Aviso tono="error">{error}</Aviso>
        </div>
      )}
      <div className="fa-problema-acciones fa-mt-16">
        <Boton ocupado={ocupado} onClick={enviar}>
          Enviar reporte
        </Boton>
        <Boton variante="secundario" disabled={ocupado} onClick={onCancelar}>
          Cancelar
        </Boton>
      </div>
    </Pantalla>
  );
}

const PASOS: { estado: EstadoCaso; texto: string }[] = [
  { estado: "recibido", texto: "Recibido" },
  { estado: "en_revision", texto: "En revisión" },
  { estado: "resuelto", texto: "Resuelto" },
];

function Recorrido({ estado }: { estado: EstadoCaso }) {
  const actual = PASOS.findIndex((paso) => paso.estado === estado);
  return (
    <ol
      className="fa-problema-recorrido fa-mt-20"
      aria-label="Estado de tu caso"
    >
      {PASOS.map((paso, i) => {
        const hecho = i < actual || estado === "resuelto";
        const esActual = i === actual;
        return (
          <li
            key={paso.estado}
            aria-current={esActual ? "step" : undefined}
            className={`fa-problema-paso ${hecho ? "is-hecho" : ""} ${esActual ? "is-actual" : ""}`}
          >
            <span aria-hidden="true">{hecho ? "✓" : esActual ? "●" : "○"}</span>{" "}
            {paso.texto}
            {esActual && estado !== "resuelto" && " · actual"}
          </li>
        );
      })}
    </ol>
  );
}

function textoDecision(decision: Decision, numero: number) {
  switch (decision.tipo) {
    case "liberar":
      return "El pago se liberó a tu profesional.";
    case "devolver":
      return "Te devolvemos el pago de esta sesión.";
    case "reprogramar":
      return `Tu sesión ${numero} vuelve a quedar por agendar: no pierdes tu avance.`;
  }
}

export function ProblemCase({
  sesion,
  caso,
  onVolver,
  onAgendar,
}: {
  sesion: ResumenSesion;
  caso: Caso;
  onVolver: () => void;
  onAgendar: () => void;
}) {
  const { decision } = caso;
  if (caso.estado === "resuelto" && decision) {
    return (
      <Pantalla sesion={sesion} onVolver={onVolver}>
        <h1 className="fa-h1">Ya resolvimos tu caso</h1>
        <Recorrido estado={caso.estado} />
        <Tarjeta destacada className="fa-mt-20">
          <p>
            <b>{textoDecision(decision, sesion.numero)}</b>
          </p>
          <p className="fa-sm fa-mt-8">{decision.motivo}</p>
        </Tarjeta>
        {decision.tipo === "reprogramar" && (
          <div className="fa-problema-acciones fa-mt-16">
            <Boton onClick={onAgendar}>Agendar de nuevo</Boton>
          </div>
        )}
      </Pantalla>
    );
  }
  return (
    <Pantalla sesion={sesion} onVolver={onVolver}>
      <h1 className="fa-h1">Recibimos tu reporte.</h1>
      <p className="fa-muted fa-mt-12">
        Te avisamos en la app cuando haya una respuesta.
      </p>
      <Recorrido estado={caso.estado} />
      <Tarjeta className="fa-mt-20">
        <h2 className="fa-problema-titulo">Qué sigue</h2>
        <p className="fa-sm">
          El equipo revisa lo que pasó con las dos partes.
        </p>
        <p className="fa-sm fa-mt-8">Motivo: {MOTIVOS[caso.motivo]}</p>
      </Tarjeta>
    </Pantalla>
  );
}

export function ProfessionalNoShow({
  sesion,
  onVolver,
  onReprogramar,
  onReportar,
}: {
  sesion: ResumenSesion;
  onVolver: () => void;
  onReprogramar: () => void;
  onReportar: () => void;
}) {
  return (
    <Pantalla sesion={sesion} onVolver={onVolver}>
      <EstadoSesion estado="no-realizada" />
      <h1 className="fa-h1 fa-mt-12">¿Tu profesional no llegó?</h1>
      <p className="fa-muted fa-mt-12">
        Tu profesional tiene 5 minutos desde la hora para iniciar la sesión. Si
        no la inicia, queda como «No realizada» y eliges otra fecha.
      </p>
      <div className="fa-problema-acciones fa-mt-20">
        <Boton onClick={onReprogramar}>Reprogramar sin pagar de nuevo</Boton>
        <Boton variante="secundario" onClick={onReportar}>
          Reportar el problema
        </Boton>
      </div>
      <Tarjeta className="fa-mt-20">
        <h2 className="fa-problema-titulo">Si no llegó</h2>
        <p className="fa-sm">
          Tu pago pasa a la nueva fecha y no cuenta como falta tuya.
        </p>
        <p className="fa-sm fa-mt-8">Tu avance en el módulo no cambia.</p>
      </Tarjeta>
    </Pantalla>
  );
}

export function FirstAbsence({
  sesion,
  faltaEn,
  hasta,
  onVolver,
  onReponer,
  onRevision,
}: {
  sesion: ResumenSesion;
  /** Cuándo la marcó la profesional, ya en la zona de quien mira. */
  faltaEn: string;
  /** Hasta cuándo puede reponer, ya en la zona de quien mira. */
  hasta: string;
  onVolver: () => void;
  onReponer: () => void;
  onRevision: () => void;
}) {
  return (
    <Pantalla sesion={sesion} onVolver={onVolver}>
      <EstadoSesion estado="no-realizada" />
      <h1 className="fa-h1 fa-mt-12">
        Te esperamos en tu sesión y no te vimos
      </h1>
      <p className="fa-muted fa-mt-12">
        Tu profesional registró que no te presentaste, el {faltaEn}. Es tu
        primera falta en este módulo.
      </p>
      <div className="fa-problema-acciones fa-mt-20">
        <Boton onClick={onReponer}>Reponer mi sesión</Boton>
      </div>
      <Tarjeta className="fa-mt-20">
        <h2 className="fa-problema-titulo">Qué pasa con tu pago</h2>
        <p className="fa-sm">
          Sigue protegido. Elige otro horario antes del {hasta}, y no pagas de
          nuevo. Si no lo haces, pierdes la sesión y el pago se libera a tu
          profesional.
        </p>
      </Tarjeta>
      <div className="fa-problema-acciones fa-mt-16">
        <Boton variante="secundario" onClick={onRevision}>
          Pedir una revisión
        </Boton>
      </div>
    </Pantalla>
  );
}

export function NotReportable({
  sesion,
  texto,
  onVolver,
}: {
  sesion: ResumenSesion;
  texto: string;
  onVolver: () => void;
}) {
  return (
    <Pantalla sesion={sesion} onVolver={onVolver}>
      <h1 className="fa-h1">Reportar un problema</h1>
      <div className="fa-mt-16">
        <Aviso tono="info">{texto}</Aviso>
      </div>
    </Pantalla>
  );
}
