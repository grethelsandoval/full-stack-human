import { useState } from "react";
import { slotColor } from "../agenda";
import type { Booking } from "../bookings";
import type { TrainingModule } from "../catalog";
import { type Caso, type MotivoCaso, sePuedeReportar } from "../datos/casos";
import { useDatos } from "../datos/contexto";
import { describirError } from "../datos/base";
import { alFaltar } from "../../dominio/faltas";
import { fechaLarga } from "../../dominio/avisos";
import {
  FirstAbsence,
  NotReportable,
  ProblemCase,
  ProblemForm,
  ProfessionalNoShow,
  type ResumenSesion,
} from "../screens/Problem";
import { SesionNoEncontrada } from "./comun";
import { type PropsPagina, useDestinos } from "./navegacion";

/** Marcas de la sesión que la app todavía no guarda. Nombres provisionales. */
type ReservaConMarcas = Booking & {
  psychologistMarkedAt?: string;
  studentAbsentAt?: string;
  absences?: number;
};

/** Zona horaria de quien mira. */
const zonaLocal = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

const fecha = (iso: string, zona: string) => {
  const texto = fechaLarga(new Date(iso), zona);
  return texto.charAt(0).toUpperCase() + texto.slice(1);
};

/** Pasaron los 5 minutos y la profesional no inició la sesión. */
function profesionalNoLlego(reserva: ReservaConMarcas, ahora: Date) {
  if (reserva.status !== "funded" || reserva.studentAbsentAt) return false;
  const color = slotColor(
    {
      startsAt: reserva.sessionAt,
      available: false,
      studentId: reserva.wallet,
      startedAt: reserva.psychologistMarkedAt,
    },
    ahora,
  );
  return !reserva.psychologistMarkedAt && color === "rojo";
}

/** Primera falta del builder, todavía a tiempo de reponerla. */
function plazoParaReponer(reserva: ReservaConMarcas, ahora: Date) {
  if (reserva.status !== "funded" || !reserva.studentAbsentAt) return null;
  const faltaEn = new Date(reserva.studentAbsentAt);
  const resultado = alFaltar({
    modalidad: "sesion",
    faltas: reserva.absences ?? 1,
    faltaEn,
  });
  if (resultado.resultado !== "reponer") return null;
  return ahora <= resultado.hasta ? resultado.hasta : null;
}

function textoPago(reserva: Booking, caso: Caso | null) {
  if (caso?.decision?.tipo === "liberar") return "liberado a tu profesional.";
  if (caso?.decision?.tipo === "devolver") return "te lo devolvemos.";
  if (caso?.estado === "resuelto") return "protegido.";
  if (reserva.status === "disputed")
    return "congelado hasta que el equipo revise tu caso.";
  if (reserva.status === "released") return "liberado a tu profesional.";
  if (reserva.status === "created") return "sin pagar.";
  return "protegido.";
}

export default function PaginaProblema({
  route,
  navigate,
  now,
}: PropsPagina<"problema">) {
  const { casos, catalogo, sesiones } = useDatos();
  const { aInicio } = useDestinos(navigate);
  const reserva = sesiones.buscar(route.id);
  const modulo = reserva && catalogo.buscar(reserva.moduleId);
  if (!reserva || !modulo) return <SesionNoEncontrada onVolver={aInicio} />;
  return (
    <Problema
      key={reserva.id}
      reserva={reserva}
      modulo={modulo}
      caso={casos.buscar(reserva.id)}
      navigate={navigate}
      now={now}
    />
  );
}

function Problema({
  reserva,
  modulo,
  caso,
  navigate,
  now,
}: {
  reserva: ReservaConMarcas;
  modulo: TrainingModule;
  caso: Caso | null;
  navigate: PropsPagina["navigate"];
  now: Date;
}) {
  const { casos } = useDatos();
  const { aSesion } = useDestinos(navigate);
  const [formulario, setFormulario] = useState<{ motivo?: MotivoCaso } | null>(
    null,
  );
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const zona = zonaLocal();
  const volver = () => aSesion(reserva);
  const reprogramar = () => navigate({ name: "reprogramar", id: reserva.id });
  const sesion: ResumenSesion = {
    numero: reserva.sessionNumber,
    total: modulo.sessions,
    modulo: modulo.skill,
    profesional: modulo.psychologist.name,
    fecha: fecha(reserva.sessionAt, zona),
    pago: textoPago(reserva, caso),
  };

  if (caso) {
    return (
      <ProblemCase
        sesion={sesion}
        caso={caso}
        onVolver={volver}
        onAgendar={reprogramar}
      />
    );
  }

  if (!sePuedeReportar(reserva)) {
    return (
      <NotReportable
        sesion={sesion}
        texto={
          reserva.status === "released"
            ? "El pago de esta sesión ya se liberó: no queda un pago protegido que revisar."
            : "Esta sesión no tiene un pago protegido que revisar."
        }
        onVolver={volver}
      />
    );
  }

  if (!formulario) {
    if (profesionalNoLlego(reserva, now)) {
      return (
        <ProfessionalNoShow
          sesion={sesion}
          onVolver={volver}
          onReprogramar={reprogramar}
          onReportar={() => setFormulario({ motivo: "no_llego" })}
        />
      );
    }
    const hasta = plazoParaReponer(reserva, now);
    if (hasta && reserva.studentAbsentAt) {
      return (
        <FirstAbsence
          sesion={sesion}
          faltaEn={fechaLarga(new Date(reserva.studentAbsentAt), zona)}
          hasta={fechaLarga(hasta, zona)}
          onVolver={volver}
          onReponer={reprogramar}
          onRevision={() => setFormulario({})}
        />
      );
    }
  }

  return (
    <ProblemForm
      sesion={sesion}
      motivoInicial={formulario?.motivo}
      ocupado={ocupado}
      error={error}
      onCancelar={volver}
      onEnviar={async (reporte) => {
        setOcupado(true);
        setError(null);
        try {
          await casos.reportar(reserva, reporte);
        } catch (causa) {
          setError(describirError(causa));
        } finally {
          setOcupado(false);
        }
      }}
    />
  );
}
