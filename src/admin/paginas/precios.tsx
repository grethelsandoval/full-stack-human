import { type FormEvent, useState } from "react";
import { formatear, type Moneda } from "../../dominio/pagos";
import type { PropsPagina } from "../../panel/Marco";
import { ErrorDePeticion, useDatos } from "../../panel/usarDatos";
import {
  Aviso,
  Boton,
  Campo,
  Cargando,
  Dialogo,
  ErrorConReintento,
} from "../../ui";
import "./precios.css";

interface MonedaVista {
  moneda: Moneda;
  centavos: number | null;
  activa: boolean;
  actualizadoEn: string | null;
}

interface ProfesionalVista {
  centavos: number | null;
  actualizadoEn: string | null;
}

interface ComisionVista {
  porcentaje: number | null;
  actualizadoEn: string | null;
}

interface Vista {
  monedas: MonedaVista[];
  /** USDC va aparte: la lista de bolivianos y pesos no cambia. */
  usdc: MonedaVista;
  comision: ComisionVista;
  profesional: ProfesionalVista;
}

type Edicion =
  | { tipo: "precio"; moneda: MonedaVista }
  | { tipo: "profesional"; profesional: ProfesionalVista };

type Resultado = { tono: "ok" | "error"; texto: string };

const NOMBRE: Record<Moneda, string> = {
  BOB: "Bolivianos (Bs)",
  ARS: "Pesos argentinos (ARS)",
  USDC: "USDC",
};

const UNIDAD: Record<Moneda, string> = { BOB: "Bs", ARS: "ARS", USDC: "USDC" };

const EN_PALABRAS: Record<Moneda, string> = {
  BOB: "bolivianos",
  ARS: "pesos argentinos",
  USDC: "USDC",
};

const INESPERADO = "No pudimos guardar el cambio. Inténtalo otra vez.";

const AYUDA_COMISION =
  "La profesional recibe el resto del pago de cada sesión en USDC.";

const PAUSA =
  "Los builders ven «Los pagos están en pausa» y no se les cobra nada.";

function textoPrecio(moneda: Moneda, centavos: number | null) {
  return centavos === null ? "Sin precio" : formatear({ centavos, moneda });
}

function textoProfesional(centavos: number | null) {
  return centavos === null
    ? "Por definir"
    : formatear({ centavos, moneda: "BOB" });
}

function textoComision(porcentaje: number | null) {
  return porcentaje === null ? "" : String(porcentaje).replace(".", ",");
}

const mensajeDe = (error: unknown) =>
  error instanceof ErrorDePeticion ? error.message : INESPERADO;

export default function Precios({ pedir }: PropsPagina) {
  const datos = useDatos<Vista>(pedir, "/api/admin/precios");
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [edicion, setEdicion] = useState<Edicion | null>(null);
  const [errorMoneda, setErrorMoneda] = useState<{
    moneda: Moneda;
    texto: string;
  } | null>(null);
  const [ocupado, setOcupado] = useState<Moneda | null>(null);

  async function alActivar(moneda: MonedaVista) {
    if (datos.estado !== "listo") return;
    setErrorMoneda(null);
    setResultado(null);
    setOcupado(moneda.moneda);
    try {
      const guardada = await pedir<MonedaVista>(
        `/api/admin/precios/${moneda.moneda}/activa`,
        {
          metodo: "POST",
          cuerpo: {
            activa: !moneda.activa,
            visto: {
              centavos: moneda.centavos,
              activa: moneda.activa,
              actualizadoEn: moneda.actualizadoEn,
            },
          },
        },
      );
      const otraActiva = datos.datos.monedas.some(
        (item) => item.moneda !== moneda.moneda && item.activa,
      );
      if (guardada.activa || otraActiva) {
        const nombre = NOMBRE[moneda.moneda];
        setResultado({
          tono: "ok",
          texto: moneda.activa
            ? `Desactivaste ${nombre}. Vale para los pagos nuevos.`
            : `Activaste ${nombre}. Vale para los pagos nuevos.`,
        });
      }
    } catch (error) {
      if (error instanceof ErrorDePeticion && error.estado === 422) {
        setErrorMoneda({ moneda: moneda.moneda, texto: error.message });
      } else {
        setResultado({ tono: "error", texto: mensajeDe(error) });
      }
    } finally {
      setOcupado(null);
      datos.recargar();
    }
  }

  return (
    <div className="ad-precios">
      <h2>Precios</h2>
      {resultado && <Aviso tono={resultado.tono}>{resultado.texto}</Aviso>}
      {datos.estado === "cargando" && <Cargando />}
      {datos.estado === "error" && (
        <ErrorConReintento
          mensaje={datos.mensaje}
          onReintentar={datos.recargar}
          reintentando={datos.recargando}
        />
      )}
      {datos.estado === "listo" && (
        <Contenido
          vista={datos.datos}
          errorMoneda={errorMoneda}
          ocupado={ocupado}
          onCambiarPrecio={(moneda) => {
            setResultado(null);
            setErrorMoneda(null);
            setEdicion({ tipo: "precio", moneda });
          }}
          onActivar={(moneda) => void alActivar(moneda)}
          pedir={pedir}
          onCambiarMonto={() => {
            setResultado(null);
            setEdicion({
              tipo: "profesional",
              profesional: datos.datos.profesional,
            });
          }}
          onComisionGuardada={(texto) => {
            setResultado({ tono: "ok", texto });
            datos.recargar();
          }}
          onRechazo={(texto) => {
            setResultado({ tono: "error", texto });
            datos.recargar();
          }}
        />
      )}
      {edicion && (
        <DialogoEdicion
          edicion={edicion}
          pedir={pedir}
          onCerrar={() => setEdicion(null)}
          onGuardado={(texto) => {
            setEdicion(null);
            setResultado({ tono: "ok", texto });
            datos.recargar();
          }}
          onRechazo={(texto) => {
            setEdicion(null);
            setResultado({ tono: "error", texto });
            datos.recargar();
          }}
        />
      )}
    </div>
  );
}

function Contenido({
  vista,
  errorMoneda,
  ocupado,
  pedir,
  onCambiarPrecio,
  onActivar,
  onCambiarMonto,
  onComisionGuardada,
  onRechazo,
}: {
  vista: Vista;
  errorMoneda: { moneda: Moneda; texto: string } | null;
  ocupado: Moneda | null;
  pedir: PropsPagina["pedir"];
  onCambiarPrecio: (moneda: MonedaVista) => void;
  onActivar: (moneda: MonedaVista) => void;
  onCambiarMonto: () => void;
  onComisionGuardada: (texto: string) => void;
  onRechazo: (texto: string) => void;
}) {
  const monedas = [...vista.monedas, vista.usdc];
  const algunaActiva = monedas.some((moneda) => moneda.activa);
  const profesional = textoProfesional(vista.profesional.centavos);
  return (
    <>
      {!algunaActiva && (
        <p className="ad-precios-pausa" role="alert">
          <strong>No hay ninguna moneda activa.</strong> {PAUSA}
        </p>
      )}
      <div className="ad-precios-monedas">
        {monedas.map((moneda) => {
          const tituloId = `precio-${moneda.moneda}`;
          const error =
            errorMoneda?.moneda === moneda.moneda ? errorMoneda.texto : null;
          return (
            <article
              key={moneda.moneda}
              className="ad-precios-moneda"
              aria-labelledby={tituloId}
            >
              <div className="ad-precios-moneda-cabecera">
                <h3 id={tituloId}>{NOMBRE[moneda.moneda]}</h3>
                <span
                  className={
                    moneda.activa
                      ? "ad-precios-estado ad-precios-estado--activa"
                      : "ad-precios-estado"
                  }
                >
                  <span aria-hidden="true">{moneda.activa ? "✓ " : "○ "}</span>
                  <span>{moneda.activa ? "Activa" : "Desactivada"}</span>
                </span>
              </div>
              <p className="ad-precios-monto">
                {textoPrecio(moneda.moneda, moneda.centavos)}
              </p>
              <p className="ad-precios-nota">por sesión, en todos los módulos</p>
              {error && (
                <p className="ad-precios-error" role="alert">
                  {error}
                </p>
              )}
              <div className="ad-precios-acciones">
                <Boton
                  variante="secundario"
                  onClick={() => onCambiarPrecio(moneda)}
                >
                  Cambiar precio
                </Boton>
                <Boton
                  variante="secundario"
                  ocupado={ocupado === moneda.moneda}
                  onClick={() => onActivar(moneda)}
                >
                  {moneda.activa ? "Desactivar" : "Activar"}
                </Boton>
              </div>
            </article>
          );
        })}
      </div>
      <FormularioComision
        comision={vista.comision}
        pedir={pedir}
        onGuardado={onComisionGuardada}
        onRechazo={onRechazo}
      />
      <section className="ad-precios-profesional" aria-labelledby="precio-prof">
        <h3 id="precio-prof">Lo que recibe la profesional</h3>
        <div className="ad-precios-profesional-fila">
          <p className="ad-precios-monto">
            {vista.profesional.centavos === null ? (
              "Por definir"
            ) : (
              <>
                {profesional} <span className="ad-precios-por">por sesión</span>
              </>
            )}
          </p>
          <Boton variante="secundario" onClick={onCambiarMonto}>
            Cambiar monto
          </Boton>
        </div>
        <p className="ad-precios-nota">
          Es el mismo monto fijo en bolivianos, sin importar en qué moneda pagó
          el builder.
        </p>
      </section>
      <p className="ad-precios-vale">
        Cada cambio vale para los pagos nuevos. Lo que ya se pagó conserva su
        precio y su moneda.
      </p>
    </>
  );
}

function FormularioComision({
  comision,
  pedir,
  onGuardado,
  onRechazo,
}: {
  comision: ComisionVista;
  pedir: PropsPagina["pedir"];
  onGuardado: (texto: string) => void;
  onRechazo: (texto: string) => void;
}) {
  const [texto, setTexto] = useState(textoComision(comision.porcentaje));
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function confirmar(evento: FormEvent) {
    evento.preventDefault();
    setEnviando(true);
    try {
      await pedir("/api/admin/precios/comision", {
        metodo: "POST",
        cuerpo: { texto, visto: comision },
      });
      setEnviando(false);
      onGuardado("Comisión guardada.");
    } catch (fallo) {
      setEnviando(false);
      if (fallo instanceof ErrorDePeticion && fallo.estado === 422) {
        setError(fallo.message);
        return;
      }
      onRechazo(mensajeDe(fallo));
    }
  }

  return (
    <section className="ad-precios-profesional">
      <form
        className="ad-precios-dialogo"
        onSubmit={(evento) => void confirmar(evento)}
        noValidate
      >
        <Campo
          etiqueta="Comisión de FSH en USDC (%)"
          ayuda={AYUDA_COMISION}
          error={error}
        >
          {(control) => (
            <input
              {...control}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              value={texto}
              onChange={(evento) => {
                setTexto(evento.target.value);
                if (error) setError(null);
              }}
            />
          )}
        </Campo>
        <div className="ad-precios-dialogo-acciones">
          <Boton type="submit" ocupado={enviando}>
            Guardar
          </Boton>
        </div>
      </form>
    </section>
  );
}

function DialogoEdicion({
  edicion,
  pedir,
  onCerrar,
  onGuardado,
  onRechazo,
}: {
  edicion: Edicion;
  pedir: PropsPagina["pedir"];
  onCerrar: () => void;
  onGuardado: (texto: string) => void;
  onRechazo: (texto: string) => void;
}) {
  const [texto, setTexto] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const precio = edicion.tipo === "precio";
  const moneda = precio ? edicion.moneda.moneda : "BOB";
  const actual = precio
    ? textoPrecio(edicion.moneda.moneda, edicion.moneda.centavos)
    : textoProfesional(edicion.profesional.centavos);
  const titulo = precio
    ? `Cambia el precio en ${EN_PALABRAS[moneda]}`
    : "Cambia lo que recibe la profesional";
  const etiqueta = precio
    ? `Precio por sesión, en ${UNIDAD[moneda]}`
    : "Monto por sesión, en Bs";

  async function confirmar(evento: FormEvent) {
    evento.preventDefault();
    setEnviando(true);
    try {
      if (precio) {
        await pedir(`/api/admin/precios/${edicion.moneda.moneda}`, {
          metodo: "POST",
          cuerpo: {
            texto,
            visto: {
              centavos: edicion.moneda.centavos,
              activa: edicion.moneda.activa,
              actualizadoEn: edicion.moneda.actualizadoEn,
            },
          },
        });
        onGuardado(
          "Nuevo precio guardado. Vale para los pagos nuevos de todos los módulos.",
        );
      } else {
        await pedir("/api/admin/precios/profesional", {
          metodo: "POST",
          cuerpo: { texto, visto: edicion.profesional },
        });
        onGuardado(
          "Nuevo monto guardado. Vale para las sesiones que se paguen desde ahora.",
        );
      }
    } catch (fallo) {
      setEnviando(false);
      if (fallo instanceof ErrorDePeticion && fallo.estado === 422) {
        setError(fallo.message);
        return;
      }
      onRechazo(mensajeDe(fallo));
    }
  }

  return (
    <Dialogo titulo={titulo} onCerrar={onCerrar}>
      <form className="ad-precios-dialogo" onSubmit={(e) => void confirmar(e)} noValidate>
        <Campo
          etiqueta={etiqueta}
          ayuda={`Ahora: ${actual}. Vale para los pagos nuevos; lo ya pagado no cambia.`}
          error={error}
        >
          {(control) => (
            <input
              {...control}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder="Escribe el monto"
              value={texto}
              onChange={(evento) => {
                setTexto(evento.target.value);
                if (error) setError(null);
              }}
            />
          )}
        </Campo>
        <div className="ad-precios-dialogo-acciones">
          <Boton type="button" variante="secundario" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton type="submit" ocupado={enviando}>
            Confirmar
          </Boton>
        </div>
      </form>
    </Dialogo>
  );
}
