import { clientePollar } from "../../cliente/sesion";
import { moduleProgress } from "../bookings";
import type { EleccionPago } from "../datos/pagos";
import { useDatos } from "../datos/contexto";
import Payment, { Recarga, type PayStep } from "../screens/Payment";
import PaginaAgendar from "./agendar";
import type { PropsPagina } from "./navegacion";

const CONFIRMANDO = "Confirmando el pago…";
const EN_PROCESO = "Tu pago sigue en proceso. Te avisaremos cuando se confirme.";
const NO_COMPLETADO = "No se completó el pago. No se cobró nada.";

function emisorUsdc() {
  const valor = import.meta.env.VITE_USDC_EMISOR;
  return typeof valor === "string" ? valor.trim() : "";
}

/** Una sola creación a la vez, aunque se pulse pagar dos veces. */
let lineaEnCurso: Promise<boolean> | null = null;

/** Crea la línea de USDC si falta. No escribe nada en pantalla. */
async function lineaLista(): Promise<boolean> {
  const pollar = clientePollar();
  const emisor = emisorUsdc();
  if (!pollar || emisor === "") return true;
  try {
    await pollar.refreshAssets();
    const activos = pollar.getEnabledAssetsState();
    if (activos.step !== "loaded") return true;
    const tiene = activos.data.assets.some(
      (activo) =>
        activo.code === "USDC" &&
        activo.issuer === emisor &&
        activo.trustlineEstablished === true,
    );
    if (tiene) return true;
    const resultado = await pollar.setTrustline({ code: "USDC", issuer: emisor });
    return resultado.status === "success" || resultado.status === "pending";
  } catch {
    return false;
  }
}

function asegurarLinea() {
  if (!lineaEnCurso) {
    lineaEnCurso = lineaLista().finally(() => {
      lineaEnCurso = null;
    });
  }
  return lineaEnCurso;
}

function avisoDePago(step: PayStep) {
  if (step === "confirmando") return CONFIRMANDO;
  if (step === "en_proceso") return EN_PROCESO;
  if (step === "no_completado") return NO_COMPLETADO;
  return null;
}

export default function PaginaPagar({
  route,
  navigate,
  now,
}: PropsPagina<"pagar" | "recarga">) {
  const { agenda, catalogo, pagos, sesiones } = useDatos();
  const { id } = route;
  const modulo = catalogo.buscar(id);
  const avance = modulo ? moduleProgress(sesiones.reservas, id, modulo) : null;
  const creada =
    avance?.active?.status === "created" ? avance.active : null;
  const horario =
    agenda.horario?.moduleId === id
      ? agenda.horario
      : creada
        ? {
            moduleId: id,
            sessionAt: new Date(creada.sessionAt),
            timezone: creada.timezone,
          }
        : null;

  if (route.name === "recarga") {
    const precio =
      pagos.precios.find((item) => item.moneda === pagos.saldo?.moneda) ??
      pagos.precios[0] ??
      null;
    const faltan =
      precio &&
      pagos.saldo &&
      pagos.saldo.moneda === precio.moneda &&
      pagos.saldo.centavos < precio.centavos
        ? {
            centavos: precio.centavos - pagos.saldo.centavos,
            moneda: precio.moneda,
          }
        : null;
    return (
      <Recarga
        faltan={faltan}
        onBack={() => navigate({ name: "pagar", id })}
        onConfirmar={() => {
          if (faltan) void pagos.recargar(faltan);
          navigate({ name: "pagar", id });
        }}
      />
    );
  }

  const enPantalla =
    pagos.estado.step === "listo" ||
    pagos.estado.step === "horario_perdido" ||
    pagos.estado.step === "rechazado" ||
    pagos.estado.step === "a_medias" ||
    pagos.estado.step === "procesando" ||
    pagos.estado.step === "confirmando" ||
    pagos.estado.step === "en_proceso" ||
    pagos.estado.step === "no_completado" ||
    pagos.credito !== null;
  const bloqueado =
    !modulo ||
    !avance ||
    avance.completed ||
    avance.disputed ||
    avance.abandoned ||
    (avance.active !== null &&
      avance.active.status !== "created" &&
      !enPantalla);
  if (bloqueado || !modulo || !avance) {
    return (
      <PaginaAgendar
        route={{ name: "agendar", id }}
        navigate={navigate}
        now={now}
      />
    );
  }

  if (
    pagos.precios.length > 0 &&
    !horario &&
    !creada &&
    !pagos.credito &&
    !enPantalla
  ) {
    return (
      <PaginaAgendar
        route={{ name: "agendar", id }}
        navigate={navigate}
        now={now}
      />
    );
  }

  const moduloElegido = modulo;
  const cuando = horario?.sessionAt ?? now;
  const zona = horario?.timezone ?? "America/La_Paz";
  const numero = creada?.sessionNumber ?? avance.nextSessionNumber;

  async function confirmar(eleccion: EleccionPago) {
    if (!horario) return;
    if (eleccion.moneda === "USDC" && !(await asegurarLinea())) return;
    const resultado = await pagos.pagar(moduloElegido, horario, eleccion);
    if (resultado === "listo" || resultado === "horario_perdido")
      await agenda.soltar();
  }

  async function continuar() {
    if (!creada) return;
    const resultado = await pagos.completar(creada);
    if (resultado === "listo" || resultado === "horario_perdido")
      await agenda.soltar();
  }

  return (
    <Payment
      titulo={`Paga tu sesión ${numero}`}
      modulo={moduloElegido.skill}
      sesion={numero}
      sesiones={moduloElegido.sessions}
      cuando={cuando}
      zona={zona}
      profesional={moduloElegido.psychologist.name}
      precios={pagos.precios}
      saldo={pagos.saldo}
      medios={pagos.medios}
      venceEn={pagos.venceEn}
      ahora={now}
      estado={pagos.estado}
      credito={pagos.credito}
      reanudar={creada !== null}
      puedeCompleto={numero === 1 && creada === null}
      onBack={() => navigate({ name: "agendar", id })}
      onPagar={(eleccion) => void confirmar(eleccion)}
      onContinuar={() => void continuar()}
      onRecargar={() => navigate({ name: "recarga", id })}
      onElegirOtro={() => {
        pagos.limpiar();
        void agenda.soltar().then(() => navigate({ name: "agendar", id }));
      }}
      onConfirmarHorario={() => {
        if (!horario) return;
        void pagos.usarHorario(moduloElegido, horario).then((ok) => {
          if (ok) void agenda.soltar();
        });
      }}
      onVerSesion={() => {
        if (pagos.recienPagada)
          navigate({ name: "sesion", id: pagos.recienPagada });
      }}
      aviso={avisoDePago(pagos.estado.step)}
    />
  );
}
