import { useState } from "react";
import { Download } from "lucide-react";
import type { Alcance, EstadoPago, Moneda } from "../../dominio/pagos";
import {
  Boton,
  Cargando,
  Carita,
  type Emocion,
  ErrorConReintento,
  Filtros,
  Tarjeta,
  Vacio,
} from "../../ui";
import { formatDay, formatTime } from "../scheduling";
import { TopBar } from "../ui";
import "../estilos/calendario.css";

/**
 * Monto tal como se pagó. Las monedas son las de `dominio/pagos`; los pagos
 * de la versión de prueba del navegador quedaron en dólares.
 */
export interface MontoPagado {
  centavos: number;
  moneda: Moneda | "USD";
}

/** Lo que pasó con la parte de una sesión. */
export interface ParteDelPago {
  sesion: number;
  estado: "protegida" | "liberada" | "devuelta";
  monto: MontoPagado;
}

/** Un pago del builder, listo para mostrar. */
export interface PagoVista {
  id: string;
  /** «Sesión 3 de 5 · Regulación de metas» o «Módulo completo · …» */
  titulo: string;
  alcance: Alcance;
  estado: EstadoPago;
  total: MontoPagado;
  pagadoEn: Date;
  /** La sesión que paga. null en un módulo completo. */
  iniciaEn: Date | null;
  profesional: string;
  /** «tarjeta», «transferencia». null si no se sabe. */
  medio: string | null;
  /** Una por sesión que cubre, en orden. */
  partes: readonly ParteDelPago[];
  /** La sesión que paga, para abrirla. */
  sesionId?: string;
  moduloId?: string;
  /** La profesional inició la sesión y falta que el builder la confirme. */
  faltaConfirmar?: boolean;
}

export type DestinoPago = "sesion" | "caso" | "agendar" | "modulo";

const SIMBOLO: Record<MontoPagado["moneda"], string> = {
  BOB: "Bs",
  ARS: "ARS",
  USD: "US$",
  USDC: "USDC",
};

const numero = new Intl.NumberFormat("es-BO", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  useGrouping: true,
});

/** «150,00 Bs» */
function formatoMonto({ centavos, moneda }: MontoPagado) {
  return `${numero.format(centavos / 100)} ${SIMBOLO[moneda]}`;
}

/** Suma las partes de un mismo pago: todas tienen su moneda. */
function sumaPartes(
  partes: readonly ParteDelPago[],
  moneda: MontoPagado["moneda"],
) {
  return {
    centavos: partes.reduce((suma, parte) => suma + parte.monto.centavos, 0),
    moneda,
  };
}

/** «Sesión 1», «Sesiones 1 y 2», «Sesiones 3, 4 y 5» */
function textoSesiones(numeros: readonly number[]) {
  if (numeros.length === 1) return `Sesión ${numeros[0]}`;
  return `Sesiones ${numeros.slice(0, -1).join(", ")} y ${numeros.at(-1)}`;
}

const partesTexto = (n: number, cual: string) =>
  `${n} ${n === 1 ? "parte" : "partes"} ${cual}${n === 1 ? "" : "s"}`;

type Tono = "protegido" | "liberado" | "congelado" | "devuelto" | "creado";

const TONO: Record<EstadoPago, Tono> = {
  creado: "creado",
  protegido: "protegido",
  parcial: "protegido",
  congelado: "congelado",
  liberado: "liberado",
  devuelto: "devuelto",
};

const CHIP: Record<Tono, [string, string]> = {
  creado: ["○", "Sin completar"],
  protegido: ["●", "Protegido"],
  liberado: ["✓", "Liberado"],
  congelado: ["■", "Congelado"],
  devuelto: ["↩", "Devuelto"],
};

function EstadoDelPago({ estado }: { estado: EstadoPago }) {
  const tono = TONO[estado];
  const [simbolo, texto] = CHIP[tono];
  return (
    <span className={`fa-pago-estado fa-pago-estado--${tono}`}>
      <span aria-hidden="true">{simbolo}</span>
      <span>{texto}</span>
    </span>
  );
}

function cuando(pago: PagoVista, zona: string) {
  if (pago.iniciaEn)
    return `${formatDay(pago.iniciaEn, zona)}, ${formatTime(pago.iniciaEn, zona)}`;
  return `${pago.partes.length} sesiones · pagado el ${formatDay(pago.pagadoEn, zona)}`;
}

/** Sesiones de cada estado, sumando las partes de todos los pagos. */
function contar(pagos: readonly PagoVista[]) {
  const partes = pagos.flatMap((pago) =>
    pago.estado === "creado" ? [] : pago.partes,
  );
  return {
    protegidas: partes.filter((parte) => parte.estado === "protegida").length,
    liberadas: partes.filter((parte) => parte.estado === "liberada").length,
  };
}

type Filtro = "todos" | "protegidos" | "liberados";

const enFiltro: Record<Filtro, (pago: PagoVista) => boolean> = {
  todos: () => true,
  protegidos: (pago) => TONO[pago.estado] === "protegido",
  liberados: (pago) => pago.estado === "liberado",
};

const sesionesTexto = (n: number) => `${n} ${n === 1 ? "sesión" : "sesiones"}`;

export default function Payments({
  pagos,
  zona,
  cargando = false,
  error = null,
  onReintentar,
  onVolver,
  onAbrir,
  onModulos,
}: {
  pagos: readonly PagoVista[];
  /** Zona de quien mira. */
  zona: string;
  cargando?: boolean;
  error?: string | null;
  onReintentar?: () => void;
  onVolver: () => void;
  onAbrir: (pago: PagoVista, destino: DestinoPago) => void;
  onModulos: () => void;
}) {
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [abiertoId, setAbiertoId] = useState<string | null>(null);
  const abierto = pagos.find((pago) => pago.id === abiertoId) ?? null;

  if (abierto) {
    return (
      <Detalle
        pago={abierto}
        zona={zona}
        onVolver={() => setAbiertoId(null)}
        onAbrir={(destino) => onAbrir(abierto, destino)}
      />
    );
  }

  let contenido;
  if (cargando) {
    contenido = <Cargando texto="Cargando tus pagos…" />;
  } else if (error) {
    contenido = (
      <ErrorConReintento
        mensaje={error}
        onReintentar={() => onReintentar?.()}
      />
    );
  } else if (pagos.length === 0) {
    contenido = (
      <Vacio
        titulo="Todavía no tienes pagos"
        emocion="cuida"
        accion={<Boton onClick={onModulos}>Ver módulos</Boton>}
      >
        Puedes pagar por sesión o el módulo completo. Aquí verás cuánto pagaste
        y cuándo se liberó.
      </Vacio>
    );
  } else {
    const { protegidas, liberadas } = contar(pagos);
    const cuantos = (f: Filtro) => pagos.filter(enFiltro[f]).length;
    const visibles = pagos.filter(enFiltro[filtro]);
    contenido = (
      <>
        <div className="fa-pagos-resumen">
          <Tarjeta suave role="region" aria-label="Protegidos">
            <p className="fa-pagos-resumen-titulo">Protegidos</p>
            <p className="fa-pagos-resumen-n">{sesionesTexto(protegidas)}</p>
            <p className="fa-muted">Esperan tu confirmación.</p>
          </Tarjeta>
          <Tarjeta suave role="region" aria-label="Liberados">
            <p className="fa-pagos-resumen-titulo">Liberados</p>
            <p className="fa-pagos-resumen-n">{sesionesTexto(liberadas)}</p>
            <p className="fa-muted">Ya los recibió tu profesional.</p>
          </Tarjeta>
        </div>
        <Filtros
          etiqueta="Qué pagos ver"
          valor={filtro}
          onCambiar={setFiltro}
          opciones={[
            { valor: "todos", texto: `Todos (${cuantos("todos")})` },
            {
              valor: "protegidos",
              texto: `Protegidos (${cuantos("protegidos")})`,
            },
            {
              valor: "liberados",
              texto: `Liberados (${cuantos("liberados")})`,
            },
          ]}
        />
        <p className="fa-muted">
          {visibles.length} {visibles.length === 1 ? "pago" : "pagos"}
        </p>
        <ul className="fa-pagos-lista" aria-label="Tus pagos">
          {visibles.map((pago) => (
            <li key={pago.id}>
              <button
                type="button"
                className="fa-pagos-fila"
                onClick={() => setAbiertoId(pago.id)}
              >
                <span className="fa-pagos-fila-texto">
                  <span className="fa-pagos-fila-titulo">{pago.titulo}</span>
                  <span className="fa-muted">
                    {cuando(pago, zona)} · Con {pago.profesional}
                  </span>
                </span>
                <EstadoDelPago estado={pago.estado} />
                <span className="fa-pagos-monto">
                  {formatoMonto(pago.total)}
                </span>
                <span className="fa-pagos-ver" aria-hidden="true">
                  Ver
                </span>
              </button>
            </li>
          ))}
        </ul>
      </>
    );
  }

  return (
    <main className="fa-main fa-with-tabs fa-pagos">
      <TopBar onBack={onVolver} />
      <div className="fa-page">
        <header>
          <h1 className="fa-h1">Mis pagos</h1>
          <p className="fa-muted">
            Cada pago queda protegido hasta que confirmas tu sesión.
          </p>
        </header>
        {contenido}
      </div>
    </main>
  );
}

/* ---------- detalle ---------- */

interface Paso {
  titulo: string;
  texto: string;
  /** Qué tan avanzado está: lo lee el lector de pantalla. */
  avance: "Hecho" | "Ahora" | "Pendiente";
  tono: "hecho" | "ahora" | "alerta" | "pendiente";
}

function mensaje(pago: PagoVista): [string, string, Emocion] {
  if (pago.alcance === "completo" && TONO[pago.estado] === "protegido") {
    const hechas = pago.partes.filter((p) => p.estado === "liberada").length;
    const quedan = pago.partes.filter((p) => p.estado === "protegida").length;
    return [
      "Se libera una parte por cada sesión",
      `Completaste ${hechas} de ${pago.partes.length}. ${
        quedan === 1
          ? "La otra parte sigue protegida hasta que completes la sesión."
          : `Las otras ${quedan} partes siguen protegidas hasta que completes cada sesión.`
      }`,
      "cuida",
    ];
  }
  switch (TONO[pago.estado]) {
    case "creado":
      return [
        "Tu pago no se completó",
        "Todavía no se cobró nada. Abre tu sesión para terminar el pago.",
        "preocupada",
      ];
    case "protegido":
      return pago.faltaConfirmar
        ? [
            "Falta que confirmes tu sesión",
            "Tu profesional la inició. Si ya terminó y la confirmas, el pago se libera.",
            "espera",
          ]
        : [
            "Tu pago está protegido",
            "Tu profesional lo recibe cuando confirmas la sesión, o si no respondes en 48 horas.",
            "cuida",
          ];
    case "liberado":
      return [
        "Tu pago se liberó",
        "La sesión se completó y tu profesional recibió el pago.",
        "feliz",
      ];
    case "congelado":
      return [
        "Tu pago está congelado",
        "Nadie lo recibe hasta que el equipo revise tu caso. Te avisamos cuando haya una respuesta.",
        "espera",
      ];
    case "devuelto":
      return [
        "Te devolvimos el 100 %",
        "El equipo revisó tu caso y decidió devolverte el pago.",
        "feliz",
      ];
  }
}

function recorrido(pago: PagoVista): Paso[] {
  const pagaste: Paso = {
    titulo: "Pagaste",
    texto: pago.medio ? `Con ${pago.medio}` : formatoMonto(pago.total),
    avance: pago.estado === "creado" ? "Ahora" : "Hecho",
    tono: pago.estado === "creado" ? "ahora" : "hecho",
  };
  if (pago.alcance === "completo") {
    const de = (estado: ParteDelPago["estado"]) =>
      pago.partes.filter((parte) => parte.estado === estado);
    const liberadas = de("liberada");
    const protegidas = de("protegida");
    const devueltas = de("devuelta");
    const paso = (
      partes: ParteDelPago[],
      cual: string,
      avance: Paso["avance"],
      tono: Paso["tono"],
    ): Paso => ({
      titulo: partesTexto(partes.length, cual),
      texto: `${textoSesiones(partes.map((p) => p.sesion))} · ${formatoMonto(sumaPartes(partes, pago.total.moneda))}`,
      avance,
      tono,
    });
    const congelado = pago.estado === "congelado";
    return [
      pagaste,
      ...(liberadas.length
        ? [paso(liberadas, "liberada", "Hecho", "hecho")]
        : []),
      ...(devueltas.length
        ? [paso(devueltas, "devuelta", "Hecho", "hecho")]
        : []),
      ...(protegidas.length
        ? [
            paso(
              protegidas,
              congelado ? "congelada" : "protegida",
              "Ahora",
              congelado ? "alerta" : "ahora",
            ),
          ]
        : []),
    ];
  }
  const tono = TONO[pago.estado];
  const medio: Paso =
    tono === "congelado"
      ? {
          titulo: "Congelado",
          texto: "En revisión",
          avance: "Ahora",
          tono: "alerta",
        }
      : {
          titulo: "Protegido",
          texto:
            tono === "liberado" || tono === "devuelto"
              ? "Hasta cerrar la sesión"
              : "Nadie lo recibe todavía",
          avance:
            tono === "protegido"
              ? "Ahora"
              : tono === "creado"
                ? "Pendiente"
                : "Hecho",
          tono:
            tono === "protegido"
              ? "ahora"
              : tono === "creado"
                ? "pendiente"
                : "hecho",
        };
  const final: Paso =
    tono === "devuelto"
      ? {
          titulo: "Devuelto",
          texto: "A ti, el 100 %",
          avance: "Hecho",
          tono: "hecho",
        }
      : tono === "liberado"
        ? {
            titulo: "Liberado",
            texto: "A tu profesional",
            avance: "Hecho",
            tono: "hecho",
          }
        : {
            titulo: "Liberado",
            texto: "Al confirmar la sesión",
            avance: "Pendiente",
            tono: "pendiente",
          };
  return [pagaste, medio, final];
}

function accion(pago: PagoVista): [string, DestinoPago] | null {
  if (pago.estado === "congelado") return ["Ver mi caso", "caso"];
  if (pago.estado === "devuelto")
    return pago.moduloId ? ["Agendar de nuevo", "agendar"] : null;
  if (pago.alcance === "completo")
    return pago.moduloId ? ["Ver mi módulo", "modulo"] : null;
  if (!pago.sesionId) return null;
  if (pago.estado === "creado") return ["Completar el pago", "sesion"];
  if (pago.faltaConfirmar) return ["Revisar y confirmar", "sesion"];
  return ["Ver mi sesión", "sesion"];
}

function Detalle({
  pago,
  zona,
  onVolver,
  onAbrir,
}: {
  pago: PagoVista;
  zona: string;
  onVolver: () => void;
  onAbrir: (destino: DestinoPago) => void;
}) {
  const [titulo, texto, emocion] = mensaje(pago);
  const siguiente = accion(pago);
  return (
    <main className="fa-main fa-with-tabs fa-pagos fa-pagos-detalle">
      <div className="fa-topbar fa-pagos-sin-imprimir">
        <Boton variante="secundario" compacto onClick={onVolver}>
          <span aria-hidden="true">←</span> Mis pagos
        </Boton>
      </div>
      <div className="fa-page">
        <div className="fa-pagos-cabecera">
          <Carita emocion={emocion} ancho={140} decorativa />
          <div>
            <EstadoDelPago estado={pago.estado} />
            <h1 className="fa-h1">{titulo}</h1>
            <p className="fa-muted">{texto}</p>
          </div>
        </div>

        <ol className="fa-pagos-recorrido" aria-label="Recorrido del pago">
          {recorrido(pago).map((paso) => (
            <li
              key={paso.titulo}
              className={`fa-pagos-paso fa-pagos-paso--${paso.tono}`}
            >
              <span className="fa-pagos-paso-titulo">
                <span aria-hidden="true">
                  {paso.avance === "Hecho"
                    ? "✓ "
                    : paso.avance === "Ahora"
                      ? "● "
                      : "○ "}
                </span>
                <span className="fa-sr">{paso.avance}: </span>
                {paso.titulo}
              </span>
              <span>{paso.texto}</span>
            </li>
          ))}
        </ol>

        <Tarjeta role="region" aria-label="Resumen" className="fa-pagos-recibo">
          <h2 className="fa-pagos-recibo-titulo">Resumen</h2>
          <p className="fa-pagos-fila-titulo">{pago.titulo}</p>
          <p className="fa-muted">{cuando(pago, zona)}</p>
          <p className="fa-muted">Con {pago.profesional}</p>
          <p className="fa-pagos-total">
            <span>Total</span>
            <span>{formatoMonto(pago.total)}</span>
          </p>
          {pago.medio && <p className="fa-muted">Pagaste con {pago.medio}</p>}
          {pago.estado !== "creado" && (
            <p className="fa-xs fa-muted">
              Pagado el {formatDay(pago.pagadoEn, zona)}
            </p>
          )}
        </Tarjeta>

        <div className="fa-calendario-acciones fa-pagos-sin-imprimir">
          {siguiente && (
            <Boton onClick={() => onAbrir(siguiente[1])}>{siguiente[0]}</Boton>
          )}
          <Boton variante="secundario" onClick={() => window.print()}>
            <Download size={18} aria-hidden="true" /> Descargar comprobante
          </Boton>
        </div>
      </div>
    </main>
  );
}
