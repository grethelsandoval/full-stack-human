import { useCallback, useEffect, useState, type ReactNode } from "react";
import { FshSymbol } from "../../src/brand/Logo";
import { Aviso } from "../../src/ui";
import { PaginaAccesos } from "./paginas/accesos";
import { PaginaBuilders } from "./paginas/builders";
import { PaginaCarpeta } from "./paginas/carpeta";
import { PaginaIngreso } from "./paginas/ingreso";
import { PaginaPruebas } from "./paginas/pruebas";
import { Enlace } from "./Enlace";
import {
  resolverRuta,
  type EstadoSesion,
  type Navegar,
  type Ruta,
} from "./rutas";
import { useSesion } from "./sesion";
import "./marco.css";

function Barra({
  ruta,
  navegar,
  urlApp,
}: {
  ruta: Ruta | null;
  navegar: Navegar;
  urlApp?: string;
}) {
  return (
    <header className="pa-barra">
      <span className="pa-marca">
        <span aria-hidden="true" className="pa-simbolo">
          <FshSymbol size={28} />
        </span>
        Full Stack Human
      </span>
      {ruta && (
        <nav aria-label="Secciones" className="pa-nav">
          <Enlace
            a="/"
            navegar={navegar}
            actual={ruta.nombre === "builders" || ruta.nombre === "carpeta"}
          >
            Mis builders
          </Enlace>
          <Enlace
            a="/accesos"
            navegar={navegar}
            actual={ruta.nombre === "accesos"}
          >
            Registro de accesos
          </Enlace>
          {urlApp && (
            <a href={`${urlApp.replace(/\/+$/, "")}/profesional`}>
              Volver a mi panel
            </a>
          )}
        </nav>
      )}
    </header>
  );
}

function NoEncontrada({ navegar }: { navegar: Navegar }) {
  return (
    <section className="pa-aviso">
      <h1>No encontramos esta página</h1>
      <p>Revisa la dirección o vuelve a tu lista.</p>
      <Enlace a="/" navegar={navegar} className="ui-boton ui-boton--principal">
        Ver mis builders
      </Enlace>
    </section>
  );
}

function SesionCerrada() {
  return (
    <section className="pa-aviso">
      <h1>Tu sesión se cerró</h1>
      <Aviso tono="atencion">
        Tu cuenta ya no tiene acceso a este sitio. Si crees que es un error,
        escribe al equipo.
      </Aviso>
    </section>
  );
}

/**
 * Marco del sitio de pacientes. Las páginas de la profesional solo se montan
 * con la sesión activa: sin ella no se pide ni se muestra ningún dato.
 */
export function Marco({
  camino,
  sesion,
  navegar,
  urlApp,
}: {
  camino: string;
  sesion: EstadoSesion;
  navegar: Navegar;
  /** Dirección de la app, para «Volver a mi panel». Sin ella no se ofrece. */
  urlApp?: string;
}) {
  const ruta = resolverRuta(camino);

  let contenido: ReactNode;
  let conNavegacion = false;
  if (ruta.nombre === "pruebas") {
    contenido = <PaginaPruebas enlace={ruta.enlace} />;
  } else if (ruta.nombre === "no-encontrada") {
    contenido = <NoEncontrada navegar={navegar} />;
    conNavegacion = sesion === "activa";
  } else if (sesion === "cerrada") {
    contenido = <SesionCerrada />;
  } else if (sesion === "sin-sesion") {
    contenido = <PaginaIngreso />;
  } else {
    conNavegacion = true;
    contenido =
      ruta.nombre === "builders" ? (
        <PaginaBuilders navegar={navegar} />
      ) : ruta.nombre === "carpeta" ? (
        <PaginaCarpeta codigo={ruta.codigo} navegar={navegar} />
      ) : (
        <PaginaAccesos />
      );
  }

  return (
    <div className="ui-marco pa-marco">
      <Barra
        ruta={conNavegacion ? ruta : null}
        navegar={navegar}
        urlApp={urlApp}
      />
      <main className="pa-pagina">{contenido}</main>
    </div>
  );
}

/** El sitio con la dirección del navegador: cambia de página sin recargar. */
export function Sitio({ urlApp }: { urlApp?: string }) {
  // Con el fragmento: ahí viaja el enlace de pruebas.
  const leer = () => window.location.pathname + window.location.hash;
  const [camino, setCamino] = useState(leer);
  const sesion = useSesion();

  useEffect(() => {
    const alVolver = () => setCamino(leer());
    window.addEventListener("popstate", alVolver);
    window.addEventListener("hashchange", alVolver);
    return () => {
      window.removeEventListener("popstate", alVolver);
      window.removeEventListener("hashchange", alVolver);
    };
  }, []);

  const navegar = useCallback((destino: string) => {
    window.history.pushState(null, "", destino);
    setCamino(destino);
    window.scrollTo(0, 0);
  }, []);

  return (
    <Marco camino={camino} sesion={sesion} navegar={navegar} urlApp={urlApp} />
  );
}

/** Sin configuración: el sitio no muestra nada más. */
export function Pronto() {
  return (
    <div className="ui-marco pa-marco">
      <main className="pa-pagina">
        <section className="pa-aviso">
          <h1>Full Stack Human</h1>
          <p>Disponible pronto.</p>
        </section>
      </main>
    </div>
  );
}
