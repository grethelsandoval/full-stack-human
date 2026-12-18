import { useEffect, useState, type FormEvent } from "react";
import type { AccionAcceso } from "../../../compartido/contrato.ts";
import { Boton, Campo, Cargando, ErrorConReintento, Vacio } from "../../../src/ui";
import "./accesos.css";

interface Fila {
  quien: string;
  codigo: string;
  accion: AccionAcceso;
  fecha: string;
  envio?: "enviándose";
}

interface Lista {
  accesos: Fila[];
  pagina: number;
  paginas: number;
}

const TEXTO: Record<AccionAcceso, string> = {
  abrir: "Abrió la carpeta",
  cambiar: "Cambió la carpeta",
};

const formato = new Intl.DateTimeFormat("es", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/** El día elegido en el calendario, en la zona de quien mira, como instante UTC. */
function instante(dia: string, fin: boolean) {
  const [anio, mes, numero] = dia.split("-").map(Number);
  const fecha = fin
    ? new Date(anio, mes - 1, numero, 23, 59, 59, 999)
    : new Date(anio, mes - 1, numero, 0, 0, 0, 0);
  return fecha.toISOString();
}

async function leer(ruta: string): Promise<Lista> {
  let respuesta: Response;
  try {
    respuesta = await fetch(ruta);
  } catch {
    throw new Error("No pudimos conectarnos. Revisa tu conexión e inténtalo otra vez.");
  }
  const texto = await respuesta.text().catch(() => "");
  let datos: { error?: { mensaje?: unknown }; accesos?: Fila[]; pagina?: number; paginas?: number };
  try {
    datos = texto === "" ? {} : JSON.parse(texto);
  } catch {
    datos = {};
  }
  if (!respuesta.ok) {
    const mensaje = datos.error?.mensaje;
    throw new Error(
      typeof mensaje === "string" && mensaje !== ""
        ? mensaje
        : "No pudimos cargar el registro. Inténtalo otra vez.",
    );
  }
  return {
    accesos: Array.isArray(datos.accesos) ? datos.accesos : [],
    pagina: typeof datos.pagina === "number" ? datos.pagina : 1,
    paginas: typeof datos.paginas === "number" ? datos.paginas : 0,
  };
}

/** «Registro de accesos»: quién, cuándo, qué acción y qué carpeta. */
export function PaginaAccesos() {
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [aplicado, setAplicado] = useState({ desde: "", hasta: "" });
  const [pagina, setPagina] = useState(1);
  const [intento, setIntento] = useState(0);
  const [lista, setLista] = useState<Lista>({ accesos: [], pagina: 1, paginas: 0 });
  const [estado, setEstado] = useState<"cargando" | "listo" | "error">("cargando");
  const [error, setError] = useState("");

  useEffect(() => {
    let vivo = true;
    const params = new URLSearchParams({ pagina: String(pagina) });
    if (aplicado.desde) params.set("desde", instante(aplicado.desde, false));
    if (aplicado.hasta) params.set("hasta", instante(aplicado.hasta, true));
    void leer(`/api/accesos?${params}`)
      .then((recibida) => {
        if (!vivo) return;
        setLista(recibida);
        setEstado("listo");
      })
      .catch((fallo: unknown) => {
        if (!vivo) return;
        setError(
          fallo instanceof Error
            ? fallo.message
            : "No pudimos cargar el registro. Inténtalo otra vez.",
        );
        setEstado("error");
      });
    return () => {
      vivo = false;
    };
  }, [aplicado, pagina, intento]);

  function filtrar(evento: FormEvent) {
    evento.preventDefault();
    setEstado("cargando");
    setPagina(1);
    setAplicado({ desde, hasta });
  }

  const filas = lista.accesos.flatMap((fila) => {
    const accion =
      fila.envio === "enviándose"
        ? "enviándose"
        : fila.accion === "abrir" || fila.accion === "cambiar"
          ? TEXTO[fila.accion]
          : null;
    if (!accion) return [];
    const cuando = new Date(fila.fecha);
    return [
      {
        ...fila,
        accion,
        cuando: Number.isNaN(cuando.getTime()) ? fila.fecha : formato.format(cuando),
      },
    ];
  });

  return (
    <section className="pa-seccion pa-accesos">
      <h1>Registro de accesos</h1>
      <p>
        Dice quién, cuándo y qué carpeta. Nunca muestra contenido. Se guarda fuera de
        este sitio.
      </p>
      <form className="pa-accesos-filtros" onSubmit={filtrar}>
        <Campo etiqueta="Desde">
          {(control) => (
            <input
              {...control}
              type="date"
              value={desde}
              onChange={(evento) => setDesde(evento.target.value)}
            />
          )}
        </Campo>
        <Campo etiqueta="Hasta">
          {(control) => (
            <input
              {...control}
              type="date"
              value={hasta}
              onChange={(evento) => setHasta(evento.target.value)}
            />
          )}
        </Campo>
        <Boton type="submit" variante="secundario">
          Filtrar
        </Boton>
      </form>
      {estado === "cargando" && <Cargando texto="Cargando el registro…" />}
      {estado === "error" && (
        <ErrorConReintento
          mensaje={error}
          onReintentar={() => {
            setEstado("cargando");
            setIntento((n) => n + 1);
          }}
        />
      )}
      {estado === "listo" && filas.length === 0 && (
        <Vacio titulo="Aún no hay accesos">
          Cuando abras o cambies una carpeta de tus builders, quedará constancia aquí.
        </Vacio>
      )}
      {estado === "listo" && filas.length > 0 && (
        <table className="pa-accesos-tabla">
          <thead>
            <tr>
              <th scope="col">Cuándo</th>
              <th scope="col">Quién</th>
              <th scope="col">Acción</th>
              <th scope="col">Carpeta</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((fila) => (
              <tr key={`${fila.fecha}-${fila.codigo}-${fila.accion}`}>
                <td>{fila.cuando}</td>
                <td>{fila.quien}</td>
                <td>{fila.accion}</td>
                <td>{fila.codigo}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {estado === "listo" && lista.paginas > 1 && (
        <nav className="pa-accesos-paginas" aria-label="Páginas">
          <Boton
            type="button"
            variante="secundario"
            compacto
            disabled={pagina <= 1}
            onClick={() => {
              setEstado("cargando");
              setPagina((n) => Math.max(1, n - 1));
            }}
          >
            Anterior
          </Boton>
          <span>
            Página {pagina} de {lista.paginas}
          </span>
          <Boton
            type="button"
            variante="secundario"
            compacto
            disabled={pagina >= lista.paginas}
            onClick={() => {
              setEstado("cargando");
              setPagina((n) => n + 1);
            }}
          >
            Siguiente
          </Boton>
        </nav>
      )}
    </section>
  );
}
