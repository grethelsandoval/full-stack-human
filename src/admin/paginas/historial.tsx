import { useId, useState } from "react";
import type { PropsPagina } from "../../panel/Marco";
import { useDatos } from "../../panel/usarDatos";
import {
  Boton,
  Cargando,
  ErrorConReintento,
  Filtros,
  Vacio,
} from "../../ui";
import "./historial.css";

type Filtro = "todo" | "precio" | "alta" | "baja" | "modulo";

interface Cambio {
  id: string;
  quien: string;
  que: string;
  antesTexto: string;
  despuesTexto: string;
  en: string;
}

interface Vista {
  cambios: Cambio[];
  pagina: number;
  paginas: number;
  total: number;
}

const FILTROS: { valor: Filtro; texto: string }[] = [
  { valor: "todo", texto: "Todo" },
  { valor: "precio", texto: "Precios y monedas" },
  { valor: "alta", texto: "Altas" },
  { valor: "baja", texto: "Bajas" },
  { valor: "modulo", texto: "Módulos publicados" },
];

const FECHA = new Intl.DateTimeFormat("es", {
  timeZone: "America/La_Paz",
  day: "numeric",
  month: "long",
  hour: "2-digit",
  minute: "2-digit",
});

export default function Historial({ pedir }: PropsPagina) {
  const [filtro, setFiltro] = useState<Filtro>("todo");
  const [pagina, setPagina] = useState(1);
  const datos = useDatos<Vista>(
    pedir,
    `/api/admin/historial?filtro=${filtro}&pagina=${pagina}`,
  );

  function cambiarFiltro(valor: Filtro) {
    setFiltro(valor);
    setPagina(1);
  }

  return (
    <div className="ad-historial">
      <div className="ad-historial-cabecera">
        <div>
          <h2>Historial</h2>
          <p>Solo lectura. El historial no se edita ni se borra.</p>
        </div>
      </div>

      <Filtros
        etiqueta="Tipo de cambio"
        opciones={FILTROS}
        valor={filtro}
        onCambiar={cambiarFiltro}
      />

      {datos.estado === "cargando" && <Cargando />}
      {datos.estado === "error" && (
        <ErrorConReintento
          mensaje={datos.mensaje}
          onReintentar={datos.recargar}
          reintentando={datos.recargando}
        />
      )}
      {datos.estado === "listo" && datos.datos.total === 0 && (
        <Vacio titulo="Todavía no hay cambios">
          Cuando alguien cambie un precio, dé de alta o publique un módulo,
          queda aquí.
        </Vacio>
      )}
      {datos.estado === "listo" && datos.datos.cambios.length > 0 && (
        <>
          <ul className="ad-historial-lista">
            {datos.datos.cambios.map((cambio) => (
              <li key={cambio.id}>
                <CambioVista cambio={cambio} />
              </li>
            ))}
          </ul>
          <div className="ad-historial-paginas">
            <Boton
              variante="secundario"
              compacto
              disabled={pagina <= 1}
              onClick={() => setPagina((actual) => actual - 1)}
            >
              Anterior
            </Boton>
            <p>
              Página {datos.datos.pagina} de {datos.datos.paginas}
            </p>
            <Boton
              variante="secundario"
              compacto
              disabled={pagina >= datos.datos.paginas}
              onClick={() => setPagina((actual) => actual + 1)}
            >
              Siguiente
            </Boton>
          </div>
        </>
      )}
    </div>
  );
}

function CambioVista({ cambio }: { cambio: Cambio }) {
  const tituloId = useId();
  return (
    <article className="ad-historial-cambio" aria-labelledby={tituloId}>
      <h3 id={tituloId}>{cambio.que}</h3>
      <p>Por {cambio.quien}</p>
      <time dateTime={cambio.en}>{FECHA.format(new Date(cambio.en))}</time>
      <p>
        Antes: <span>{cambio.antesTexto}</span>
      </p>
      <p>
        Después: <span>{cambio.despuesTexto}</span>
      </p>
    </article>
  );
}
