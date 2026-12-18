import { moduleProgress } from "../bookings";
import type { EleccionPago } from "../datos/pagos";
import { useDatos } from "../datos/contexto";
import Payment, { Recarga } from "../screens/Payment";
import PaginaAgendar from "./agendar";
import type { PropsPagina } from "./navegacion";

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
    />
  );
}
