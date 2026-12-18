import { useEffect, useRef, useState, type FormEvent } from "react";
import { Boton, Campo } from "../../../src/ui";
import {
  fijarSesion,
  olvidarPase,
  puertaReal,
  tomarPaseDelFragmento,
  type PuertaDeIngreso,
  type PasoIngreso,
  type FactorNuevo,
} from "../sesion";
import "./ingreso.css";

const MENSAJE_SIN_VINCULO =
  "Esta cuenta no tiene acceso. Entra desde tu panel de la app.";
const MENSAJE_CODIGO_CORTO = "Escribe los 6 números.";
const MENSAJE_CODIGO_MALO = "El código no es correcto. Inténtalo otra vez.";

function mismoPaso(a: PasoIngreso, b: PasoIngreso) {
  if (a.paso !== b.paso || a.disponible !== b.disponible) return false;
  if (a.paso === "codigo" && b.paso === "codigo") return a.factorId === b.factorId;
  return true;
}

/** Entrada con Google y el segundo paso. Sin vínculo no se muestra ningún dato. */
export function PaginaIngreso({ puerta = puertaReal }: { puerta?: PuertaDeIngreso } = {}) {
  const [paso, setPaso] = useState<PasoIngreso>({ paso: "google", disponible: false });
  const [factor, setFactor] = useState<FactorNuevo | null>(null);
  const [codigo, setCodigo] = useState("");
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [sinAcceso, setSinAcceso] = useState(false);
  const paseRef = useRef<string | null>(null);

  async function continuar(paseGuardado: string | null) {
    if (paseGuardado) {
      try {
        await puerta.vincular(paseGuardado);
        fijarSesion("activa");
      } catch {
        olvidarPase();
        setSinAcceso(true);
      }
      return;
    }
    const resultado = await puerta.comprobar();
    if (resultado === "ok") fijarSesion("activa");
    else if (resultado === "cerrada") fijarSesion("cerrada");
    else setSinAcceso(true);
  }

  useEffect(() => {
    let vivo = true;
    const tomado = tomarPaseDelFragmento();
    paseRef.current = tomado;
    void (async () => {
      try {
        const actual = await puerta.leer();
        if (!vivo) return;
        if (actual.paso === "alta") {
          const nuevo = await puerta.inscribir();
          if (!vivo) return;
          setFactor(nuevo);
        }
        setPaso((previo) => (mismoPaso(previo, actual) ? previo : actual));
        if (actual.paso === "listo") await continuar(tomado);
      } catch (fallo) {
        if (!vivo) return;
        setError(
          fallo instanceof Error
            ? fallo.message
            : "No pudimos preparar el segundo paso. Inténtalo otra vez.",
        );
      }
    })();
    return () => {
      vivo = false;
    };
    // La puerta de una prueba no cambia durante la vida de la pantalla.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    const limpio = codigo.replace(/\s/g, "");
    if (!/^\d{6}$/.test(limpio)) {
      setError(MENSAJE_CODIGO_CORTO);
      return;
    }
    const factorId = paso.paso === "codigo" ? paso.factorId : factor?.id;
    if (!factorId) return;
    setOcupado(true);
    setError("");
    try {
      await puerta.confirmar(limpio, factorId);
      await continuar(paseRef.current);
    } catch {
      setError(MENSAJE_CODIGO_MALO);
    } finally {
      setOcupado(false);
    }
  }

  async function entrarConGoogle() {
    try {
      await puerta.entrarConGoogle();
    } catch (fallo) {
      setError(
        fallo instanceof Error
          ? fallo.message
          : "No se pudo entrar. Vuelve a intentarlo.",
      );
    }
  }

  async function otraCuenta() {
    await puerta.salir();
    setSinAcceso(false);
    setPaso({ paso: "google", disponible: true });
  }

  const pideCodigo = paso.paso === "codigo" || (paso.paso === "alta" && factor);

  return (
    <section className="pa-ingreso">
      <h1>Sitio de pacientes</h1>
      <p>Este sitio guarda información sensible y es solo para profesionales activas.</p>
      {sinAcceso && (
        <>
          <p role="alert">{MENSAJE_SIN_VINCULO}</p>
          <Boton variante="secundario" onClick={() => void otraCuenta()}>
            Usar otra cuenta
          </Boton>
        </>
      )}
      {!sinAcceso && paso.paso === "google" && !paso.disponible && (
        <p className="pa-tenue">Disponible pronto.</p>
      )}
      {!sinAcceso && paso.paso === "google" && paso.disponible && (
        <>
          {error && <p role="alert">{error}</p>}
          <Boton onClick={() => void entrarConGoogle()}>Entrar con Google</Boton>
        </>
      )}
      {!sinAcceso && pideCodigo && (
        <form className="pa-ingreso-codigo" onSubmit={(evento) => void enviar(evento)}>
          <h2>Confirma que eres tú</h2>
          <p>Este sitio guarda información sensible. Escribe el código de 6 números de tu segundo paso.</p>
          {paso.paso === "alta" && factor && (
            <div className="pa-ingreso-qr">
              <p>La primera vez, agrega este sitio a tu app de códigos.</p>
              <img src={factor.qr} alt="Código QR para configurar el segundo paso" />
              <p>
                Si no puedes escanearlo, escríbelo a mano:{" "}
                <code>{factor.secreto}</code>
              </p>
            </div>
          )}
          <Campo
            etiqueta="Código"
            ayuda="Escribe los 6 números. Sin este paso no puedes entrar."
            error={error || undefined}
          >
            {(control) => (
              <input
                {...control}
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={codigo}
                onChange={(evento) => setCodigo(evento.target.value)}
              />
            )}
          </Campo>
          <Boton type="submit" ocupado={ocupado}>
            Entrar
          </Boton>
        </form>
      )}
    </section>
  );
}
