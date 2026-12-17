import { useState } from "react";
import { enlaces, secciones } from "./data";
import Empresas from "./landing/Empresas";
import Preguntas from "./landing/Preguntas";
import {
  Capas,
  Cierre,
  ComoFunciona,
  Confianza,
  Emociones,
  Modulos,
  Personalizacion,
  Portada,
  TeHaPasado,
} from "./landing/Secciones";
import "./landing/landing.css";

/** Símbolo de la marca con los colores para fondo claro. */
function Simbolo() {
  return (
    <svg
      viewBox="2.9 15.9 58.2 32.2"
      width="46"
      height="25"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M15 18 L5 32 L15 46" stroke="#0A7FA0" strokeWidth="4.2" />
      <path d="M49 18 L59 32 L49 46" stroke="#079669" strokeWidth="4.2" />
      <g stroke="#D24A17">
        <circle cx="32" cy="32" r="13" strokeWidth="4" />
        <path
          d="M25.6 31.8 Q27.5 29.2 29.4 31.8 M34.6 31.8 Q36.5 29.2 38.4 31.8"
          strokeWidth="3.2"
        />
        <path d="M28.2 36.5 Q32 41.1 35.8 36.5" strokeWidth="3.4" />
      </g>
    </svg>
  );
}

function Encabezado() {
  const [menuAbierto, setMenuAbierto] = useState(false);
  const cerrar = () => setMenuAbierto(false);
  const enlacesDelMenu = [
    ...secciones,
    { texto: "Ingresar", href: enlaces.app },
  ];
  return (
    <header>
      <div className="wrap nav">
        <p className="brand">
          <Simbolo />
          Full Stack Human
        </p>
        <nav className="links" aria-label="Navegación principal">
          {enlacesDelMenu.map(({ texto, href }) => (
            <a key={texto} href={href}>
              {texto}
            </a>
          ))}
          <a className="btn pri" href={enlaces.app}>
            Haz tu check gratis
          </a>
        </nav>
        <button
          type="button"
          className="burger"
          aria-label={menuAbierto ? "Cerrar menú" : "Abrir menú"}
          aria-expanded={menuAbierto}
          aria-controls="menu-movil"
          onClick={() => setMenuAbierto(!menuAbierto)}
        >
          <i />
          <i />
          <i />
        </button>
      </div>
      {menuAbierto && (
        <nav id="menu-movil" className="mnav" aria-label="Navegación móvil">
          {enlacesDelMenu.map(({ texto, href }) => (
            <a key={texto} href={href} onClick={cerrar}>
              {texto}
            </a>
          ))}
        </nav>
      )}
    </header>
  );
}

function Pie() {
  return (
    <footer className="foot">
      <div className="wrap">
        <p className="brand">
          <span>
            <Simbolo />
          </span>
          Full Stack Human
        </p>
        <ul>
          <li>
            <a href={enlaces.ayuda}>Ayuda</a>
          </li>
          <li>
            <a href={enlaces.privacidad}>Privacidad</a>
          </li>
          <li>
            <a href={enlaces.terminos}>Términos</a>
          </li>
        </ul>
        <p className="fine">
          El Human Stack Check es una evaluación rápida creada por Full Stack
          Human. No es el BESSI ni un diagnóstico: solo te orienta sobre por
          dónde empezar.
        </p>
      </div>
    </footer>
  );
}

const COLORES_DE_CAPA = ["#3CF0B4", "#22C8EE", "#B8F23A", "#FF6B3D", "#FFC857"];

export default function App() {
  return (
    <div className="lp">
      <a className="saltar" href="#contenido">
        Saltar al contenido
      </a>
      <div className="strip" aria-hidden="true">
        {COLORES_DE_CAPA.map((color) => (
          <i key={color} style={{ background: color }} />
        ))}
      </div>
      <Encabezado />
      <main id="contenido" tabIndex={-1}>
        <div className="wrap stack">
          <Portada />
          <TeHaPasado />
          <ComoFunciona />
          <Personalizacion />
          <Capas />
          <Modulos />
          <Emociones />
          <Confianza />
          <Preguntas />
          <Empresas />
        </div>
        <Cierre />
      </main>
      <Pie />
    </div>
  );
}
