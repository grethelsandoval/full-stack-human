import { useEffect } from "react";
import { fechaLarga } from "../../../src/dominio/avisos";
import {
  crearPedir,
  ErrorDePeticion,
  useDatos,
  type Pedir,
} from "../../../src/panel/usarDatos";
import { Aviso, Cargando, ErrorConReintento } from "../../../src/ui";
import { Enlace } from "../Enlace";
import { puertaReal } from "../sesion";
import type { Navegar } from "../rutas";
import { EnlacePruebas } from "./enlace";
import { Notas } from "./notas";
import "./carpeta.css";

const CAPAS = ["runtime", "api", "merge", "firewall", "fork"] as const;

/** Same names as the app layers. Lowest score is the suggested layer. */
const ETIQUETA: Record<(typeof CAPAS)[number], string> = {
  runtime: "Runtime (Autogestión)",
  api: "API (Participación social)",
  merge: "Merge (Cooperación)",
  firewall: "Firewall (Resiliencia emocional)",
  fork: "Fork (Innovación)",
};

const NOMBRE_PRUEBA = { bessi: "BESSI", bigfive: "Big Five" } as const;

interface Puntajes {
  runtime: number;
  api: number;
  merge: number;
  firewall: number;
  fork: number;
}

interface Prueba {
  prueba: keyof typeof NOMBRE_PRUEBA;
  estado: "pendiente" | "completado";
  completadaEn: string | null;
}

interface Nota {
  id: string;
  texto: string;
  en: string;
  anterior: string | null;
}

interface Carpeta {
  nombre: string;
  compartida: boolean;
  check:
    | { estado: "pendiente" }
    | {
        estado: "completado";
        completadoEn: string;
        resultado: Puntajes | null;
      };
  pruebas: Prueba[];
  notas: Nota[];
}

const pedirDelSitio: Pedir = crearPedir(async (solicitud) => {
  const acceso = await puertaReal.token();
  const cabeceras = new Headers(solicitud.headers);
  if (acceso) cabeceras.set("authorization", `Bearer ${acceso}`);
  return fetch(new Request(solicitud, { headers: cabeceras }));
});

function esNoEncontrada(error: unknown) {
  return error instanceof ErrorDePeticion && error.estado === 404;
}

/** The builder code stays out of the heading and the document title. */
function nombreVisible(nombre: string, codigo: string) {
  const limpio = nombre.trim();
  if (limpio === "" || limpio.toLowerCase().includes(codigo.toLowerCase())) {
    return "Carpeta";
  }
  return limpio;
}

function fechaVisible(iso: string) {
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return "";
  return fechaLarga(fecha, Intl.DateTimeFormat().resolvedOptions().timeZone);
}

function capasSugeridas(puntajes: Puntajes) {
  const min = Math.min(...CAPAS.map((capa) => puntajes[capa]));
  return CAPAS.filter((capa) => puntajes[capa] === min)
    .map((capa) => ETIQUETA[capa])
    .join(", ");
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

function Contenido({ carpeta, codigo }: { carpeta: Carpeta; codigo: string }) {
  return (
    <>
      <div className="pa-pruebas">
        <section className="pa-bloque" aria-label="Human Stack Check">
          <p className="pa-ceja">Human Stack Check</p>
          {carpeta.check.estado === "pendiente" ? (
            <p>
              <b>Pendiente</b>
            </p>
          ) : (
            <>
              <p>
                <b>Completado</b>
              </p>
              {carpeta.check.resultado && (
                <p>
                  Capa sugerida: <b>{capasSugeridas(carpeta.check.resultado)}</b>
                </p>
              )}
              <p>{fechaVisible(carpeta.check.completadoEn)}</p>
            </>
          )}
        </section>
        {carpeta.pruebas.map((prueba) => (
          <section
            key={prueba.prueba}
            className="pa-bloque"
            aria-label={NOMBRE_PRUEBA[prueba.prueba]}
          >
            <p className="pa-ceja">{NOMBRE_PRUEBA[prueba.prueba]}</p>
            {prueba.estado === "completado" ? (
              <>
                <p>
                  <b>Completado</b>
                </p>
                <p>Resultados disponibles pronto</p>
              </>
            ) : (
              <>
                <p>
                  <b>Pendiente</b>
                </p>
                <p>Se responde en la primera sesión.</p>
              </>
            )}
          </section>
        ))}
      </div>
      <EnlacePruebas codigo={codigo} />
      {carpeta.compartida && (
        <Aviso>
          Este builder también toma un módulo con otra profesional. Las dos ven
          el check y las pruebas. Cada una ve solo sus propias notas.
        </Aviso>
      )}
      <section className="pa-notas-bloque" aria-labelledby="pa-notas-titulo">
        <h2 id="pa-notas-titulo">Mis notas</h2>
        {carpeta.notas.length === 0 ? (
          <p>Todavía no escribiste notas.</p>
        ) : (
          <ol className="pa-notas" aria-label="Mis notas">
            {carpeta.notas.map((nota) => (
              <li key={nota.id} className="pa-nota">
                <p>{fechaVisible(nota.en)}</p>
                <p>{nota.texto}</p>
                {nota.anterior && (
                  <p className="pa-anterior">
                    <b>Versión anterior:</b> {nota.anterior}
                  </p>
                )}
              </li>
            ))}
          </ol>
        )}
        <Notas codigo={codigo} />
      </section>
    </>
  );
}

/** A builder's folder. The code never goes in the document title. */
export function PaginaCarpeta({
  codigo,
  navegar,
  pedir = pedirDelSitio,
}: {
  codigo: string;
  navegar: Navegar;
  pedir?: Pedir;
}) {
  const datos = useDatos<Carpeta>(
    pedir,
    `/api/carpeta/${encodeURIComponent(codigo)}`,
  );
  const noEncontrada = datos.estado === "error" && esNoEncontrada(datos.error);
  const visible =
    datos.estado === "listo" ? nombreVisible(datos.datos.nombre, codigo) : null;
  const titulo = visible
    ? `${visible} · Full Stack Human`
    : noEncontrada
      ? "No encontramos esta página · Full Stack Human"
      : "Carpeta · Full Stack Human";

  useEffect(() => {
    const anterior = document.title;
    document.title = titulo;
    return () => {
      document.title = anterior;
    };
  }, [titulo]);

  if (noEncontrada) return <NoEncontrada navegar={navegar} />;

  return (
    <section className="pa-seccion pa-carpeta" aria-busy={datos.estado === "cargando"}>
      <Enlace a="/" navegar={navegar} className="pa-volver">
        ← Mis builders
      </Enlace>
      <h1>{visible ?? "Carpeta"}</h1>
      {datos.estado === "cargando" && <Cargando texto="Cargando la carpeta…" />}
      {datos.estado === "error" && (
        <ErrorConReintento
          mensaje={datos.mensaje}
          onReintentar={datos.recargar}
          reintentando={datos.recargando}
        />
      )}
      {datos.estado === "listo" && (
        <Contenido carpeta={datos.datos} codigo={codigo} />
      )}
    </section>
  );
}
