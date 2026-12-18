import { lazy } from "react";
import { useCuentaDePanel } from "../dapp/datos/servidor";
import { Marco, type PropsPanel, type Seccion } from "../panel/Marco";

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

/** Panel de la profesional, en `/profesional`. */
export default function Profesional(props: PropsPanel) {
  const cuenta = useCuentaDePanel(props.cuenta);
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
