import type { MouseEvent } from "react";
import { fechaLarga } from "../../dominio/avisos";
import { formatear } from "../../dominio/pagos";
import type { PropsPagina } from "../../panel/Marco";
import { useDatos } from "../../panel/usarDatos";
import { BotonEnlace, Cargando, ErrorConReintento, Vacio } from "../../ui";
import "./cobros.css";

type EstadoCobro = "disponible" | "por_liberar" | "congelado";

interface Movimiento {
  id: string;
  titulo: string;
  fecha: string | null;
  numero: number;
  total: number;
  estado: EstadoCobro;
  centavos: number;
}

interface Cobros {
  moneda: "BOB";
  disponible: number;
  porLiberar: number;
  congelado: number;
  montoPorSesion: number | null;
  zona: string;
  movimientos: Movimiento[];
}

const ETIQUETA: Record<EstadoCobro, string> = {
  disponible: "Disponible",
  por_liberar: "Por liberar",
  congelado: "Congelado",
};

const bs = (centavos: number) => formatear({ centavos, moneda: "BOB" });

function fechaVisible(iso: string, zona: string) {
  const texto = fechaLarga(new Date(iso), zona).replace(/,.*$/, "");
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function detalle(movimiento: Movimiento, zona: string) {
  const cuando = movimiento.fecha
    ? fechaVisible(movimiento.fecha, zona)
    : "Por definir";
  return `${cuando} · Sesión ${movimiento.numero} de ${movimiento.total}`;
}

function irAlCalendario(
  evento: MouseEvent<HTMLAnchorElement>,
  ir: (camino: string) => void,
) {
  if (
    evento.metaKey ||
    evento.ctrlKey ||
    evento.shiftKey ||
    evento.altKey ||
    evento.button !== 0
  ) {
    return;
  }
  evento.preventDefault();
  ir("calendario");
}

function Vista({
  cobros,
  ir,
}: {
  cobros: Cobros;
  ir: (camino: string) => void;
}) {
  const monto =
    cobros.montoPorSesion === null ? "Por definir" : bs(cobros.montoPorSesion);
  return (
    <div className="prof-cobros">
      <div className="prof-cobros-saldos">
        <section className="prof-cobros-saldo">
          <h2>Saldo disponible</h2>
          <p className="prof-cobros-cifra">{bs(cobros.disponible)}</p>
          <p>
            Recibes {monto} por cada sesión pagada, sin importar en qué moneda
            pagó el builder.
          </p>
        </section>
        <section className="prof-cobros-saldo">
          <h2>Por liberar</h2>
          <p className="prof-cobros-cifra">{bs(cobros.porLiberar)}</p>
          <p>
            Pasa a tu saldo cuando el builder confirma la sesión o si no
            responde en 48 horas.
          </p>
        </section>
        <section className="prof-cobros-saldo">
          <h2>Congelado</h2>
          <p className="prof-cobros-cifra">{bs(cobros.congelado)}</p>
          <p>Con un reporte abierto.</p>
        </section>
      </div>
      {cobros.movimientos.length === 0 ? (
        <Vacio
          titulo="Aún no tienes saldo"
          emocion="espera"
          accion={
            <BotonEnlace
              href="/profesional/calendario"
              variante="secundario"
              onClick={(evento) => irAlCalendario(evento, ir)}
            >
              Poner mis horarios
            </BotonEnlace>
          }
        >
          Cuando se libere el pago de tu primera sesión, aparece aquí.
        </Vacio>
      ) : (
        <section className="prof-cobros-lista" aria-labelledby="cobros-movs">
          <h2 id="cobros-movs">Movimientos</h2>
          <ul>
            {cobros.movimientos.map((movimiento) => (
              <li key={movimiento.id}>
                <div className="prof-cobros-mov-texto">
                  <p className="prof-cobros-mov-titulo">{movimiento.titulo}</p>
                  <p>{detalle(movimiento, cobros.zona)}</p>
                </div>
                <span
                  className={`prof-cobros-estado prof-cobros-estado--${movimiento.estado}`}
                >
                  {ETIQUETA[movimiento.estado]}
                </span>
                <p className="prof-cobros-mov-monto">{bs(movimiento.centavos)}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** Mis cobros: disponible, por liberar y congelado. Sin retiro. */
export default function Cobros({ pedir, ir }: PropsPagina) {
  const datos = useDatos<Cobros>(pedir, "/api/profesional/cobros");
  if (datos.estado === "cargando") return <Cargando texto="Cargando tus cobros…" />;
  if (datos.estado === "error") {
    return (
      <ErrorConReintento
        mensaje={datos.mensaje}
        onReintentar={datos.recargar}
        reintentando={datos.recargando}
      />
    );
  }
  return <Vista cobros={datos.datos} ir={ir} />;
}
