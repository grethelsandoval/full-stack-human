import { useEffect, useId, useState, type MouseEvent } from "react";
import { Calendar } from "lucide-react";
import { desdeZona, enZona } from "../../dominio/horarios";
import type { PropsPagina } from "../../panel/Marco";
import { useDatos } from "../../panel/usarDatos";
import {
  BotonEnlace,
  Cargando,
  ErrorConReintento,
  EstadoSesion,
  type EstadoDeSesion,
} from "../../ui";
import "./inicio.css";

/** La hora la pone el servidor. Este lapso solo vuelve a pedirla. */
const RELOJ_MS = 400;

interface SesionSemana {
  id: string;
  iniciaEn: string;
  estado: string;
  numero: number;
  total: number;
  modulo: string;
  builder: string;
  hora: string;
  horaAlumno: string;
}

interface DiaSemana {
  dia: string;
  sesiones: SesionSemana[];
}

interface Semana {
  zona: string;
  ahora: string;
  hoy: string;
  lunes: string;
  dias: DiaSemana[];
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

function useRelojServidor(estado: string, recargar: () => void) {
  useEffect(() => {
    if (estado !== "listo") return undefined;
    const id = window.setInterval(recargar, RELOJ_MS);
    return () => window.clearInterval(id);
  }, [estado, recargar]);
}

function chipDe(estado: string): EstadoDeSesion {
  switch (estado) {
    case "reservada":
      return "programada";
    case "iniciada":
      return "iniciada";
    case "confirmada":
      return "confirmada";
    case "sin_respuesta":
      return "sin-confirmar";
    default:
      return "no-realizada";
  }
}

function conMayuscula(texto: string) {
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function tituloDia(dia: string, zona: string, hoy: string) {
  const { diaSemana } = enZona(desdeZona(dia, "12:00", zona), zona);
  const nombre = DIAS[diaSemana - 1] ?? "día";
  const texto = `${conMayuscula(nombre)} ${Number(dia.slice(8))}`;
  return dia === hoy ? `${texto} · hoy` : texto;
}

function fechaDelDia(dia: string, zona: string) {
  const { diaSemana } = enZona(desdeZona(dia, "12:00", zona), zona);
  const mes = Number(dia.slice(5, 7));
  return `${DIAS[diaSemana - 1]} ${Number(dia.slice(8))} de ${MESES[mes - 1]}`;
}

function resumen(cantidad: number) {
  if (cantidad === 0) return "Esta semana no tienes sesiones.";
  if (cantidad === 1) return "1 sesión individual esta semana";
  return `${cantidad} sesiones individuales esta semana`;
}

function alIr(
  evento: MouseEvent<HTMLAnchorElement>,
  ir: (camino: string) => void,
  camino: string,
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
  ir(camino);
}

/** Semana apilada por día. Hoy empieza abierto; la hora sale del servidor. */
export default function Inicio({ pedir, ir }: PropsPagina) {
  const tituloId = useId();
  const datos = useDatos<Semana>(pedir, "/api/profesional/semana");
  useRelojServidor(datos.estado, datos.recargar);
  const [abiertos, setAbiertos] = useState<ReadonlySet<string> | null>(null);

  if (datos.estado === "cargando") return <Cargando texto="Cargando tu semana…" />;
  if (datos.estado === "error") {
    return (
      <ErrorConReintento mensaje={datos.mensaje} onReintentar={datos.recargar} />
    );
  }

  const semana = datos.datos;
  const abiertosAhora = abiertos ?? new Set([semana.hoy]);
  const total = semana.dias.reduce((suma, dia) => suma + dia.sesiones.length, 0);
  const hoyEnLaSemana = semana.dias.some((dia) => dia.dia === semana.hoy);
  const fechaHoy = hoyEnLaSemana
    ? conMayuscula(fechaDelDia(semana.hoy, semana.zona))
    : conMayuscula(fechaDelDia(semana.lunes, semana.zona));

  function alternar(dia: string) {
    setAbiertos((previo) => {
      const base = new Set(previo ?? [semana.hoy]);
      if (base.has(dia)) base.delete(dia);
      else base.add(dia);
      return base;
    });
  }

  return (
    <section className="prof-inicio" aria-labelledby={tituloId}>
      <div className="prof-inicio-cabeza">
        <div>
          <h2 id={tituloId}>Tu semana</h2>
          <p>
            {fechaHoy}
            {" · "}
            {resumen(total)}
          </p>
        </div>
        <BotonEnlace
          href="/profesional/calendario"
          variante="secundario"
          onClick={(evento) => alIr(evento, ir, "calendario")}
        >
          <Calendar aria-hidden="true" size={20} />
          Ver calendario
        </BotonEnlace>
      </div>
      <ol className="prof-inicio-dias">
        {semana.dias.map((dia) => {
          const titulo = tituloDia(dia.dia, semana.zona, semana.hoy);
          const abierto = abiertosAhora.has(dia.dia);
          const panelId = `${tituloId}-${dia.dia}`;
          return (
            <li key={dia.dia} data-hoy={dia.dia === semana.hoy ? "si" : "no"}>
              <h3>
                <button
                  type="button"
                  className="prof-inicio-dia"
                  aria-expanded={abierto}
                  aria-controls={panelId}
                  onClick={() => alternar(dia.dia)}
                >
                  {titulo}
                </button>
              </h3>
              <div id={panelId} hidden={!abierto}>
                {dia.sesiones.length === 0 ? (
                  <p>Este día no tienes sesiones.</p>
                ) : (
                  <ul>
                    {dia.sesiones.map((sesion) => (
                      <li key={sesion.id}>
                        <a
                          className="prof-inicio-sesion"
                          href={`/profesional/sesion/${sesion.id}`}
                          onClick={(evento) => alIr(evento, ir, `sesion/${sesion.id}`)}
                        >
                          <span>{titulo.replace(" · hoy", "")}</span>
                          <span>Tu hora {sesion.hora}</span>
                          <span>Hora del alumno {sesion.horaAlumno}</span>
                          <span>{sesion.builder}</span>
                          <span>{sesion.modulo}</span>
                          <span>
                            Sesión {sesion.numero} de {sesion.total}
                          </span>
                          <EstadoSesion estado={chipDe(sesion.estado)} />
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
