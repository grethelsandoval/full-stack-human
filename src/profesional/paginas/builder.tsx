import type { MouseEvent } from "react";
import type { PropsPagina } from "../../panel/Marco";
import { useDatos } from "../../panel/usarDatos";
import { Carita, Cargando, ErrorConReintento } from "../../ui";
import "./builder.css";

interface ModuloActual {
  nombre: string;
  completadas: number;
  total: number;
}

interface ModuloPasado {
  nombre: string;
  detalle: string;
  estado: "completado" | "abandonado" | "sin_completar";
}

interface Ficha {
  nombre: string | null;
  profesion: string | null;
  edad: number | null;
  moduloActual: ModuloActual | null;
  modulosPasados: ModuloPasado[];
  sitioPacientes: string | null;
}

const ETIQUETA: Record<ModuloPasado["estado"], string> = {
  completado: "Completado",
  abandonado: "Abandonado",
  sin_completar: "Sin completar",
};

function inicialDe(nombre: string | null) {
  const letra = nombre?.trim().match(/\p{L}/u)?.[0];
  return (letra ?? "?").toUpperCase();
}

function dato(valor: string | null) {
  return valor && valor.trim() !== "" ? valor : "Sin completar";
}

function volver(
  evento: MouseEvent<HTMLAnchorElement>,
  ir: (camino: string) => void,
) {
  if (evento.metaKey || evento.ctrlKey || evento.shiftKey || evento.button) {
    return;
  }
  evento.preventDefault();
  ir("calendario");
}

function Puntos({ modulo }: { modulo: ModuloActual }) {
  if (modulo.total < 1) return <p>Sin completar</p>;
  return (
    <>
      <ol className="prof-builder-puntos" aria-label="Sesiones del módulo">
        {Array.from({ length: modulo.total }, (_, indice) => {
          const numero = indice + 1;
          const hecha = indice < modulo.completadas;
          return (
            <li
              key={numero}
              data-hecha={hecha ? "si" : "no"}
              aria-label={`Sesión ${numero}, ${hecha ? "completada" : "pendiente"}`}
            >
              <span aria-hidden="true">{numero}</span>
            </li>
          );
        })}
      </ol>
      <p>
        {modulo.completadas} de {modulo.total} sesiones completadas
      </p>
    </>
  );
}

function FichaVista({
  ficha,
  ir,
}: {
  ficha: Ficha;
  ir: (camino: string) => void;
}) {
  const nombre = dato(ficha.nombre);
  return (
    <div className="prof-builder">
      <a
        className="prof-builder-volver"
        href="/profesional/calendario"
        onClick={(evento) => volver(evento, ir)}
      >
        <span aria-hidden="true">← </span>
        Volver al calendario
      </a>
      <div className="prof-builder-cuerpo">
        <div className="prof-builder-principal">
          <section className="prof-builder-ficha" aria-label="Datos del builder">
            <div className="prof-builder-persona">
              <span className="prof-builder-inicial" aria-hidden="true">
                {inicialDe(ficha.nombre)}
              </span>
              <div>
                <h2>{nombre}</h2>
                <p>Builder</p>
              </div>
            </div>
            <dl>
              <div>
                <dt>Profesión</dt>
                <dd>{dato(ficha.profesion)}</dd>
              </div>
              <div>
                <dt>Edad</dt>
                <dd>
                  {ficha.edad === null ? "Sin completar" : `${ficha.edad} años`}
                </dd>
              </div>
            </dl>
          </section>
          <section className="prof-builder-bloque" aria-label="Módulo actual">
            <p className="prof-builder-ceja">Módulo actual</p>
            {ficha.moduloActual ? (
              <>
                <h3>{ficha.moduloActual.nombre}</h3>
                <Puntos modulo={ficha.moduloActual} />
              </>
            ) : (
              <p>Sin completar</p>
            )}
          </section>
          <section className="prof-builder-bloque" aria-label="Módulos pasados">
            <p className="prof-builder-ceja">Módulos pasados</p>
            {ficha.modulosPasados.length === 0 ? (
              <p>Ninguno todavía.</p>
            ) : (
              <ul aria-label="Módulos pasados">
                {ficha.modulosPasados.map((modulo) => (
                  <li key={`${modulo.estado}:${modulo.nombre}:${modulo.detalle}`}>
                    <p className="prof-builder-nombre">{modulo.nombre}</p>
                    <p className="prof-builder-detalle">{modulo.detalle}</p>
                    <span
                      className={`prof-builder-estado prof-builder-estado--${modulo.estado}`}
                    >
                      {ETIQUETA[modulo.estado]}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
        <aside className="prof-builder-nota" role="note">
          <Carita emocion="acompanada" ancho={160} />
          <p>
            Aquí solo ves lo necesario para acompañarle. Su check, sus pruebas
            y tus notas están en el{" "}
            {ficha.sitioPacientes ? (
              <a href={ficha.sitioPacientes}>sitio de pacientes</a>
            ) : (
              "sitio de pacientes"
            )}
            .
          </p>
        </aside>
      </div>
    </div>
  );
}

/** Perfil del builder: lo necesario para acompañarle, nada del sitio de pacientes. */
export default function Builder({ pedir, parametro, ir }: PropsPagina) {
  const datos = useDatos<Ficha>(
    pedir,
    parametro ? `/api/profesional/builders/${parametro}` : null,
  );

  if (!parametro) {
    return (
      <ErrorConReintento
        mensaje="No encontramos lo que buscas."
        onReintentar={() => ir("calendario")}
      />
    );
  }
  if (datos.estado === "cargando") return <Cargando />;
  if (datos.estado === "error") {
    return (
      <ErrorConReintento
        mensaje={datos.mensaje}
        onReintentar={datos.recargar}
        reintentando={datos.recargando}
      />
    );
  }
  return <FichaVista ficha={datos.datos} ir={ir} />;
}
