import { lazy, useEffect } from "react";
import { hayServidor } from "../cliente/modo";
import { clientePollar } from "../cliente/sesion";
import { useCuentaDePanel } from "../dapp/datos/servidor";
import { Marco, type Cuenta, type PropsPanel, type Seccion } from "../panel/Marco";
import type { Pedir } from "../panel/usarDatos";

const SECCIONES: readonly Seccion[] = [
  {
    ruta: "",
    titulo: "Inicio",
    menu: "Inicio",
    Pagina: lazy(() => import("./paginas/inicio")),
  },
  {
    ruta: "calendario",
    titulo: "Calendario",
    menu: "Calendario",
    Pagina: lazy(() => import("./paginas/calendario")),
  },
  {
    ruta: "modulos",
    titulo: "Mis módulos",
    menu: "Mis módulos",
    Pagina: lazy(() => import("./paginas/modulos")),
  },
  {
    ruta: "cobros",
    titulo: "Mis cobros",
    menu: "Mis cobros",
    Pagina: lazy(() => import("./paginas/cobros")),
  },
  {
    ruta: "perfil",
    titulo: "Mi perfil",
    menu: "Mi perfil",
    Pagina: lazy(() => import("./paginas/perfil")),
  },
  {
    ruta: "bienvenida",
    titulo: "Te damos la bienvenida",
    Pagina: lazy(() => import("./paginas/bienvenida")),
  },
  {
    ruta: "sesion/:id",
    titulo: "Sesión",
    padre: "",
    Pagina: lazy(() => import("./paginas/sesion")),
  },
  {
    ruta: "builder/:id",
    titulo: "Builder",
    padre: "",
    Pagina: lazy(() => import("./paginas/builder")),
  },
];

const CODIGO_USDC = "USDC";
/** Remembers a finished attempt for this browser session only. */
const CLAVE_SESION = "fsh.profesional.usdc";

function emisorUsdc() {
  const valor = import.meta.env.VITE_USDC_EMISOR;
  return typeof valor === "string" ? valor.trim() : "";
}

function marca(correo: string, emisor: string) {
  return `${correo}\n${emisor}`;
}

function yaQuedo(correo: string, emisor: string) {
  try {
    return sessionStorage.getItem(CLAVE_SESION) === marca(correo, emisor);
  } catch {
    return false;
  }
}

function recordar(correo: string, emisor: string) {
  try {
    sessionStorage.setItem(CLAVE_SESION, marca(correo, emisor));
  } catch {
    // Private mode drops the mark. The next entry tries again.
  }
}

/** One in-flight attempt per account, so a remount does not start a second. */
const enCurso = new Map<string, Promise<void>>();

interface Yo {
  profesional: { estado: string } | null;
}

async function prepararLinea(pedir: Pedir, correo: string, emisor: string) {
  const id = marca(correo, emisor);
  if (yaQuedo(correo, emisor)) return;
  const pendiente = enCurso.get(id);
  if (pendiente) return pendiente;

  const tarea = crearLinea(pedir, correo, emisor).finally(() => {
    enCurso.delete(id);
  });
  enCurso.set(id, tarea);
  return tarea;
}

async function crearLinea(pedir: Pedir, correo: string, emisor: string) {
  const yo = await pedir<Yo>("/api/yo");
  if (yo.profesional?.estado !== "activa") return;
  const pollar = clientePollar();
  if (!pollar) return;
  await pollar.refreshAssets();
  const activos = pollar.getEnabledAssetsState();
  if (activos.step !== "loaded") return;
  const tiene = activos.data.assets.some(
    (activo) =>
      activo.code === CODIGO_USDC &&
      activo.issuer === emisor &&
      activo.trustlineEstablished === true,
  );
  if (tiene) {
    recordar(correo, emisor);
    return;
  }
  const resultado = await pollar.setTrustline({
    code: CODIGO_USDC,
    issuer: emisor,
  });
  if (resultado.status === "success" || resultado.status === "pending") {
    recordar(correo, emisor);
  }
}

/**
 * After an active professional enters, opens the USDC trustline in the
 * background. Nothing is rendered: a failure stays invisible and the next
 * entry tries again.
 */
function useLineaUsdc(configurado: boolean, cuenta: Cuenta | undefined) {
  const rol = cuenta?.sesion?.rol;
  const correo = cuenta?.sesion?.correo;
  const pedir = cuenta?.pedir;

  useEffect(() => {
    if (!configurado || rol !== "profesional" || !correo || !pedir) return;
    const emisor = emisorUsdc();
    if (!emisor) return;
    void prepararLinea(pedir, correo, emisor).catch(() => {
      // The screen stays as it was. The next entry tries again.
    });
  }, [configurado, rol, correo, pedir]);
}

/** Panel de la profesional, en `/profesional`. */
export default function Profesional(props: PropsPanel) {
  const cuenta = useCuentaDePanel(props.cuenta);
  useLineaUsdc(props.configurado ?? hayServidor(), cuenta);
  return (
    <Marco
      {...props}
      cuenta={cuenta}
      rol="profesional"
      base="/profesional"
      nombre="Profesional"
      secciones={SECCIONES}
      textos={{
        ingreso: {
          titulo: "Acompaña a builders en sesiones individuales",
          texto:
            "Entra con la cuenta de Google que registraste con el equipo de Full Stack Human.",
          pie: "Acceso para profesionales en psicología.",
        },
        sinAcceso: {
          titulo: "Esta cuenta no está registrada como profesional",
          texto:
            "Usa la cuenta que registraste con el equipo o pide que agreguen esta. Con esta cuenta solo puedes entrar como builder.",
        },
      }}
    />
  );
}
