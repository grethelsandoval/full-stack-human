import { useState, type ReactNode } from "react";
import {
  type Alcance,
  formatear,
  type Moneda,
  type Monto,
  total as totalDe,
} from "../../dominio/pagos";
import { Boton } from "../../ui";
import { FondosDePrueba } from "../paginas/fondos-prueba";
import { formatShort } from "../scheduling";
import { TopBar } from "../ui";
import "../estilos/pagar.css";

export type PayStep =
  | "idle"
  | "procesando"
  | "confirmando"
  | "en_proceso"
  | "no_completado"
  | "listo"
  | "rechazado"
  | "a_medias"
  | "horario_perdido";

export interface PayState {
  step: PayStep;
  error: string | null;
}

export interface MedioVista {
  id: string;
  nombre: string;
  detalle: string;
}

export interface CreditoVista {
  centavos: number;
  moneda: Moneda;
  alcance: Alcance;
}

const PASOS = [
  "Así cuidamos tu pago",
  "Qué quieres pagar",
  "Con qué pagas",
  "Listo",
];

const CUIDADO = [
  ["Pagas", "Con el medio que ya usas."],
  ["Queda retenido", "Nadie lo recibe todavía."],
  ["Confirmas tu sesión", "Desde tu perfil, al terminar."],
  ["Se libera", "Recién ahí lo recibe tu profesional."],
];

const NOMBRE_MONEDA: Record<Moneda, string> = {
  BOB: "Bolivianos (Bs)",
  ARS: "Pesos argentinos (ARS)",
  USDC: "USDC",
};

function minutosQueQuedan(venceEn: string, ahora: Date) {
  const minutos = Math.ceil((Date.parse(venceEn) - ahora.getTime()) / 60_000);
  if (minutos <= 0) return "Tu horario ya no está reservado";
  return minutos === 1 ? "Queda 1 minuto" : `Quedan ${minutos} minutos`;
}

export default function Payment({
  titulo,
  modulo,
  sesion,
  sesiones,
  cuando,
  zona,
  profesional,
  precios,
  saldo,
  medios,
  venceEn,
  ahora,
  estado,
  credito,
  reanudar,
  puedeCompleto,
  onBack,
  onPagar,
  onContinuar,
  onRecargar,
  onElegirOtro,
  onConfirmarHorario,
  onVerSesion,
  aviso = null,
}: {
  titulo: string;
  modulo: string;
  sesion: number;
  sesiones: number;
  cuando: Date;
  zona: string;
  profesional: string;
  precios: readonly Monto[];
  saldo: Monto | null;
  medios: readonly MedioVista[];
  venceEn: string | null;
  ahora: Date;
  estado: PayState;
  credito: CreditoVista | null;
  reanudar: boolean;
  puedeCompleto: boolean;
  onBack: () => void;
  onPagar: (eleccion: {
    moneda: Moneda;
    alcance: Alcance;
    medio: string;
  }) => void;
  onContinuar: () => void;
  onRecargar: () => void;
  onElegirOtro: () => void;
  onConfirmarHorario: () => void;
  onVerSesion: () => void;
  /** Mientras USDC espera, se rechaza o sigue en proceso. */
  aviso?: string | null;
}) {
  const [paso, setPaso] = useState(1);
  const [moneda, setMoneda] = useState<Moneda>(precios[0]?.moneda ?? "BOB");
  const [alcance, setAlcance] = useState<Alcance>("sesion");
  const [medio, setMedio] = useState(medios[0]?.id ?? "tarjeta");
  // USDC solo paga una sesión: al elegir el módulo deja de ofrecerse.
  const monedas =
    alcance === "completo"
      ? precios.filter((item) => item.moneda !== "USDC")
      : precios;
  const monedaActiva = monedas.some((item) => item.moneda === moneda)
    ? moneda
    : (monedas[0]?.moneda ?? moneda);
  const precio = monedas.find((item) => item.moneda === monedaActiva) ?? null;
  const monto =
    precio &&
    totalDe({
      precio,
      sesiones,
      alcance: puedeCompleto ? alcance : "sesion",
    });
  const cubre =
    saldo && monto && saldo.moneda === monto.moneda ? saldo.centavos : null;
  const faltan =
    monto && cubre !== null && cubre < monto.centavos
      ? { centavos: monto.centavos - cubre, moneda: monto.moneda }
      : null;
  const procesando = estado.step === "procesando";
  const vista =
    precios.length === 0
      ? "pausa"
      : estado.step === "listo"
        ? "listo"
        : estado.step === "horario_perdido"
          ? "perdido"
          : estado.step === "rechazado"
            ? "rechazado"
            : estado.step === "a_medias" || (reanudar && estado.step === "idle")
              ? "medias"
              : credito
                ? "confirmar"
                : "pasos";

  function pagar() {
    if (!monto || procesando) return;
    if (medio === "saldo" && faltan) {
      onRecargar();
      return;
    }
    onPagar({
      moneda: monedaActiva,
      alcance: puedeCompleto && monedaActiva !== "USDC" ? alcance : "sesion",
      medio,
    });
  }

  const resumen = monto && (
    <section className="fa-pagar-resumen" aria-label="Resumen">
      <h2>Resumen</h2>
      <dl>
        <dt>Módulo</dt>
        <dd>{modulo}</dd>
        <dt>Sesión</dt>
        <dd>
          {sesion} de ~{sesiones}
        </dd>
        <dt>Fecha</dt>
        <dd>{formatShort(cuando, zona)}</dd>
        <dt>Psicóloga</dt>
        <dd>{profesional}</dd>
        <dt>Total</dt>
        <dd>{formatear(monto)}</dd>
        {credito && (
          <>
            <dt>Ya pagado</dt>
            <dd>
              {formatear({ centavos: credito.centavos, moneda: credito.moneda })}
            </dd>
          </>
        )}
      </dl>
      <FondosDePrueba />
    </section>
  );

  const tiempo = venceEn && vista !== "listo" && (
    <p role="status" aria-label="Tiempo de reserva">
      Tu horario queda reservado 15 minutos. {minutosQueQuedan(venceEn, ahora)}.
    </p>
  );

  let cuerpo: ReactNode;
  if (aviso) {
    cuerpo = <p role="status">{aviso}</p>;
  } else if (vista === "pausa") {
    cuerpo = (
      <>
        <h1>Los pagos están en pausa</h1>
        <p>
          Por ahora no podemos recibir pagos. No se te cobró nada y tu horario
          sigue guardado hasta que vuelvan las monedas.
        </p>
        <div className="fa-pagar-acciones">
          <Boton variante="secundario" onClick={onBack}>
            Volver
          </Boton>
        </div>
      </>
    );
  } else if (vista === "medias") {
    cuerpo = (
      <>
        <h1>Tu pago quedó a la mitad</h1>
        <p>
          Se cortó antes de terminar. Guardamos tu horario: continúa el mismo
          pago, sin crear otra reserva ni pagar dos veces.
        </p>
        <div className="fa-pagar-acciones">
          <Boton onClick={onContinuar} ocupado={procesando}>
            Continuar mi pago
          </Boton>
        </div>
      </>
    );
  } else if (vista === "rechazado") {
    cuerpo = (
      <>
        <h1>No pudimos procesar tu pago</h1>
        <p>
          Tu banco rechazó la tarjeta. Puedes intentarlo de nuevo o usar otro
          medio.
        </p>
        <p>
          <b>No se te cobró nada</b> y la sesión no se reservó.
        </p>
        <div className="fa-pagar-acciones">
          <Boton onClick={pagar} ocupado={procesando}>
            Reintentar
          </Boton>
          <Boton variante="secundario" onClick={() => setPaso(2)}>
            Usar otro medio
          </Boton>
        </div>
      </>
    );
  } else if (vista === "perdido") {
    cuerpo = (
      <>
        <h1>Este horario ya no está</h1>
        <p>
          Tu pago quedó protegido. Elige otro horario: no se te cobra de nuevo.
        </p>
        <div className="fa-pagar-acciones">
          <Boton onClick={onElegirOtro}>Elegir otro horario</Boton>
        </div>
      </>
    );
  } else if (vista === "confirmar") {
    cuerpo = (
      <>
        <h1>Tu pago quedó protegido</h1>
        <p>Confirma este horario. No se te cobra otra vez.</p>
        <div className="fa-pagar-acciones">
          <Boton onClick={onConfirmarHorario}>Confirmar este horario</Boton>
        </div>
      </>
    );
  } else if (vista === "listo") {
    cuerpo = (
      <>
        <h1>
          {alcance === "completo" && puedeCompleto
            ? "Módulo pagado y primera sesión agendada"
            : "Sesión agendada y pagada"}
        </h1>
        <p>Tu pago quedó retenido</p>
        <p>Se libera a tu profesional cuando confirmes la sesión.</p>
        <div className="fa-pagar-acciones">
          <Boton onClick={onVerSesion}>Ver mi sesión</Boton>
        </div>
      </>
    );
  } else if (paso === 1) {
    cuerpo = (
      <>
        <h1>Así cuidamos tu pago</h1>
        <p>
          Tu profesional lo recibe cuando confirmas la sesión, o si no
          respondes en 48 horas.
        </p>
        <ol className="fa-pagar-cuidado" aria-label="Cómo cuida tu pago">
          {CUIDADO.map(([nombre, detalle], indice) => (
            <li key={nombre} className="fa-pagar-paso">
              <b className="fa-pagar-numero">{indice + 1}</b>
              <span>
                <b>{nombre}</b>
                {detalle}
              </span>
            </li>
          ))}
        </ol>
        <p className="fa-pagar-nota">
          ¿Algo salió mal? Puedes reportarlo y tu pago queda congelado hasta
          que el equipo lo revise.
        </p>
        <Boton onClick={() => setPaso(2)}>Continuar</Boton>
      </>
    );
  } else if (paso === 2) {
    cuerpo = (
      <>
        <h1>¿Qué quieres pagar?</h1>
        <p>
          Cada sesión cuesta lo mismo en todos los módulos. Lo que ya pagaste
          conserva su precio y su moneda.
        </p>
        <div className="fa-pagar-monedas" role="group" aria-label="Moneda">
          {monedas.map((item) => (
            <button
              key={item.moneda}
              type="button"
              aria-pressed={item.moneda === monedaActiva}
              onClick={() => {
                setMoneda(item.moneda);
                if (item.moneda === "USDC") setAlcance("sesion");
              }}
            >
              {NOMBRE_MONEDA[item.moneda]}
            </button>
          ))}
        </div>
        <div role="group" aria-label="Qué quieres pagar" className="fa-pagar-opciones">
          <button
            type="button"
            className="fa-pagar-opcion"
            aria-pressed={alcance === "sesion"}
            onClick={() => setAlcance("sesion")}
          >
            <span>
              <b>Solo esta sesión</b>
              {precio ? formatear(precio) : "Por definir"}
              <span className="fa-pagar-nota">
                Pagas la siguiente cuando la agendes.
              </span>
            </span>
          </button>
          {puedeCompleto && precio && monedaActiva !== "USDC" && (
            <button
              type="button"
              className="fa-pagar-opcion"
              aria-pressed={alcance === "completo"}
              onClick={() => {
                setAlcance("completo");
                if (moneda === "USDC") {
                  const otra = precios.find((item) => item.moneda !== "USDC");
                  if (otra) setMoneda(otra.moneda);
                }
              }}
            >
              <span>
                <b>Módulo completo · {sesiones} sesiones</b>
                {formatear(
                  totalDe({ precio, sesiones, alcance: "completo" }),
                )}
                <span className="fa-pagar-nota">
                  Pagas una sola vez. Se libera una parte por cada sesión que
                  completas.
                </span>
              </span>
            </button>
          )}
        </div>
        {monedaActiva === "USDC" ? (
          <Boton onClick={pagar} ocupado={procesando} disabled={!monto}>
            Pagar {monto ? formatear(monto) : ""}
          </Boton>
        ) : (
          <Boton onClick={() => setPaso(3)}>Elegir cómo pagar</Boton>
        )}
      </>
    );
  } else {
    cuerpo = (
      <>
        <h1>¿Cómo quieres pagar?</h1>
        <p>Los costos de la transacción los cubre Full Stack Human.</p>
        <div role="group" aria-label="Medio de pago" className="fa-pagar-medios">
          {medios.map((item) => (
            <button
              key={item.id}
              type="button"
              className="fa-pagar-medio"
              aria-pressed={item.id === medio}
              onClick={() => setMedio(item.id)}
            >
              <span>
                <b>{item.nombre}</b>
                {item.id === "saldo" && saldo
                  ? `Disponible: ${formatear(saldo)}`
                  : item.detalle}
              </span>
            </button>
          ))}
        </div>
        {procesando && (
          <p role="status">
            Protegiendo tu pago… No cierres esta ventana. Tarda unos segundos.
          </p>
        )}
        <div className="fa-pagar-acciones">
          {medio === "saldo" && faltan ? (
            <Boton onClick={onRecargar}>Recargar</Boton>
          ) : (
            <Boton onClick={pagar} ocupado={procesando} disabled={!monto}>
              Pagar {monto ? formatear(monto) : ""}
            </Boton>
          )}
        </div>
      </>
    );
  }

  return (
    <main className="fa-main">
      <TopBar
        title={titulo}
        onBack={procesando ? undefined : onBack}
      />
      <div className="fa-pagar">
        {vista === "pausa" ? (
          cuerpo
        ) : (
          <div className="fa-pagar-cuerpo">
            {resumen}
            <div>
              <ol className="fa-pagar-pasos" aria-label="Pasos del pago">
                {PASOS.map((nombre, indice) => (
                  <li
                    key={nombre}
                    aria-current={
                      vista === "pasos" && paso === indice + 1
                        ? "step"
                        : undefined
                    }
                  >
                    {indice + 1}. {nombre}
                  </li>
                ))}
              </ol>
              {tiempo}
              {faltan && saldo && monto && (
                <p role="status" aria-label="Saldo insuficiente">
                  Tienes <b>{formatear(saldo)}</b> y el total es{" "}
                  <b>{formatear(monto)}</b>. Te faltan <b>{formatear(faltan)}</b>
                  : puedes recargar solo eso.
                </p>
              )}
              {vista === "pasos" && paso === 1 && faltan && (
                <div className="fa-pagar-acciones">
                  <Boton variante="secundario" onClick={onRecargar}>
                    Recargar
                  </Boton>
                </div>
              )}
              {cuerpo}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

export function Recarga({
  faltan,
  onBack,
  onConfirmar,
}: {
  faltan: Monto | null;
  onBack: () => void;
  onConfirmar: () => void;
}) {
  return (
    <main className="fa-main">
      <TopBar title="Recarga tu saldo" onBack={onBack} />
      <div className="fa-pagar">
        <h1>Recarga la diferencia</h1>
        <p>
          {faltan
            ? `El proveedor suma ${formatear(faltan)} a tu saldo.`
            : "Tu saldo ya cubre este pago."}{" "}
          Aquí no escribimos ni guardamos datos de tarjeta.
        </p>
        <div className="fa-pagar-acciones">
          {faltan && <Boton onClick={onConfirmar}>Recargar {formatear(faltan)}</Boton>}
          <Boton variante="secundario" onClick={onBack}>
            Volver al pago
          </Boton>
        </div>
      </div>
    </main>
  );
}
