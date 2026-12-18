import { type FormEvent, useId, useState } from "react";
import { formatear, type Moneda } from "../../dominio/pagos";
import type { PropsPagina } from "../../panel/Marco";
import { ErrorDePeticion, useDatos } from "../../panel/usarDatos";
import {
  Aviso,
  Boton,
  Campo,
  Cargando,
  ErrorConReintento,
} from "../../ui";
import "./casos.css";

type Decision = "liberar" | "devolver" | "reprogramar";

interface Reporte {
  id: string;
  motivo: string;
  comentario: string | null;
  sesion: {
    id: string;
    numero: number;
    total: number;
    modulo: string;
    iniciaEn: string;
    estado: string;
    builder: string;
    profesional: string;
  };
  pago: {
    id: string;
    estado: string;
    monto: number;
    moneda: Moneda;
    alcance: string;
  };
}

const MOTIVOS: Record<string, string> = {
  no_llego: "Mi profesional no llegó",
  falla_tecnica: "Falla técnica",
  no_completo: "La sesión no se completó",
  otro: "Otro",
};

const PAGO: Record<string, string> = {
  creado: "Creado",
  protegido: "Protegido",
  parcial: "Parcial",
  congelado: "Congelado",
  liberado: "Liberado",
  devuelto: "Devuelto",
};

const DECISIONES: readonly {
  id: Decision;
  titulo: string;
  efecto: string;
}[] = [
  {
    id: "liberar",
    titulo: "Liberar el pago a la profesional",
    efecto: "El pago se libera a la profesional.",
  },
  {
    id: "devolver",
    titulo: "Devolver el pago al builder",
    efecto: "El pago vuelve al builder.",
  },
  {
    id: "reprogramar",
    titulo: "Reprogramar la sesión sin pagar de nuevo",
    efecto: "El builder elige otra fecha.",
  },
];

const FECHA = new Intl.DateTimeFormat("es", {
  timeZone: "America/La_Paz",
  weekday: "long",
  day: "numeric",
  month: "long",
  hour: "2-digit",
  minute: "2-digit",
});

const INESPERADO = "No pudimos guardar la decisión. Inténtalo otra vez.";

const mensajeDe = (error: unknown) =>
  error instanceof ErrorDePeticion ? error.message : INESPERADO;

export default function Casos({ pedir, parametro }: PropsPagina) {
  const tituloId = useId();
  const datos = useDatos<Reporte>(
    pedir,
    parametro ? `/api/admin/pendientes/reportes/${parametro}` : null,
  );
  const [decision, setDecision] = useState<Decision | null>(null);
  const [motivo, setMotivo] = useState("");
  const [errorDecision, setErrorDecision] = useState<string | null>(null);
  const [errorMotivo, setErrorMotivo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [listo, setListo] = useState<{ efecto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function resolver(evento: FormEvent) {
    evento.preventDefault();
    if (!parametro || datos.estado !== "listo") return;
    if (!decision) {
      setErrorMotivo(null);
      setErrorDecision("Elige una decisión: liberar, devolver o reprogramar.");
      return;
    }
    const texto = motivo.trim();
    if (!texto) {
      setErrorDecision(null);
      setErrorMotivo("Escribe el motivo de la decisión.");
      return;
    }
    setErrorDecision(null);
    setErrorMotivo(null);
    setError(null);
    setOcupado(true);
    const efecto = DECISIONES.find((item) => item.id === decision)?.efecto;
    try {
      await pedir(`/api/admin/casos/${parametro}/resolver`, {
        metodo: "POST",
        cuerpo: { decision, motivo: texto },
      });
      setListo({ efecto: efecto ?? "" });
    } catch (fallo) {
      setError(mensajeDe(fallo));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className="ad-casos">
      <h2>Reporte</h2>
      {datos.estado === "cargando" && <Cargando />}
      {datos.estado === "error" && (
        <ErrorConReintento
          mensaje={datos.mensaje}
          onReintentar={datos.recargar}
          reintentando={datos.recargando}
        />
      )}
      {!parametro && (
        <ErrorConReintento
          mensaje="No encontramos ese reporte."
          onReintentar={() => undefined}
        />
      )}
      {datos.estado === "listo" && (
        <article className="ad-casos-ficha" aria-labelledby={tituloId}>
          <h3 id={tituloId}>Reporte</h3>
          <p>{MOTIVOS[datos.datos.motivo] ?? datos.datos.motivo}</p>
          {datos.datos.comentario && <p>{datos.datos.comentario}</p>}
          <p>
            {datos.datos.sesion.modulo} · Sesión {datos.datos.sesion.numero} de{" "}
            {datos.datos.sesion.total}
          </p>
          <p>
            <time dateTime={datos.datos.sesion.iniciaEn}>
              {FECHA.format(new Date(datos.datos.sesion.iniciaEn))}
            </time>
          </p>
          <p>
            {datos.datos.sesion.builder} · {datos.datos.sesion.profesional}
          </p>
          <p>
            Pago:{" "}
            {formatear({
              centavos: datos.datos.pago.monto,
              moneda: datos.datos.pago.moneda,
            })}{" "}
            · {PAGO[datos.datos.pago.estado] ?? datos.datos.pago.estado}
          </p>

          {listo ? (
            <Aviso tono="ok">
              <strong>Decisión guardada.</strong> <span>{listo.efecto}</span>{" "}
              <span>Avisamos a los dos.</span>
            </Aviso>
          ) : (
            <form className="ad-casos-forma" onSubmit={resolver}>
              <fieldset className="ad-casos-decisiones">
                <legend>Decisión</legend>
                {DECISIONES.map((opcion) => {
                  const efectoId = `${tituloId}-${opcion.id}`;
                  return (
                    <div key={opcion.id} className="ad-casos-opcion">
                      <label>
                        <input
                          type="radio"
                          name="decision"
                          value={opcion.id}
                          checked={decision === opcion.id}
                          aria-describedby={efectoId}
                          onChange={() => {
                            setDecision(opcion.id);
                            setErrorDecision(null);
                          }}
                        />
                        <span>{opcion.titulo}</span>
                      </label>
                      <p id={efectoId}>{opcion.efecto}</p>
                    </div>
                  );
                })}
              </fieldset>
              {errorDecision && <p role="alert">{errorDecision}</p>}
              <Campo
                etiqueta="Motivo de la decisión"
                error={errorMotivo ?? undefined}
              >
                {(control) => (
                  <textarea
                    {...control}
                    rows={3}
                    value={motivo}
                    onChange={(evento) => setMotivo(evento.target.value)}
                  />
                )}
              </Campo>
              {error && <p role="alert">{error}</p>}
              <Boton type="submit" ocupado={ocupado}>
                Resolver
              </Boton>
            </form>
          )}
        </article>
      )}
    </div>
  );
}
