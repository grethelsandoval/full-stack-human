import {
  Suspense,
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentType,
  type MouseEvent,
  type ReactNode,
} from "react";
import { PollarProvider } from "@pollar/react";
import { hayServidor } from "../cliente/modo";
import { clientePollar } from "../cliente/sesion";
import type { Rol } from "../../servidor/comun/tipos.ts";
import { Boton, BotonEnlace, Cargando } from "../ui";
import type { Pedir } from "./usarDatos";
import "./panel.css";

/** Quién inició sesión. */
export interface Sesion {
  correo: string;
  rol: Rol;
}

/** La cuenta con la que se entra. La de Supabase la arma cada panel. */
export interface Cuenta {
  /** `undefined` mientras se comprueba; `null` si nadie entró. */
  sesion: Sesion | null | undefined;
  /** Debe ser la misma función entre renders. */
  pedir: Pedir;
  ingresar: () => void;
  salir: () => void;
}

/** Lo que recibe cada página de un panel. */
export interface PropsPagina {
  pedir: Pedir;
  sesion: Sesion;
  /** La parte variable de la dirección, como el ID en `sesion/:id`. */
  parametro?: string;
  /** Va a otra sección del mismo panel, por ejemplo `"sesion/123"` o `""`. */
  ir: (camino: string) => void;
}

export interface Seccion {
  /** Dirección dentro del panel: `""` es el inicio; `"sesion/:id"` lleva parámetro. */
  ruta: string;
  titulo: string;
  /** Texto del menú. Sin él, la sección no aparece en el menú. */
  menu?: string;
  /** Sección del menú que queda marcada en una página de detalle. */
  padre?: string;
  Pagina: ComponentType<PropsPagina>;
}

export interface TextosPanel {
  ingreso: { titulo: string; texto: string; pie?: string };
  sinAcceso: { titulo: string; texto: string };
}

export interface PropsPanel {
  cuenta?: Cuenta;
  /** Hay servidor. Por defecto, `VITE_SERVIDOR=si`. */
  configurado?: boolean;
}

const configuradoPorDefecto = () => hayServidor();

/** El mismo cliente de la sesión, para que lo siguiente pueda firmar. */
function ConPollar({ children }: { children: ReactNode }) {
  const [cliente] = useState(() => clientePollar());
  if (!cliente) return children;
  return <PollarProvider client={cliente}>{children}</PollarProvider>;
}

const quitarBarras = (camino: string) => camino.replace(/^\/+|\/+$/g, "");

function encontrar(secciones: readonly Seccion[], camino: string) {
  const partes = quitarBarras(camino).split("/").filter(Boolean);
  for (const seccion of secciones) {
    const patron = quitarBarras(seccion.ruta).split("/").filter(Boolean);
    if (patron.length !== partes.length) continue;
    let parametro: string | undefined;
    const coincide = patron.every((parte, i) => {
      if (!parte.startsWith(":")) return parte === partes[i];
      try {
        parametro = decodeURIComponent(partes[i]);
        return true;
      } catch {
        return false;
      }
    });
    if (coincide) return { seccion, parametro };
  }
  return null;
}

/** Camino dentro del panel, sin la base. Fuera de la base, el inicio. */
function caminoActual(base: string) {
  const { pathname } = window.location;
  return pathname === base || pathname.startsWith(`${base}/`)
    ? quitarBarras(pathname.slice(base.length))
    : "";
}

const href = (base: string, ruta: string) =>
  ruta === "" ? base : `${base}/${quitarBarras(ruta)}`;

/** Una pantalla sola, sin menú: ingreso, sin acceso o «Disponible pronto». */
function Aparte({
  nombre,
  titulo,
  children,
}: {
  nombre: string;
  titulo: string;
  children?: ReactNode;
}) {
  return (
    <main className="ui-marco panel-aparte">
      <div className="panel-aparte-caja">
        <p className="panel-marca">
          <img
            src="/brand/fsh-simbolo-color-light.svg"
            alt=""
            width={40}
            height={40}
          />
          Full Stack Human · {nombre}
        </p>
        <h1>{titulo}</h1>
        {children}
      </div>
    </main>
  );
}

/**
 * Marco de un panel: comprueba quién entró y, solo si su rol corresponde,
 * muestra el menú y la página de la sección. Con otro rol no se dibuja
 * ninguna página, así que no se pide ningún dato.
 */
export function Marco({
  rol,
  base,
  nombre,
  secciones,
  textos,
  cuenta,
  configurado = configuradoPorDefecto(),
}: PropsPanel & {
  rol: Rol;
  /** Dirección del panel, como `/profesional`. */
  base: string;
  nombre: string;
  secciones: readonly Seccion[];
  textos: TextosPanel;
}) {
  if (!configurado || !cuenta) {
    return (
      <Aparte nombre={nombre} titulo="Disponible pronto">
        <p>Este panel todavía no está abierto.</p>
        <BotonEnlace href="/" variante="secundario">
          Ir a Full Stack Human
        </BotonEnlace>
      </Aparte>
    );
  }
  const { sesion } = cuenta;
  let cuerpo: ReactNode;
  if (sesion === undefined) {
    cuerpo = (
      <main className="ui-marco panel-aparte">
        <Cargando />
      </main>
    );
  } else if (sesion === null) {
    cuerpo = (
      <Aparte nombre={nombre} titulo={textos.ingreso.titulo}>
        <p>{textos.ingreso.texto}</p>
        <Boton variante="principal" onClick={cuenta.ingresar}>
          Continuar con Google
        </Boton>
        {textos.ingreso.pie && (
          <p className="panel-pie">
            {textos.ingreso.pie}{" "}
            <a href="/app">¿Eres builder? Entra por aquí</a>
          </p>
        )}
      </Aparte>
    );
  } else if (sesion.rol !== rol) {
    cuerpo = (
      <Aparte nombre={nombre} titulo={textos.sinAcceso.titulo}>
        <p>
          Entraste con <strong>{sesion.correo}</strong>.{" "}
          {textos.sinAcceso.texto}
        </p>
        <div className="panel-acciones">
          <Boton variante="principal" onClick={cuenta.salir}>
            Usar otra cuenta
          </Boton>
          <BotonEnlace href="/app" variante="secundario">
            Ir a la app
          </BotonEnlace>
        </div>
      </Aparte>
    );
  } else {
    cuerpo = (
      <Panel
        base={base}
        nombre={nombre}
        secciones={secciones}
        cuenta={cuenta}
        sesion={sesion}
      />
    );
  }
  return <ConPollar>{cuerpo}</ConPollar>;
}

function Panel({
  base,
  nombre,
  secciones,
  cuenta,
  sesion,
}: {
  base: string;
  nombre: string;
  secciones: readonly Seccion[];
  cuenta: Cuenta;
  sesion: Sesion;
}) {
  const [camino, setCamino] = useState(() => caminoActual(base));
  const [abierto, setAbierto] = useState(false);
  const titulo = useRef<HTMLHeadingElement>(null);
  const primera = useRef(true);
  const idMenu = useId();

  useEffect(() => {
    const alVolver = () => setCamino(caminoActual(base));
    window.addEventListener("popstate", alVolver);
    return () => window.removeEventListener("popstate", alVolver);
  }, [base]);

  // El título recibe el foco al cambiar de sección, no al abrir el panel.
  useEffect(() => {
    if (primera.current) {
      primera.current = false;
      return;
    }
    titulo.current?.focus();
  }, [camino]);

  const ir = (destino: string) => {
    const limpio = quitarBarras(destino);
    setAbierto(false);
    if (limpio === camino) {
      titulo.current?.focus();
      return;
    }
    window.history.pushState(null, "", href(base, limpio));
    window.scrollTo(0, 0);
    setCamino(limpio);
  };

  const alPulsar = (evento: MouseEvent, destino: string) => {
    if (evento.metaKey || evento.ctrlKey || evento.shiftKey || evento.button)
      return;
    evento.preventDefault();
    ir(destino);
  };

  const encontrada = encontrar(secciones, camino);
  const enMenu = secciones.filter((s) => s.menu);
  const inicio = enMenu[0] ?? secciones[0];
  const marcada = encontrada
    ? (encontrada.seccion.padre ?? encontrada.seccion.ruta)
    : null;

  return (
    <div className="ui-marco panel">
      <a className="panel-saltar" href="#panel-contenido">
        Saltar al contenido
      </a>
      <header className="panel-barra">
        <a
          className="panel-marca"
          href={base}
          onClick={(evento) => alPulsar(evento, "")}
        >
          <img
            src="/brand/fsh-simbolo-color-light.svg"
            alt=""
            width={32}
            height={32}
          />
          <span>Full Stack Human</span>
          <span className="panel-nombre">{nombre}</span>
        </a>
        <button
          type="button"
          className="panel-menu-boton"
          aria-expanded={abierto}
          aria-controls={idMenu}
          onClick={() => setAbierto((a) => !a)}
        >
          Menú
        </button>
        <nav
          id={idMenu}
          className="panel-menu"
          data-abierto={abierto}
          aria-label={`Menú de ${nombre.toLowerCase()}`}
        >
          <ul>
            {enMenu.map((s) => (
              <li key={s.ruta}>
                <a
                  href={href(base, s.ruta)}
                  aria-current={marcada === s.ruta ? "page" : undefined}
                  onClick={(evento) => alPulsar(evento, s.ruta)}
                >
                  {s.menu}
                </a>
              </li>
            ))}
          </ul>
          <div className="panel-cuenta">
            <span className="panel-correo">{sesion.correo}</span>
            <Boton variante="secundario" compacto onClick={cuenta.salir}>
              Salir
            </Boton>
          </div>
        </nav>
      </header>
      <main id="panel-contenido" className="panel-contenido">
        <h1 ref={titulo} tabIndex={-1}>
          {encontrada
            ? encontrada.seccion.titulo
            : "No encontramos esta sección"}
        </h1>
        {encontrada ? (
          <Suspense fallback={<Cargando texto="Abriendo la sección…" />}>
            <encontrada.seccion.Pagina
              key={camino}
              pedir={cuenta.pedir}
              sesion={sesion}
              parametro={encontrada.parametro}
              ir={ir}
            />
          </Suspense>
        ) : (
          <>
            <p>Revisa la dirección o vuelve al inicio del panel.</p>
            <BotonEnlace
              href={href(base, inicio.ruta)}
              variante="principal"
              onClick={(evento) => alPulsar(evento, inicio.ruta)}
            >
              Ir a {inicio.menu ?? inicio.titulo}
            </BotonEnlace>
          </>
        )}
      </main>
    </div>
  );
}

/** Contenido provisional de una sección, hasta que su tarea la construya. */
export function PaginaPronto() {
  return <p className="panel-pronto">Esta sección estará disponible pronto.</p>;
}
