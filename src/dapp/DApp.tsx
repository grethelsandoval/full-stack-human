import {
  type ComponentProps,
  type ReactNode,
  useCallback,
  useEffect,
  useState,
} from "react";
import { PollarProvider } from "@pollar/react";
import { hayServidor } from "../cliente/modo";
import { clientePollar } from "../cliente/sesion";
import { ContextoDatos, type Datos } from "./datos/contexto";
import { useDatosLocalesPuente } from "./datos/puente-local";
import { useDatosServidor } from "./datos/servidor";
import { horaServidor, useHoraServidor } from "./datos/servidor-sesiones";
import PaginaAgendar from "./paginas/agendar";
import PaginaAvisos from "./paginas/avisos";
import PaginaAyuda from "./paginas/ayuda";
import PaginaCalendario from "./paginas/calendario";
import PaginaCertificados from "./paginas/certificados";
import PaginaCheck from "./paginas/check";
import PaginaDatos from "./paginas/datos";
import PaginaLegal from "./paginas/legal";
import PaginaMiModulo from "./paginas/mi-modulo";
import PaginaModulos from "./paginas/modulos";
import type { PropsPagina } from "./paginas/navegacion";
import PaginaPagar from "./paginas/pagar";
import PaginaPagos from "./paginas/pagos";
import PaginaPanel from "./paginas/panel";
import PaginaPerfil from "./paginas/perfil";
import PaginaProblema from "./paginas/problema";
import PaginaSesion from "./paginas/sesion";
import { parseRoute, type Route, routeToHash } from "./routes";
import Login from "./screens/Login";
import NameStep from "./screens/NameStep";
import OtraCuenta from "./screens/OtraCuenta";
import { TabBar } from "./ui";

function useHashRoute() {
  const [route, setRoute] = useState<Route>(() =>
    parseRoute(window.location.hash),
  );
  useEffect(() => {
    const onChange = () => {
      setRoute(parseRoute(window.location.hash));
      window.scrollTo({ top: 0 });
    };
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  const navigate = useCallback((next: Route) => {
    const hash = routeToHash(next);
    if (window.location.hash !== hash) window.location.hash = hash;
    setRoute(next);
    window.scrollTo({ top: 0 });
  }, []);
  return [route, navigate] as const;
}

/** Re-renders every 30 s so countdowns and Meet windows stay current. */
function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

const TAB_FOR: Partial<
  Record<Route["name"], ComponentProps<typeof TabBar>["active"]>
> = {
  inicio: "inicio",
  "check-resultado": "inicio",
  perfil: "perfil",
  ayuda: "ayuda",
  avisos: "avisos",
  modulos: "modulos",
  sesiones: "sesiones",
  sesion: "sesiones",
  credenciales: "credenciales",
  credencial: "credenciales",
};

function Pagina({ route, ...comun }: PropsPagina) {
  switch (route.name) {
    case "inicio":
      return <PaginaPanel route={route} {...comun} />;
    case "mi-modulo":
      return <PaginaMiModulo route={route} {...comun} />;
    case "check":
    case "check-preguntas":
    case "check-resultado":
      return <PaginaCheck route={route} {...comun} />;
    case "modulos":
    case "modulo":
      return <PaginaModulos route={route} {...comun} />;
    case "agendar":
    case "reprogramar":
      return <PaginaAgendar route={route} {...comun} />;
    case "pagar":
    case "recarga":
      return <PaginaPagar route={route} {...comun} />;
    case "sesion":
    case "confirmar":
    case "liberada":
      return <PaginaSesion route={route} {...comun} />;
    case "problema":
      return <PaginaProblema route={route} {...comun} />;
    case "credenciales":
    case "credencial":
    case "reclamar":
      return <PaginaCertificados route={route} {...comun} />;
    case "perfil":
    case "sesiones":
      return <PaginaPerfil route={route} {...comun} />;
    case "datos":
    case "pruebas":
      return <PaginaDatos route={route} {...comun} />;
    case "calendario":
      return <PaginaCalendario route={route} {...comun} />;
    case "pagos":
      return <PaginaPagos route={route} {...comun} />;
    case "avisos":
      return <PaginaAvisos route={route} {...comun} />;
    case "ayuda":
      return <PaginaAyuda route={route} {...comun} />;
    case "privacidad":
    case "terminos":
      return <PaginaLegal route={route} {...comun} />;
  }
}

function Cuerpo({ datos, now: ahoraServidor }: { datos: Datos; now?: Date }) {
  const [route, navigate] = useHashRoute();
  const local = useNow();
  const now = ahoraServidor ?? local;
  const { check, cuenta } = datos;

  if (datos.cargando) {
    return (
      <div className="fa-app">
        <p className="ui-cargando" role="status">
          Cargando…
        </p>
      </div>
    );
  }

  if (datos.error) {
    return (
      <div className="fa-app">
        <p role="alert">{datos.error}</p>
        {datos.reintentar && (
          <button type="button" onClick={datos.reintentar}>
            Reintentar
          </button>
        )}
      </div>
    );
  }

  if (cuenta.autenticada && datos.otroRol) {
    return (
      <div className="fa-app">
        <OtraCuenta {...datos.otroRol} onSalir={cuenta.salir} />
      </div>
    );
  }

  // Los términos y la privacidad se leen también antes de entrar.
  if (
    !cuenta.nombre &&
    (route.name === "terminos" || route.name === "privacidad")
  ) {
    return (
      <div className="fa-app">
        <PaginaLegal route={route} navigate={navigate} now={now} />
      </div>
    );
  }

  if (!cuenta.autenticada) {
    return (
      <div className="fa-app">
        <Login
          configured
          cerroSesion={cuenta.cerroSesion}
          onLogin={cuenta.entrar}
        />
      </div>
    );
  }

  if (!cuenta.nombre) {
    return (
      <div className="fa-app">
        <NameStep
          initial={cuenta.nombreSugerido}
          profesionInicial={datos.perfil.sobreTi.profesion}
          edadInicial={datos.perfil.sobreTi.edad}
          onSave={async (primerAcceso) => {
            await cuenta.completarPrimerAcceso(primerAcceso);
            navigate({ name: check.resultado ? "inicio" : "check" });
          }}
        />
      </div>
    );
  }

  const faltaCheck =
    !check.resultado && !check.pospuesto && !route.name.startsWith("check");
  const effective: Route = faltaCheck ? { name: "check" } : route;
  const tab = TAB_FOR[effective.name] ?? null;

  return (
    <ContextoDatos value={datos}>
      <div className="fa-app" key={check.cuenta}>
        {tab && (
          <TabBar
            active={tab}
            onSelect={(next) => navigate({ name: next })}
            avisos={datos.avisos.sinLeer}
            inicial={cuenta.nombre.trim().charAt(0).toUpperCase() || undefined}
          />
        )}
        <Pagina route={effective} navigate={navigate} now={now} />
      </div>
    </ContextoDatos>
  );
}

/** Con servidor, al iniciar: no vuelve al modo local si una petición falla. */
function DAppServidor() {
  const datos = useDatosServidor();
  const marca = useHoraServidor();
  const [now, setNow] = useState(() => horaServidor() ?? new Date());
  useEffect(() => {
    const pintar = () => setNow(horaServidor() ?? new Date());
    pintar();
    const id = window.setInterval(pintar, 30_000);
    return () => window.clearInterval(id);
  }, [marca]);
  return <Cuerpo datos={datos} now={marca === null ? undefined : now} />;
}

function DAppLocal({ escrowConfigured }: { escrowConfigured: boolean }) {
  const datos = useDatosLocalesPuente(escrowConfigured);
  return <Cuerpo datos={datos} />;
}

/** El mismo cliente de la sesión, para que lo siguiente pueda firmar. */
function ConPollar({ children }: { children: ReactNode }) {
  const [cliente] = useState(() => clientePollar());
  if (!cliente) return children;
  return <PollarProvider client={cliente}>{children}</PollarProvider>;
}

export default function DApp({
  escrowConfigured,
}: {
  escrowConfigured: boolean;
}) {
  const [servidor] = useState(() => hayServidor());
  return servidor ? (
    <ConPollar>
      <DAppServidor />
    </ConPollar>
  ) : (
    <DAppLocal escrowConfigured={escrowConfigured} />
  );
}
