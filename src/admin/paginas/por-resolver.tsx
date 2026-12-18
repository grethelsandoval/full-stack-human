import { type FormEvent, useId, useState } from "react";
import { formatear, type Moneda } from "../../dominio/pagos";
import type { PropsPagina } from "../../panel/Marco";
import { ErrorDePeticion, useDatos, type Pedir } from "../../panel/usarDatos";
import {
  Aviso,
  Boton,
  Campo,
  Cargando,
  ErrorConReintento,
  Filtros,
  Vacio,
} from "../../ui";
import "./por-resolver.css";

type Tipo = "todo" | "reporte" | "pago" | "sesion" | "modulo" | "empresa";

interface Pago {
  tipo: "pago";
  id: string;
  de: string;
  monto: number;
  moneda: Moneda;
  motivo: string;
}

interface Sesion {
  tipo: "sesion";
  id: string;
  builder: string;
  profesional: string;
  modulo: string;
  numero: number;
  total: number;
  iniciaEn: string;
}

interface Reporte {
  tipo: "reporte";
  id: string;
  motivo: string;
  numero: number;
  modulo: string;
  builder: string;
  monto: number;
  moneda: Moneda;
}

interface Modulo {
  tipo: "modulo";
  id: string;
  nombre: string;
  profesional: string;
}

interface Empresa {
  tipo: "empresa";
  id: string;
  nombre: string;
  organizacion: string;
  correo: string;
  necesidad: string | null;
}

type Pendiente = Pago | Sesion | Reporte | Modulo | Empresa;

interface Certificado {
  id: string;
  habilidad: string;
  nombre: string;
  profesional: string;
  anulado: boolean;
}

const FILTROS: { valor: Tipo; texto: string }[] = [
  { valor: "todo", texto: "Todo" },
  { valor: "reporte", texto: "Reportes" },
  { valor: "pago", texto: "Pagos fallidos" },
  { valor: "sesion", texto: "Sesiones sin iniciar" },
  { valor: "modulo", texto: "Módulos por revisar" },
  { valor: "empresa", texto: "Mensajes de empresas" },
];

const MOTIVOS: Record<string, string> = {
  no_llego: "Mi profesional no llegó",
  falla_tecnica: "Falla técnica",
  no_completo: "La sesión no se completó",
  otro: "Otro",
};

const FECHA = new Intl.DateTimeFormat("es", {
  timeZone: "America/La_Paz",
  weekday: "long",
  day: "numeric",
  month: "long",
  hour: "2-digit",
  minute: "2-digit",
});

const INESPERADO = "No pudimos guardar el cambio. Inténtalo otra vez.";

const mensajeDe = (error: unknown) =>
  error instanceof ErrorDePeticion ? error.message : INESPERADO;

export default function PorResolver({ pedir, ir }: PropsPagina) {
  const datos = useDatos<{ pendientes: Pendiente[] }>(
    pedir,
    "/api/admin/pendientes",
  );
  const [filtro, setFiltro] = useState<Tipo>("todo");
  const [ocultos, setOcultos] = useState<ReadonlySet<string>>(new Set());
  const [aviso, setAviso] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const pendientes =
    datos.estado === "listo"
      ? datos.datos.pendientes.filter((item) => !ocultos.has(item.id))
      : [];
  const visibles =
    filtro === "todo"
      ? pendientes
      : pendientes.filter((item) => item.tipo === filtro);
  const vacioTotal =
    datos.estado === "listo" && filtro === "todo" && pendientes.length === 0;
  const vacioFiltro =
    datos.estado === "listo" && !vacioTotal && visibles.length === 0;

  return (
    <div className="ad-pendientes">
      <div className="ad-pendientes-cabecera">
        <div>
          <h2>Por resolver</h2>
          <p>
            Reportes, pagos fallidos, sesiones sin iniciar, módulos y mensajes
            de empresas.
          </p>
        </div>
        <Boton
          variante="secundario"
          compacto
          ocupado={datos.recargando}
          onClick={() => {
            setAviso(null);
            setError(null);
            datos.recargar();
          }}
        >
          Actualizar
        </Boton>
      </div>

      <Filtros
        etiqueta="Tipo de pendiente"
        opciones={FILTROS}
        valor={filtro}
        onCambiar={setFiltro}
      />

      {aviso && (
        <Aviso tono="ok">
          <strong>{aviso}</strong> Ya no está en la lista.
        </Aviso>
      )}
      {error && (
        <Aviso tono="error">
          <strong>{error}</strong>
        </Aviso>
      )}

      {datos.estado === "cargando" && <Cargando />}
      {datos.estado === "error" && (
        <ErrorConReintento
          mensaje={datos.mensaje}
          onReintentar={datos.recargar}
          reintentando={datos.recargando}
        />
      )}
      {vacioTotal && (
        <Vacio titulo="No hay nada por resolver">
          Cuando haya un reporte, un pago fallido o un mensaje, aparece aquí.
        </Vacio>
      )}
      {vacioFiltro && (
        <Vacio titulo="Nada de este tipo por resolver">
          Prueba con otro filtro.
        </Vacio>
      )}
      {visibles.length > 0 && (
        <ul className="ad-pendientes-lista">
          {visibles.map((pendiente) => (
            <li key={`${pendiente.tipo}-${pendiente.id}`}>
              <Tarjeta
                pendiente={pendiente}
                pedir={pedir}
                ir={ir}
                onRespondido={(id) => {
                  setOcultos((prev) => new Set(prev).add(id));
                  setError(null);
                  setAviso("Marcaste el mensaje como respondido.");
                  datos.recargar();
                }}
                onError={(mensaje) => {
                  setAviso(null);
                  setError(mensaje);
                }}
              />
            </li>
          ))}
        </ul>
      )}

      <AnularCertificado pedir={pedir} />
    </div>
  );
}

function Tarjeta({
  pendiente,
  pedir,
  ir,
  onRespondido,
  onError,
}: {
  pendiente: Pendiente;
  pedir: Pedir;
  ir: (camino: string) => void;
  onRespondido: (id: string) => void;
  onError: (mensaje: string) => void;
}) {
  const tituloId = useId();
  const [ocupado, setOcupado] = useState(false);

  async function responder(evento: FormEvent) {
    evento.preventDefault();
    if (pendiente.tipo !== "empresa") return;
    setOcupado(true);
    try {
      await pedir(`/api/admin/empresas/${pendiente.id}/respondido`, {
        metodo: "POST",
      });
      onRespondido(pendiente.id);
    } catch (fallo) {
      onError(mensajeDe(fallo));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <article className="ad-pendiente" aria-labelledby={tituloId}>
      {pendiente.tipo === "reporte" && (
        <>
          <h3 id={tituloId}>Reporte</h3>
          <p>
            {MOTIVOS[pendiente.motivo] ?? pendiente.motivo} · {pendiente.modulo}{" "}
            · Sesión {pendiente.numero}
          </p>
          <p>
            {pendiente.builder} · Pago{" "}
            {formatear({ centavos: pendiente.monto, moneda: pendiente.moneda })}
          </p>
          <Boton compacto onClick={() => ir(`casos/${pendiente.id}`)}>
            Decidir
          </Boton>
        </>
      )}
      {pendiente.tipo === "pago" && (
        <>
          <h3 id={tituloId}>Pago fallido</h3>
          <p>{pendiente.de}</p>
          <p>
            {formatear({ centavos: pendiente.monto, moneda: pendiente.moneda })}
          </p>
          <p>{pendiente.motivo}</p>
        </>
      )}
      {pendiente.tipo === "sesion" && (
        <>
          <h3 id={tituloId}>Sin iniciar</h3>
          <p>
            {pendiente.builder} · {pendiente.profesional}
          </p>
          <p>
            {pendiente.modulo} · Sesión {pendiente.numero} de {pendiente.total}
          </p>
          <p>
            <time dateTime={pendiente.iniciaEn}>
              {FECHA.format(new Date(pendiente.iniciaEn))}
            </time>
          </p>
          <p>El builder todavía no elige otra fecha</p>
        </>
      )}
      {pendiente.tipo === "modulo" && (
        <>
          <h3 id={tituloId}>Módulo por revisar</h3>
          <p>{pendiente.nombre}</p>
          <p>De {pendiente.profesional}</p>
          <Boton compacto onClick={() => ir("modulos")}>
            Revisar
          </Boton>
        </>
      )}
      {pendiente.tipo === "empresa" && (
        <>
          <h3 id={tituloId}>Mensaje de empresa</h3>
          <p>{pendiente.organizacion}</p>
          <p>{pendiente.nombre}</p>
          {pendiente.necesidad && <p>{pendiente.necesidad}</p>}
          <p>{pendiente.correo}</p>
          <form onSubmit={responder}>
            <Boton type="submit" compacto ocupado={ocupado}>
              Marcar como respondido
            </Boton>
          </form>
        </>
      )}
    </article>
  );
}

function AnularCertificado({ pedir }: { pedir: Pedir }) {
  const [id, setId] = useState("");
  const [motivo, setMotivo] = useState("");
  const [hallado, setHallado] = useState<Certificado | null>(null);
  const [errorId, setErrorId] = useState<string | null>(null);
  const [errorMotivo, setErrorMotivo] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [anulando, setAnulando] = useState(false);

  async function buscar(evento: FormEvent) {
    evento.preventDefault();
    const texto = id.trim();
    setAviso(null);
    setHallado(null);
    setErrorMotivo(null);
    if (!texto) {
      setErrorId("Escribe el ID del certificado.");
      return;
    }
    setErrorId(null);
    setBuscando(true);
    try {
      setHallado(
        await pedir<Certificado>(
          `/api/admin/pendientes/certificados/${encodeURIComponent(texto)}`,
        ),
      );
    } catch (error) {
      setErrorId(mensajeDe(error));
    } finally {
      setBuscando(false);
    }
  }

  async function anular(evento: FormEvent) {
    evento.preventDefault();
    if (!hallado || hallado.anulado) return;
    const texto = motivo.trim();
    if (!texto) {
      setErrorMotivo("Escribe el motivo.");
      return;
    }
    setErrorMotivo(null);
    setAnulando(true);
    try {
      await pedir(`/api/admin/certificados/${hallado.id}/anular`, {
        metodo: "POST",
        cuerpo: { motivo: texto },
      });
      setHallado({ ...hallado, anulado: true });
      setAviso("Anulaste el certificado.");
    } catch (error) {
      setErrorMotivo(mensajeDe(error));
    } finally {
      setAnulando(false);
    }
  }

  return (
    <section className="ad-pendientes-certificado" aria-labelledby="anular-cert">
      <h2 id="anular-cert">Anular un certificado</h2>
      <p>Búscalo por su ID. El motivo queda para quien lo recibió.</p>
      {aviso && (
        <Aviso tono="ok">
          <strong>{aviso}</strong> La página pública ya lo dice.
        </Aviso>
      )}
      <form className="ad-pendientes-buscar" onSubmit={buscar}>
        <Campo etiqueta="ID del certificado" error={errorId ?? undefined}>
          {(control) => (
            <input
              {...control}
              value={id}
              autoComplete="off"
              spellCheck={false}
              onChange={(evento) => setId(evento.target.value)}
            />
          )}
        </Campo>
        <Boton type="submit" variante="secundario" ocupado={buscando}>
          Buscar
        </Boton>
      </form>
      {hallado && (
        <div className="ad-pendiente">
          <dl>
            <div>
              <dt>Módulo</dt>
              <dd>{hallado.habilidad}</dd>
            </div>
            <div>
              <dt>A nombre de</dt>
              <dd>{hallado.nombre}</dd>
            </div>
            <div>
              <dt>Profesional</dt>
              <dd>{hallado.profesional}</dd>
            </div>
          </dl>
          {hallado.anulado ? (
            <p>Este certificado ya está anulado.</p>
          ) : (
            <form className="ad-pendientes-anular" onSubmit={anular}>
              <Campo etiqueta="Motivo" error={errorMotivo ?? undefined}>
                {(control) => (
                  <textarea
                    {...control}
                    rows={3}
                    value={motivo}
                    onChange={(evento) => setMotivo(evento.target.value)}
                  />
                )}
              </Campo>
              <Boton type="submit" variante="peligro" ocupado={anulando}>
                Anular
              </Boton>
            </form>
          )}
        </div>
      )}
    </section>
  );
}
