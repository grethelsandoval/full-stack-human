import { useEffect } from "react";
import { crearPedir, useDatos, type Pedir } from "../../../src/panel/usarDatos";
import { Aviso, Cargando, ErrorConReintento, Vacio } from "../../../src/ui";
import { Enlace } from "../Enlace";
import { puertaReal } from "../sesion";
import type { Navegar } from "../rutas";
import "./builders.css";

interface Builder {
  codigo: string;
  nombre: string;
  pruebas: "completas" | "pendientes";
}

interface Lista {
  builders: Builder[];
}

const pedirDelSitio: Pedir = crearPedir(async (solicitud) => {
  const acceso = await puertaReal.token();
  const cabeceras = new Headers(solicitud.headers);
  if (acceso) cabeceras.set("authorization", `Bearer ${acceso}`);
  return fetch(new Request(solicitud, { headers: cabeceras }));
});

function inicialDe(nombre: string) {
  const letra = nombre.trim().match(/\p{L}/u)?.[0];
  return (letra ?? "?").toUpperCase();
}

/** "Mis builders": only people who booked with her, named by the connector. */
export function PaginaBuilders({
  navegar,
  pedir = pedirDelSitio,
}: {
  navegar: Navegar;
  pedir?: Pedir;
}) {
  const datos = useDatos<Lista>(pedir, "/api/builders");

  useEffect(() => {
    const anterior = document.title;
    document.title = "Mis builders · Full Stack Human";
    return () => {
      document.title = anterior;
    };
  }, []);

  return (
    <section className="pa-seccion pa-builders" aria-busy={datos.estado === "cargando"}>
      <h1>Mis builders</h1>
      <p>Solo ves a quienes reservaron contigo.</p>
      {datos.estado === "cargando" && <Cargando texto="Cargando tus builders…" />}
      {datos.estado === "error" && (
        <ErrorConReintento
          mensaje={datos.mensaje}
          onReintentar={datos.recargar}
          reintentando={datos.recargando}
        />
      )}
      {datos.estado === "listo" && datos.datos.builders.length === 0 && (
        <Vacio titulo="Todavía no hay builders">
          Todavía no hay quien haya reservado contigo.
        </Vacio>
      )}
      {datos.estado === "listo" && datos.datos.builders.length > 0 && (
        <ul className="pa-lista">
          {datos.datos.builders.map((builder, indice) => {
            const tituloId = `pa-builder-${indice}`;
            const completas = builder.pruebas === "completas";
            return (
              <li key={tituloId} className="pa-builder" aria-labelledby={tituloId}>
                <span className="pa-inicial" aria-hidden="true">
                  {inicialDe(builder.nombre)}
                </span>
                <div className="pa-builder-datos">
                  <h2 id={tituloId}>{builder.nombre}</h2>
                </div>
                <span className={completas ? "pa-chip pa-chip--ok" : "pa-chip pa-chip--pendiente"}>
                  {completas ? "Pruebas completas" : "Pruebas pendientes"}
                </span>
                <Enlace
                  a={`/carpeta/${encodeURIComponent(builder.codigo)}`}
                  navegar={navegar}
                  className="ui-boton ui-boton--secundario ui-boton--compacto"
                >
                  Abrir carpeta
                </Enlace>
              </li>
            );
          })}
        </ul>
      )}
      <Aviso>Aquí no hay pagos, precios, agenda ni certificados.</Aviso>
    </section>
  );
}
