import { useState, type KeyboardEvent } from "react";
import { slotColor, type Slot, type SlotColor } from "../../dapp/agenda";
import { desdeZona, enZona } from "../../dominio/horarios";
import type { PropsPagina } from "../../panel/Marco";
import { ErrorDePeticion, useDatos } from "../../panel/usarDatos";
import {
  Aviso,
  Boton,
  Cargando,
  ErrorConReintento,
  EstadoSesion,
  type EstadoDeSesion,
} from "../../ui";
import "./calendario.css";

interface SesionDeCasilla {
  id: string;
  iniciaEn: string;
  minutos: number;
  estado: string;
  iniciadaEn: string | null;
  confirmadaEn: string | null;
}

interface Casilla {
  iniciaEn: string;
  dia: string;
  hora: string;
  abierta: boolean;
  pasada: boolean;
  sesion: SesionDeCasilla | null;
}

interface CalendarioDatos {
  zona: string;
  ahora: string;
  lunes: string;
  dias: string[];
  horas: string[];
  anterior: string | null;
  siguiente: string;
  casillas: Casilla[];
}

const DIAS = [
  "lunes",
  "martes",
  "miércoles",
  "jueves",
  "viernes",
  "sábado",
  "domingo",
] as const;

const MESES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
] as const;

const TEXTOS: Record<SlotColor, string> = {
  vacia: "cerrada",
  celeste: "disponible",
  amarillo: "programada",
  naranja: "iniciada",
  verde: "confirmada",
  rojo: "no realizada",
};

const SIMBOLOS: Record<SlotColor, string> = {
  vacia: "",
  celeste: "○",
  amarillo: "●",
  naranja: "▶",
  verde: "✓",
  rojo: "✕",
};

const LEYENDA: readonly EstadoDeSesion[] = [
  "disponible",
  "programada",
  "iniciada",
  "confirmada",
  "no-realizada",
];

const VACIA =
  "Todavía no abriste horarios para esta semana. Toca las casillas en las que puedes atender.";
const AYUDA =
  "Toca una casilla vacía y se pone celeste. Tócala otra vez y se cierra. Los cambios se guardan solos.";

function conMayuscula(texto: string) {
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function nombreDia(dia: string, zona: string) {
  const { diaSemana } = enZona(desdeZona(dia, "12:00", zona), zona);
  const mes = Number(dia.slice(5, 7));
  const numero = Number(dia.slice(8));
  return `${DIAS[diaSemana - 1]} ${numero} de ${MESES[mes - 1]}`;
}

function tituloSemana(lunes: string) {
  return `Semana del lunes ${Number(lunes.slice(8))} de ${MESES[Number(lunes.slice(5, 7)) - 1]}`;
}

function tituloDia(dia: string, zona: string, hoy: string) {
  const { diaSemana } = enZona(desdeZona(dia, "12:00", zona), zona);
  const texto = `${conMayuscula(DIAS[diaSemana - 1])} ${Number(dia.slice(8))}`;
  return dia === hoy ? `${texto} · hoy` : texto;
}

function aSlot(casilla: Casilla, abierta: boolean): Slot {
  const sesion = casilla.sesion;
  if (!sesion || sesion.estado === "retenida") {
    return { startsAt: casilla.iniciaEn, available: abierta };
  }
  return {
    startsAt: sesion.iniciaEn,
    available: true,
    studentId: sesion.id,
    startedAt: sesion.iniciadaEn ?? undefined,
    completedAt:
      sesion.estado === "confirmada"
        ? (sesion.confirmadaEn ?? sesion.iniciaEn)
        : undefined,
    studentAbsent: sesion.estado === "falta" ? true : undefined,
  };
}

/** Pantalla de horarios: la profesional abre y cierra casillas de una hora. */
export default function Calendario({ pedir }: PropsPagina) {
  const [semana, setSemana] = useState<string | null>(null);
  const [optimista, setOptimista] = useState<Record<string, boolean>>({});
  const [aviso, setAviso] = useState<{
    tono: "ok" | "error";
    texto: string;
  } | null>(null);
  const [guardando, setGuardando] = useState<string | null>(null);
  const ruta =
    semana === null
      ? "/api/profesional/calendario"
      : `/api/profesional/calendario?semana=${semana}`;
  const datos = useDatos<CalendarioDatos>(pedir, ruta);

  if (datos.estado === "cargando") return <Cargando texto="Cargando tu semana…" />;
  if (datos.estado === "error") {
    return (
      <ErrorConReintento mensaje={datos.mensaje} onReintentar={datos.recargar} />
    );
  }

  const calendario = datos.datos;
  const hoy = enZona(new Date(calendario.ahora), calendario.zona).dia;
  const ahora = new Date(calendario.ahora);
  const porClave = new Map(
    calendario.casillas.map((casilla) => [`${casilla.dia}|${casilla.hora}`, casilla]),
  );
  const alguna =
    calendario.casillas.some((casilla) => {
      const abierta = optimista[casilla.iniciaEn] ?? casilla.abierta;
      return abierta || casilla.sesion !== null;
    });

  function mover(dia: string | null) {
    if (!dia) return;
    setSemana(dia);
    setOptimista({});
    setAviso(null);
  }

  async function alternar(casilla: Casilla) {
    if (casilla.pasada || casilla.sesion || guardando === casilla.iniciaEn) return;
    const abierta = !(optimista[casilla.iniciaEn] ?? casilla.abierta);
    setOptimista((previo) => ({ ...previo, [casilla.iniciaEn]: abierta }));
    setAviso(null);
    setGuardando(casilla.iniciaEn);
    const cuando = `${nombreDia(casilla.dia, calendario.zona)} a las ${casilla.hora}`;
    try {
      await pedir("/api/profesional/casillas", {
        metodo: "PUT",
        cuerpo: { iniciaEn: casilla.iniciaEn, abierta },
      });
      setAviso({
        tono: "ok",
        texto: `${abierta ? "Abriste" : "Cerraste"} el ${cuando}. Guardado.`,
      });
    } catch (error) {
      setOptimista((previo) => {
        const siguiente = { ...previo };
        delete siguiente[casilla.iniciaEn];
        return siguiente;
      });
      setAviso({
        tono: "error",
        texto:
          error instanceof ErrorDePeticion
            ? error.message
            : "No se guardó el cambio. La casilla volvió a como estaba.",
      });
    } finally {
      setGuardando(null);
    }
  }

  function alTeclar(
    evento: KeyboardEvent<HTMLButtonElement>,
    indice: number,
    total: number,
  ) {
    const columnas = calendario.dias.length;
    const delta =
      evento.key === "ArrowRight"
        ? 1
        : evento.key === "ArrowLeft"
          ? -1
          : evento.key === "ArrowDown"
            ? columnas
            : evento.key === "ArrowUp"
              ? -columnas
              : 0;
    if (delta === 0) return;
    const destino = indice + delta;
    if (destino < 0 || destino >= total) return;
    evento.preventDefault();
    const casillas = evento.currentTarget
      .closest("[role=grid]")
      ?.querySelectorAll<HTMLButtonElement>("button");
    casillas?.[destino]?.focus();
  }

  // La grilla recorre por hora, no por día: el índice del teclado sigue ese orden.
  const enOrden: Casilla[] = [];
  for (const hora of calendario.horas) {
    for (const dia of calendario.dias) {
      const casilla = porClave.get(`${dia}|${hora}`);
      if (casilla) enOrden.push(casilla);
    }
  }

  return (
    <section className="prof-cal">
      <div className="prof-cal-navegar">
        <h2 id="prof-cal-semana">{tituloSemana(calendario.lunes)}</h2>
        <div className="prof-cal-botones">
          <Boton
            variante="secundario"
            compacto
            disabled={calendario.anterior === null}
            onClick={() => mover(calendario.anterior)}
          >
            Semana anterior
          </Boton>
          <Boton
            variante="secundario"
            compacto
            onClick={() => mover(calendario.siguiente)}
          >
            Semana siguiente
          </Boton>
        </div>
      </div>

      {aviso && <Aviso tono={aviso.tono}>{aviso.texto}</Aviso>}
      <p className="prof-cal-ayuda">{alguna ? AYUDA : VACIA}</p>
      <ul className="prof-cal-leyenda" aria-label="Estados del calendario">
        {LEYENDA.map((estado) => (
          <li key={estado}>
            <EstadoSesion estado={estado} />
          </li>
        ))}
      </ul>

      <div
        className="prof-cal-grilla"
        role="grid"
        aria-labelledby="prof-cal-semana"
      >
        <div role="row">
          <div role="columnheader">Hora</div>
          {calendario.dias.map((dia) => (
            <div role="columnheader" key={dia}>
              {tituloDia(dia, calendario.zona, hoy)}
            </div>
          ))}
        </div>
        {calendario.horas.map((hora) => (
          <div role="row" key={hora}>
            <div role="rowheader">{hora}</div>
            {calendario.dias.map((dia) => {
              const casilla = porClave.get(`${dia}|${hora}`);
              if (!casilla) return <div role="gridcell" key={dia} />;
              const abierta = optimista[casilla.iniciaEn] ?? casilla.abierta;
              const color = slotColor(aSlot(casilla, abierta), ahora);
              const bloqueada = casilla.pasada || casilla.sesion !== null;
              const estado =
                casilla.pasada && color === "vacia"
                  ? "ya pasó"
                  : casilla.sesion?.estado === "retenida"
                    ? "en reserva"
                    : TEXTOS[color];
              const indice = enOrden.indexOf(casilla);
              return (
                <div role="gridcell" key={dia}>
                  <button
                    type="button"
                    className={`prof-cal-casilla prof-cal-casilla--${color}`}
                    aria-label={`${nombreDia(casilla.dia, calendario.zona)}, ${casilla.hora}: ${estado}`}
                    aria-disabled={bloqueada || undefined}
                    onClick={() => void alternar(casilla)}
                    onKeyDown={(evento) =>
                      alTeclar(evento, indice, enOrden.length)
                    }
                  >
                    {SIMBOLOS[color] && (
                      <span className="prof-cal-simbolo" aria-hidden="true">
                        {SIMBOLOS[color]}
                      </span>
                    )}
                    <span className="prof-cal-palabra" aria-hidden="true">
                      {conMayuscula(estado)}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </section>
  );
}
