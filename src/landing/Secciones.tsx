import type { ReactNode } from "react";
import {
  capas,
  enlaces,
  imagenes,
  modulos,
  pasos,
  situaciones,
  type Imagen,
} from "../data";

/** Imagen con su espacio reservado. Salvo la portada, se carga al acercarse. */
export function Figura({
  imagen,
  portada = false,
}: {
  imagen: Imagen;
  portada?: boolean;
}) {
  return (
    <img
      {...imagen}
      decoding="async"
      loading={portada ? "eager" : "lazy"}
      fetchPriority={portada ? "high" : "auto"}
    />
  );
}

function Cabecera({
  titulo,
  children,
}: {
  titulo: string;
  children: ReactNode;
}) {
  return (
    <div className="head">
      <h2 className="h2">{titulo}</h2>
      <p className="lead">{children}</p>
    </div>
  );
}

export function Portada() {
  return (
    <section className="hero">
      <div>
        <p className="kick">
          Entrenamiento personalizado de habilidades blandas
        </p>
        <h1 className="h1">
          <span>Tu código compila.</span> <span>¿Tu comunicación también?</span>
        </h1>
        <p className="lead">
          Sesiones individuales en vivo con profesionales en psicología que te
          acompañan paso a paso, adaptadas a tu forma de ser.
        </p>
        <div className="cta">
          <a className="btn pri big" href={enlaces.app}>
            Haz tu Human Stack Check gratis
          </a>
          <a className="btn alt big" href="#modulos">
            Ver módulos
          </a>
        </div>
        <p className="small">
          10 preguntas, 1 minuto. Entras con tu cuenta de Google.
        </p>
      </div>
      <div className="art">
        <span className="sym izquierda" aria-hidden="true">
          {"</>"}
        </span>
        <span className="sym derecha" aria-hidden="true">
          {"{ }"}
        </span>
        <div className="blob">
          <Figura imagen={imagenes.portada} portada />
        </div>
        <p className="cap">Imagínate presentando tu próxima demo con calma.</p>
      </div>
    </section>
  );
}

export function TeHaPasado() {
  return (
    <section className="blk">
      <h2 className="h2">¿Te ha pasado?</h2>
      <div className="four">
        {situaciones.map(({ emocion, texto, imagen }) => (
          <div key={emocion} className="card feel">
            <Figura imagen={imagen} />
            <b>{emocion}</b>
            <p>{texto}</p>
          </div>
        ))}
      </div>
      <p className="turn">
        No es falta de talento. Son habilidades, y se pueden entrenar.
      </p>
    </section>
  );
}

export function ComoFunciona() {
  return (
    <section className="blk" id="camino">
      <Cabecera titulo="Cómo funciona">
        Es un camino con sesiones definidas desde el inicio. Caminamos contigo
        durante todo el proceso.
      </Cabecera>
      <div className="trail">
        <svg
          viewBox="0 0 1180 420"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            d="M0 420 L300 300 L520 340 L860 120 L1000 170 L1180 20 L1180 420 Z"
            fill="#F3E7CF"
          />
          <path
            d="M40 400 C300 360 420 320 600 260 S 960 120 1140 50"
            fill="none"
            stroke="#D9B48F"
            strokeWidth="3"
            strokeDasharray="10 10"
          />
        </svg>
        <ol className="steps">
          {pasos.map(({ etiqueta, titulo, texto, imagen }, i) => (
            <li key={etiqueta} className={`card step s${i + 1}`}>
              <Figura imagen={imagen} />
              <div>
                <b>{etiqueta}</b>
                <h3>{titulo}</h3>
                <p>{texto}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function Personalizacion() {
  return (
    <section className="card duo">
      <div>
        <Figura imagen={imagenes.acompanada} />
      </div>
      <div>
        <h2 className="h2 m">
          La misma habilidad no se entrena igual en dos personas
        </h2>
        <p>
          Tu profesional usa tu check y las pruebas de la primera sesión para
          ajustar el módulo a tus circunstancias, tu forma de ser y tus
          objetivos.
        </p>
        <p className="ex">
          Ana y Bruno quieren liderar mejor. A Ana le encantan las ideas nuevas:
          entrena cómo convertirlas en decisiones. Bruno prefiere lo conocido:
          entrena cómo proponer cambios con seguridad.
        </p>
        <p className="fine">
          Se aplicará el BESSI, una prueba científica que mide 32 habilidades, y
          una prueba de personalidad basada en el modelo de los Cinco Grandes
          (Big Five). Licencia comercial del BESSI en gestión.
        </p>
      </div>
    </section>
  );
}

export function Capas() {
  return (
    <section className="blk">
      <Cabecera titulo="Tu stack humano tiene 5 capas">
        Como en el software, cada capa cumple una función. Entrenas la que más
        necesitas.
      </Cabecera>
      <div className="lay">
        {capas.map(({ nombre, dominio, color, texto }) => (
          <div key={nombre} style={{ background: color }}>
            <h3>
              {nombre} <span>({dominio})</span>
            </h3>
            <p>{texto}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

const colorDeCapa = new Map(capas.map((c) => [c.nombre, c.color]));

export function Modulos() {
  return (
    <section className="blk" id="modulos">
      <Cabecera titulo="Empieza con uno de estos módulos">
        Cada módulo entrena una habilidad. Eliges el módulo y te acompaña quien
        lo diseñó.
      </Cabecera>
      <div className="three">
        {modulos.map(({ nombre, capa, texto, sesiones, minutos }) => (
          <article key={nombre} className="card mod" aria-label={nombre}>
            <i style={{ background: colorDeCapa.get(capa) }} />
            <div>
              <span
                className="chip"
                style={{ background: colorDeCapa.get(capa) }}
              >
                {capa}
              </span>
              <h3>{nombre}</h3>
              <p>{texto}</p>
              <p className="meta">
                {sesiones} sesiones de {minutos} minutos
              </p>
              <a
                className="btn alt"
                href={enlaces.modulos}
                aria-label={`Ver módulo ${nombre}`}
              >
                Ver módulo
              </a>
            </div>
          </article>
        ))}
      </div>
      <div className="row">
        <p>
          <b>8 módulos más</b> llegarán próximamente. Puedes pedir que te
          avisemos.
        </p>
        <a className="btn pri" href={enlaces.modulos}>
          Ver todos los módulos
        </a>
      </div>
    </section>
  );
}

export function Emociones() {
  return (
    <section className="blk">
      <Cabecera titulo="¿Qué significa entrenar tus emociones?">
        No se trata de dejar de sentir. Se trata de reconocer qué te pasa y
        elegir cómo responder.
      </Cabecera>
      <div className="card emo">
        <figure>
          <Figura imagen={imagenes.antes} />
          <figcaption>Critican tu código y sientes enojo</figcaption>
        </figure>
        <svg width="90" height="40" viewBox="0 0 90 40" aria-hidden="true">
          <path
            d="M6 20 L78 20 M64 8 L80 20 L64 32"
            fill="none"
            stroke="#C2410C"
            strokeWidth="5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <figure>
          <Figura imagen={imagenes.despues} />
          <figcaption>
            Pausas, entiendes la crítica y respondes sin atacar
          </figcaption>
        </figure>
        <div>
          <p className="ex">
            <b>Cuando una entrega se atrasa</b> y sube el estrés: aprendes a
            ordenar lo urgente y seguir avanzando.
          </p>
          <p className="ex">
            <b>Cuando llega un bug a producción</b>: aprendes a mantener la
            calma y decidir el siguiente paso.
          </p>
        </div>
      </div>
    </section>
  );
}

export function Confianza() {
  return (
    <section className="dos" aria-label="Por qué confiar en Full Stack Human">
      <div className="card trust">
        <Figura imagen={imagenes.guia} />
        <h2>Profesionales en psicología</h2>
        <p>Diseñan cada módulo y te acompañan en todas tus sesiones.</p>
      </div>
      <div className="card trust">
        <Figura imagen={imagenes.candado} />
        <h2>Pago protegido</h2>
        <p>
          Pagas por sesión o el módulo completo, en bolivianos o pesos
          argentinos. Tu pago se libera cuando confirmas cada sesión. Precio: en
          evaluación.
        </p>
      </div>
    </section>
  );
}

export function Cierre() {
  return (
    <section className="end">
      <svg viewBox="0 0 1440 90" preserveAspectRatio="none" aria-hidden="true">
        <path
          d="M0 90 L0 66 L210 22 L360 58 L600 10 L800 62 L1010 28 L1210 64 L1440 18 L1440 90 Z"
          fill="#FFE3D6"
        />
      </svg>
      <div className="wrap">
        <Figura imagen={imagenes.saluda} />
        <div>
          <h2 className="h2 m">Empieza por saber dónde estás</h2>
          <p className="lead">
            10 preguntas, 1 minuto. Caminamos contigo durante todo el proceso.
          </p>
        </div>
        <a className="btn pri big" href={enlaces.app}>
          Haz tu Human Stack Check gratis
        </a>
      </div>
    </section>
  );
}
