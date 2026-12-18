import { lazy } from "react";
import { useCuentaDePanel } from "../dapp/datos/servidor";
import { Marco, type PropsPanel, type Seccion } from "../panel/Marco";

const SECCIONES: readonly Seccion[] = [
  {
    ruta: "",
    titulo: "Métricas",
    menu: "Métricas",
    Pagina: lazy(() => import("./paginas/metricas")),
  },
  {
    ruta: "profesionales",
    titulo: "Profesionales",
    menu: "Profesionales",
    Pagina: lazy(() => import("./paginas/profesionales")),
  },
  {
    ruta: "precios",
    titulo: "Precios",
    menu: "Precios",
    Pagina: lazy(() => import("./paginas/precios")),
  },
  {
    ruta: "modulos",
    titulo: "Módulos",
    menu: "Módulos",
    Pagina: lazy(() => import("./paginas/modulos")),
  },
  {
    ruta: "por-resolver",
    titulo: "Por resolver",
    menu: "Por resolver",
    Pagina: lazy(() => import("./paginas/por-resolver")),
  },
  {
    ruta: "casos/:id",
    titulo: "Reporte",
    padre: "por-resolver",
    Pagina: lazy(() => import("./paginas/casos")),
  },
  {
    ruta: "historial",
    titulo: "Historial",
    menu: "Historial",
    Pagina: lazy(() => import("./paginas/historial")),
  },
];

/** Panel de administración, en `/admin`. */
export default function Admin(props: PropsPanel) {
  const cuenta = useCuentaDePanel(props.cuenta);
  return (
    <Marco
      {...props}
      cuenta={cuenta}
      rol="administracion"
      base="/admin"
      nombre="Administración"
      secciones={SECCIONES}
      textos={{
        ingreso: {
          titulo: "Administración",
          texto: "Entra con la cuenta de Google registrada en administración.",
        },
        sinAcceso: {
          titulo: "Esta cuenta no tiene acceso",
          texto:
            "Solo entran las personas registradas en administración. No se muestra ningún dato.",
        },
      }}
    />
  );
}
