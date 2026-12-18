import { useId, useState } from "react";
import { formatear } from "../../dominio/pagos";
import type { PropsPagina } from "../../panel/Marco";
import { useDatos } from "../../panel/usarDatos";
import { Cargando, ErrorConReintento, Filtros } from "../../ui";
import "./metricas.css";

type Moneda = "BOB" | "ARS" | "USDC";
type Rango = "todo" | "mes" | "siete" | "personalizado";

interface Dinero {
  protegido: number;
  liberado: number;
}

interface Cifras {
  profesionales: number;
  sesiones: number;
  registrados: number;
  checkCompleto: number;
  inscritos: number;
  tomandoModulos: number;
  dinero: Record<Moneda, Dinero>;
  faltas: number;
  modulosAbandonados: number;
  certificados: number;
}

const RANGOS: { valor: Rango; texto: string }[] = [
  { valor: "todo", texto: "Todo" },
  { valor: "mes", texto: "Este mes" },
  { valor: "siete", texto: "7 días" },
  { valor: "personalizado", texto: "Personalizado" },
];

const TARJETAS: {
  clave: keyof Omit<Cifras, "dinero">;
  titulo: string;
  detalle: string;
}[] = [
  {
    clave: "profesionales",
    titulo: "Profesionales activas",
    detalle: "Sin contar invitadas ni dadas de baja",
  },
  {
    clave: "sesiones",
    titulo: "Sesiones dadas",
    detalle: "Iniciadas y pagadas. Sin faltas ni no iniciadas",
  },
  {
    clave: "registrados",
    titulo: "Builders registrados",
    detalle: "Entraron a la app. Sin contar al equipo",
  },
  {
    clave: "checkCompleto",
    titulo: "Terminaron el check",
    detalle: "Human Stack Check completo",
  },
  {
    clave: "inscritos",
    titulo: "Builders inscritos",
    detalle: "Pagaron al menos una sesión",
  },
  {
    clave: "tomandoModulos",
    titulo: "Tomando un módulo",
    detalle: "Con un módulo en curso",
  },
  { clave: "faltas", titulo: "Faltas de builders", detalle: "" },
  { clave: "modulosAbandonados", titulo: "Módulos abandonados", detalle: "" },
  { clave: "certificados", titulo: "Certificados emitidos", detalle: "" },
];

const MONEDAS: { moneda: Moneda; titulo: string }[] = [
  { moneda: "BOB", titulo: "Bolivianos (Bs)" },
  { moneda: "ARS", titulo: "Pesos argentinos (ARS)" },
  { moneda: "USDC", titulo: "USDC" },
];

function diaEnBolivia(fecha: Date) {
  const partes = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/La_Paz",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(fecha);
  const leer = (tipo: string) => partes.find((p) => p.type === tipo)!.value;
  return `${leer("year")}-${leer("month")}-${leer("day")}`;
}

function sumarDias(dia: string, dias: number) {
  const [anio, mes, diaMes] = dia.split("-").map(Number);
  const fecha = new Date(Date.UTC(anio, mes - 1, diaMes + dias));
  const mesNuevo = String(fecha.getUTCMonth() + 1).padStart(2, "0");
  const diaNuevo = String(fecha.getUTCDate()).padStart(2, "0");
  return `${fecha.getUTCFullYear()}-${mesNuevo}-${diaNuevo}`;
}

function rutaDe(rango: Rango, desde: string, hasta: string, hoy: string) {
  const params = new URLSearchParams();
  if (rango === "mes") {
    params.set("desde", `${hoy.slice(0, 7)}-01`);
    params.set("hasta", hoy);
  } else if (rango === "siete") {
    params.set("desde", sumarDias(hoy, -6));
    params.set("hasta", hoy);
  } else if (rango === "personalizado") {
    if (desde) params.set("desde", desde);
    if (hasta) params.set("hasta", hasta);
  }
  const consulta = params.toString();
  return consulta ? `/api/admin/metricas?${consulta}` : "/api/admin/metricas";
}

function Tarjeta({
  titulo,
  cifra,
  detalle,
}: {
  titulo: string;
  cifra: string;
  detalle?: string;
}) {
  const id = useId();
  return (
    <article className="ad-metricas-tarjeta" aria-labelledby={id}>
      <h3 id={id}>{titulo}</h3>
      <p className="ad-metricas-cifra">{cifra}</p>
      {detalle ? <p className="ad-metricas-detalle">{detalle}</p> : null}
    </article>
  );
}

function MonedaVista({
  titulo,
  protegido,
  liberado,
}: {
  titulo: string;
  protegido: string;
  liberado: string;
}) {
  const id = useId();
  return (
    <article className="ad-metricas-tarjeta ad-metricas-moneda" aria-labelledby={id}>
      <h3 id={id}>{titulo}</h3>
      <dl>
        <div>
          <dt>Protegido</dt>
          <dd>{protegido}</dd>
        </div>
        <div>
          <dt>Liberado</dt>
          <dd>{liberado}</dd>
        </div>
      </dl>
    </article>
  );
}

export default function Metricas({ pedir }: PropsPagina) {
  const [rango, setRango] = useState<Rango>("todo");
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const hoy = diaEnBolivia(new Date());
  const datos = useDatos<Cifras>(pedir, rutaDe(rango, desde, hasta, hoy));

  return (
    <div className="ad-metricas">
      <div className="ad-metricas-cabecera">
        <h2>Métricas</h2>
        <Filtros
          etiqueta="Rango de fechas"
          opciones={RANGOS}
          valor={rango}
          onCambiar={setRango}
        />
      </div>
      <p id="ad-metricas-zona" className="ad-metricas-nota">
        Hora de Bolivia. Las fechas cambian las sesiones, los pagos y las faltas.
      </p>
      {rango === "personalizado" && (
        <div className="ad-metricas-fechas">
          <label className="ad-metricas-fecha">
            Desde
            <input
              type="date"
              value={desde}
              aria-describedby="ad-metricas-zona"
              onChange={(evento) => setDesde(evento.target.value)}
            />
          </label>
          <label className="ad-metricas-fecha">
            Hasta
            <input
              type="date"
              value={hasta}
              aria-describedby="ad-metricas-zona"
              onChange={(evento) => setHasta(evento.target.value)}
            />
          </label>
        </div>
      )}

      {datos.estado === "cargando" && <Cargando />}
      {datos.estado === "error" && (
        <ErrorConReintento
          mensaje={datos.mensaje}
          onReintentar={datos.recargar}
          reintentando={datos.recargando}
        />
      )}
      {datos.estado === "listo" && (
        <>
          <ul className="ad-metricas-kpis">
            {TARJETAS.map((tarjeta) => (
              <li key={tarjeta.clave}>
                <Tarjeta
                  titulo={tarjeta.titulo}
                  cifra={String(datos.datos[tarjeta.clave])}
                  detalle={tarjeta.detalle}
                />
              </li>
            ))}
          </ul>
          <section className="ad-metricas-dinero" aria-labelledby="ad-metricas-dinero">
            <h3 id="ad-metricas-dinero">Dinero, por moneda</h3>
            <p className="ad-metricas-nota">
              Las monedas nunca se suman entre sí.
            </p>
            <ul className="ad-metricas-monedas">
              {MONEDAS.map((item) => (
                <li key={item.moneda}>
                  <MonedaVista
                    titulo={item.titulo}
                    protegido={formatear({
                      centavos: datos.datos.dinero[item.moneda].protegido,
                      moneda: item.moneda,
                    })}
                    liberado={formatear({
                      centavos: datos.datos.dinero[item.moneda].liberado,
                      moneda: item.moneda,
                    })}
                  />
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
