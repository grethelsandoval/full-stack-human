import { useState } from "react";
import { Aviso, Boton } from "../../ui";
import {
  type Booking,
  moduleProgress,
  sessionEnd,
  sessionStart,
} from "../bookings";
import type { TrainingModule } from "../catalog";
import { HorarioOcupado } from "../datos/agenda";
import { describirError } from "../datos/base";
import { useDatos } from "../datos/contexto";
import {
  browserTimezone,
  formatDay,
  formatShort,
  formatTime,
  situacionCambio,
} from "../scheduling";
import Schedule, { type SesionPropia } from "../screens/Schedule";
import { TopBar } from "../ui";
import { ModuloNoEncontrado, SesionNoEncontrada } from "./comun";
import { FichaModulo } from "./modulos";
import { type PropsPagina, useDestinos } from "./navegacion";

export default function PaginaAgendar({
  route,
  navigate,
  now,
}: PropsPagina<"agendar" | "reprogramar">) {
  return route.name === "agendar" ? (
    <Agendar route={route} navigate={navigate} now={now} />
  ) : (
    <Reprogramar route={route} navigate={navigate} now={now} />
  );
}

type Ocupado = { horario: Date; cercanos: Date[] } | null;

/** Escribir con el horario elegido: si otra persona lo tomó, ofrece los cercanos. */
function useEnvio() {
  const [ocupado, setOcupado] = useState<Ocupado>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocupada, setOcupada] = useState(false);
  async function enviar(accion: () => Promise<void>) {
    setOcupada(true);
    setError(null);
    try {
      await accion();
      setOcupado(null);
    } catch (causa) {
      if (causa instanceof HorarioOcupado) {
        setOcupado({ horario: causa.horario, cercanos: causa.cercanos });
      } else {
        setError(describirError(causa));
      }
    } finally {
      setOcupada(false);
    }
  }
  return { ocupado, error, ocupada, enviar };
}

const ACTIVAS = new Set(["created", "funded", "approved"]);

/** Sesiones del builder en otros módulos, para explicar las horas que faltan. */
function sesionesPropias(
  reservas: Booking[],
  modulos: (id: string) => TrainingModule | null,
  excepto: (reserva: Booking) => boolean,
): SesionPropia[] {
  return reservas
    .filter((r) => ACTIVAS.has(r.status) && !excepto(r))
    .map((r) => ({
      iniciaEn: sessionStart(r),
      minutos:
        (sessionEnd(r, modulos(r.moduleId)).getTime() - sessionStart(r).getTime()) /
        60_000,
      modulo: modulos(r.moduleId)?.skill ?? "Otro módulo",
    }));
}

const REGLA_DE_CAMBIO =
  "Puedes reprogramar gratis hasta 24 horas antes. Después, cuenta como tu primera falta.";

function Agendar({ route, navigate, now }: PropsPagina<"agendar">) {
  const { agenda, catalogo, sesiones } = useDatos();
  const { aInicio, aModulo } = useDestinos(navigate);
  const envio = useEnvio();
  const modulo = catalogo.buscar(route.id);
  if (!modulo) return <ModuloNoEncontrado onVolver={aInicio} />;

  const avance = moduleProgress(sesiones.reservas, modulo.id, modulo);
  // Un «próximamente» no se agenda, salvo para quien ya lo empezó (D-37).
  const cerrado = modulo.upcoming && avance.sessions.length === 0;
  if (
    cerrado ||
    avance.active ||
    avance.completed ||
    avance.disputed ||
    avance.abandoned
  )
    return <FichaModulo modulo={modulo} navigate={navigate} />;

  const numero = avance.nextSessionNumber;
  const { horarios, zonaProfesional } = agenda.disponibles(modulo);
  return (
    <Schedule
      title={`Agenda tu sesión ${numero}`}
      step="1 / 2"
      psychologist={modulo.psychologist}
      minutes={modulo.sessionMinutes}
      ctaLabel="Continuar al pago"
      horarios={horarios}
      zonaProfesional={zonaProfesional}
      propias={sesionesPropias(
        sesiones.reservas,
        catalogo.buscar,
        (r) => r.moduleId === modulo.id,
      )}
      ocupado={envio.ocupado}
      error={envio.error}
      busy={envio.ocupada}
      now={now}
      notice={
        numero === 1 ? (
          <Aviso tono="info">
            Es tu primera sesión. En esta sesión conoces a tu profesional y
            respondes dos pruebas: el BESSI (habilidades) y una de personalidad
            basada en los Cinco Grandes (Big Five). Te envía el enlace durante
            la sesión.
          </Aviso>
        ) : undefined
      }
      footnote={REGLA_DE_CAMBIO}
      onBack={() => aModulo(modulo)}
      onConfirm={(sessionAt, timezone) =>
        void envio.enviar(async () => {
          await agenda.elegir({ moduleId: modulo.id, sessionAt, timezone });
          navigate({ name: "pagar", id: modulo.id });
        })
      }
    />
  );
}

/** Cuando no se puede cambiar la fecha: dice por qué y qué puede hacer. */
function SinCambio({
  reserva,
  titulo,
  children,
  onVerSesion,
  onAyuda,
}: {
  reserva: Booking;
  titulo: string;
  children: React.ReactNode;
  onVerSesion: () => void;
  onAyuda: () => void;
}) {
  return (
    <main className="fa-main fa-agenda">
      <TopBar
        title={`Reprogramar sesión ${reserva.sessionNumber}`}
        onBack={onVerSesion}
      />
      <div className="fa-page fa-agenda-sin-cambio">
        <h1 className="fa-h1">{titulo}</h1>
        <Aviso tono="atencion">{children}</Aviso>
        <div className="fa-agenda-acciones">
          <Boton onClick={onVerSesion}>Ver mi sesión</Boton>
          <Boton variante="secundario" onClick={onAyuda}>
            Necesito ayuda
          </Boton>
        </div>
      </div>
    </main>
  );
}

function Reprogramar({ route, navigate, now }: PropsPagina<"reprogramar">) {
  const { agenda, catalogo, sesiones } = useDatos();
  const { aInicio, aSesion } = useDestinos(navigate);
  const envio = useEnvio();
  const reserva = sesiones.buscar(route.id);
  const modulo = reserva && catalogo.buscar(reserva.moduleId);
  if (!reserva || !modulo) return <SesionNoEncontrada onVolver={aInicio} />;

  const zona = browserTimezone();
  const inicio = sessionStart(reserva);
  const cuando = `${formatDay(inicio, zona)}, ${formatTime(inicio, zona)}`;
  const { regla, noIniciada, reponerHasta } = situacionCambio(reserva, now);
  const verSesion = () => aSesion(reserva);
  const ayuda = () => navigate({ name: "ayuda" });

  if (!regla.puede) {
    const motivo = regla.motivo;
    const sinCambio = (titulo: string, texto: React.ReactNode) => (
      <SinCambio
        reserva={reserva}
        titulo={titulo}
        onVerSesion={verSesion}
        onAyuda={ayuda}
      >
        {texto}
      </SinCambio>
    );
    if (motivo === "oportunidad_usada" && !reponerHasta)
      return sinCambio(
        "Esta vez no puedes cambiar la fecha",
        <>
          Ya usaste tu oportunidad y faltan menos de 24 h para tu sesión.
          Todavía puedes asistir el <b>{cuando}</b>. Si no vas, pierdes la
          sesión.
        </>,
      );
    if (motivo === "oportunidad_usada")
      return sinCambio(
        "Ya no puedes reponer esta sesión",
        "Ya usaste tu oportunidad de cambiar la fecha en esta sesión.",
      );
    if (motivo === "reposicion_vencida")
      return sinCambio(
        "Ya no puedes reponer esta sesión",
        "Pasaron las 48 horas desde que se registró tu falta.",
      );
    if (motivo === "ya_empezo")
      return sinCambio(
        "Tu sesión ya empezó",
        "Ya no se puede cambiar la fecha de esta sesión.",
      );
    return sinCambio(
      "No puedes cambiar esta fecha",
      "Solo se cambia la fecha de una sesión pagada que todavía no confirmaste.",
    );
  }

  const reponer = noIniciada || !!reponerHasta;
  const notice = (irAlCalendario: () => void) =>
    noIniciada ? (
      <Aviso tono="atencion">
        <b>Sesión no realizada.</b> Tu profesional no inició la sesión. Elige
        otra fecha: no pagas de nuevo y no cuenta como falta tuya.
      </Aviso>
    ) : reponerHasta ? (
      <Aviso tono="atencion">
        <b>Sesión no realizada.</b> Elige otro horario antes del{" "}
        <b>{formatShort(reponerHasta, zona)}</b>. Son 48 horas desde que se
        registró tu falta. No pagas de nuevo.
      </Aviso>
    ) : regla.cuentaComoFalta ? (
      <Aviso
        tono="atencion"
        accion={
          <span className="fa-agenda-acciones">
            <Boton variante="secundario" compacto onClick={verSesion}>
              Mantener mi sesión
            </Boton>
            <Boton compacto onClick={irAlCalendario}>
              Cambiarla y usar mi oportunidad
            </Boton>
          </span>
        }
      >
        <b>Tu sesión es en menos de 24 horas.</b> Puedes cambiarla sin pagar de
        nuevo, pero cuenta como tu primera falta y usa tu única oportunidad. Si
        después vuelves a faltar, pierdes la sesión.
      </Aviso>
    ) : (
      <Aviso tono="ok">
        Faltan más de 24 horas: el cambio es gratis. Tu pago se traslada a la
        nueva fecha.
      </Aviso>
    );

  const { horarios, zonaProfesional } = agenda.disponibles(modulo, reserva);
  return (
    <Schedule
      title={`${reponer ? "Reponer" : "Reprogramar"} sesión ${reserva.sessionNumber}`}
      heading="Elige tu nueva fecha"
      psychologist={modulo.psychologist}
      minutes={modulo.sessionMinutes}
      ctaLabel="Confirmar nuevo horario"
      horarios={horarios}
      zonaProfesional={zonaProfesional}
      propias={sesionesPropias(
        sesiones.reservas,
        catalogo.buscar,
        (r) => r.id === reserva.id,
      )}
      actual={reponer ? undefined : inicio}
      ocupado={envio.ocupado}
      error={envio.error}
      busy={envio.ocupada}
      now={now}
      notice={notice}
      footnote="Tu pago se traslada a la nueva fecha."
      onBack={verSesion}
      onConfirm={(sessionAt, timezone) =>
        void envio.enviar(async () => {
          await agenda.reprogramar(reserva, sessionAt, timezone);
          verSesion();
        })
      }
    />
  );
}
