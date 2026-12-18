import { useEffect, useMemo } from "react";
import { LAYERS, type Layer } from "../dapp/catalog";
import { Cargando, Carita, ErrorConReintento } from "../ui";
import {
  crearPedir,
  ErrorDePeticion,
  useDatos,
  type Pedir,
} from "../panel/usarDatos";
import "./verificar.css";

type Resultado =
  | {
      estado: "valido";
      id: string;
      nombre: string;
      habilidad: string;
      capa: string;
      /** Solo el día: "2026-12-17". */
      fecha: string;
      emisor: string;
    }
  | { estado: "anulado"; id: string };

const PREFIJO = "/verificar/";

/** El ID de la dirección, o `null` si no hay. */
function idDe(camino: string) {
  if (!camino.startsWith(PREFIJO)) return null;
  try {
    const id = decodeURIComponent(camino.slice(PREFIJO.length)).trim();
    return id === "" || id.includes("/") ? null : id;
  } catch {
    return null;
  }
}

function rutaDe(camino: string, busqueda: string) {
  const id = idDe(camino);
  if (!id) return null;
  const codigo = new URLSearchParams(busqueda).get("c");
  return `/api/verificar/${encodeURIComponent(id)}${
    codigo ? `?c=${encodeURIComponent(codigo)}` : ""
  }`;
}

function capaLegible(capa: string) {
  const info = LAYERS[capa as Layer] as (typeof LAYERS)[Layer] | undefined;
  return info ? `${info.name} (${info.domain})` : capa;
}

/** "2026-12-17" → "17 de diciembre de 2026" */
function diaLargo(dia: string) {
  return new Date(`${dia}T12:00:00Z`).toLocaleDateString("es", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** Que los buscadores no la guarden. El título no lleva datos de nadie. */
function usePaginaPrivada() {
  useEffect(() => {
    const titulo = document.title;
    document.title = "Verificar certificado · Full Stack Human";
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex";
    document.head.appendChild(meta);
    return () => {
      meta.remove();
      document.title = titulo;
    };
  }, []);
}

function Tarjeta({
  emocion,
  alt,
  children,
}: {
  emocion: "certificado" | "busca";
  alt: string;
  children: React.ReactNode;
}) {
  return (
    <div className="verificar-cuerpo">
      <Carita emocion={emocion} alt={alt} ancho={200} />
      <article className="verificar-tarjeta">{children}</article>
    </div>
  );
}

function Valido({
  certificado,
}: {
  certificado: Resultado & { estado: "valido" };
}) {
  return (
    <Tarjeta emocion="certificado" alt="Carita feliz con su diploma">
      <p className="verificar-etiqueta verificar-etiqueta-bien">
        ✓ Certificado válido
      </p>
      <h1>{certificado.nombre}</h1>
      <p className="verificar-habilidad">
        {`${certificado.habilidad} · ${capaLegible(certificado.capa)}`}
      </p>
      <p>{`Emitido el ${diaLargo(certificado.fecha)} por ${certificado.emisor}`}</p>
      <p className="verificar-id">{`ID ${certificado.id}`}</p>
    </Tarjeta>
  );
}

function NoValido({
  etiqueta,
  titulo,
  texto,
}: {
  etiqueta: string;
  titulo: string;
  texto: string;
}) {
  return (
    <Tarjeta emocion="busca" alt="Carita busca con una lupa">
      <p className="verificar-etiqueta verificar-etiqueta-mal">{etiqueta}</p>
      <h1>{titulo}</h1>
      <p>{texto}</p>
    </Tarjeta>
  );
}

const NoExiste = () => (
  <NoValido
    etiqueta="No encontrado"
    titulo="No existe un certificado con este ID"
    texto="Revisa que el link o el ID estén completos. Los ID tienen la forma FSH-AAAA-000000."
  />
);

function Contenido({ pedir, ruta }: { pedir: Pedir; ruta: string }) {
  const datos = useDatos<Resultado>(pedir, ruta);
  if (datos.estado === "cargando") return <Cargando />;
  if (datos.estado === "error") {
    // Solo un «no existe» del servidor dice que es falso; un corte de red no.
    if (
      datos.error instanceof ErrorDePeticion &&
      datos.error.estado === 404 &&
      datos.error.codigo === "no_encontrado"
    )
      return <NoExiste />;
    return (
      <ErrorConReintento
        mensaje={datos.mensaje}
        onReintentar={datos.recargar}
        reintentando={datos.recargando}
      />
    );
  }
  if (datos.datos.estado === "anulado")
    return (
      <NoValido
        etiqueta="Certificado revocado"
        titulo="Este certificado ya no es válido"
        texto="Full Stack Human revocó este certificado. Si crees que es un error, escríbenos."
      />
    );
  return <Valido certificado={datos.datos} />;
}

/**
 * Página pública de un certificado: `/verificar/<id>?c=<código>`. Se abre sin
 * entrar a la app y muestra válido, revocado o que no existe.
 */
export default function Verificar({
  camino = window.location.pathname,
  busqueda = window.location.search,
  pedir,
}: {
  camino?: string;
  busqueda?: string;
  pedir?: Pedir;
}) {
  usePaginaPrivada();
  const pedirFinal = useMemo(
    () => pedir ?? crearPedir((solicitud) => fetch(solicitud)),
    [pedir],
  );
  const ruta = rutaDe(camino, busqueda);
  return (
    <main className="verificar">
      <p className="verificar-marca">Full Stack Human</p>
      {ruta ? <Contenido pedir={pedirFinal} ruta={ruta} /> : <NoExiste />}
    </main>
  );
}
