import { useState } from "react";
import { Boton, Carita } from "../../ui";
import { clasificarErrorIngreso, type ResultadoIngreso } from "../datos/cuenta";
import { Alert } from "../ui";
import "../estilos/acceso.css";

function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.2l7.9 6.2C12.4 13.7 17.7 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z"
      />
      <path
        fill="#FBBC05"
        d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.2C.9 16.5 0 20.1 0 24s.9 7.5 2.6 10.8l7.9-6.2z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.2-13.5-10l-7.9 6.2C6.6 42.6 14.6 48 24 48z"
      />
    </svg>
  );
}

type Estado = "inicio" | "entrando" | ResultadoIngreso;

/**
 * Ingreso con Google (tablero A): la portada y los estados de «Si algo sale
 * distinto»: cancelado, sin conexión y sesión cerrada.
 */
export default function Login({
  onLogin,
  configured,
  cerroSesion = false,
}: {
  onLogin: () => Promise<void> | void;
  configured: boolean;
  cerroSesion?: boolean;
}) {
  const [estado, setEstado] = useState<Estado>("inicio");

  async function entrar() {
    setEstado("entrando");
    try {
      await onLogin();
      setEstado("inicio");
    } catch (causa) {
      setEstado(clasificarErrorIngreso(causa));
    }
  }

  const entrando = estado === "entrando";
  const botonGoogle = (
    <Boton
      className="fa-acceso-google"
      onClick={() => void entrar()}
      disabled={!configured}
      ocupado={entrando}
    >
      {!entrando && <GoogleMark />} Continuar con Google
    </Boton>
  );

  if (typeof estado === "object" && estado.tipo !== "error") {
    const cancelado = estado.tipo === "cancelado";
    return (
      <main className="fa-main fa-acceso">
        <div className="fa-acceso-aviso">
          <Carita
            emocion={cancelado ? "calma" : "sin-conexion"}
            alt={cancelado ? "Carita tranquila, respirando" : undefined}
            ancho={200}
          />
          <div className="fa-acceso-texto">
            <h1 className="fa-acceso-titulo">
              {cancelado ? "Ingreso cancelado" : "Se cortó la conexión"}
            </h1>
            <p className="fa-acceso-lead">
              {cancelado
                ? "Vuelve a intentarlo cuando quieras."
                : "No perdiste nada. Revisa tu internet y vuelve a intentarlo."}
            </p>
            {cancelado ? (
              botonGoogle
            ) : (
              <Boton onClick={() => void entrar()}>Reintentar</Boton>
            )}
          </div>
        </div>
      </main>
    );
  }

  if (cerroSesion && estado === "inicio") {
    return (
      <main className="fa-main fa-acceso">
        <div className="fa-acceso-aviso">
          <Carita emocion="saluda" ancho={200} />
          <div className="fa-acceso-texto">
            <h1 className="fa-acceso-titulo">Cerraste tu sesión</h1>
            <p className="fa-acceso-lead">
              Tu avance queda guardado. ¡Hasta pronto!
            </p>
            {botonGoogle}
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="fa-main fa-acceso">
      <div className="fa-acceso-portada">
        <Carita emocion="saluda" ancho={240} />
        <div className="fa-acceso-texto">
          <p className="fa-acceso-marca">
            <img
              src="/brand/fsh-simbolo-color-light.svg"
              alt=""
              width={54}
              height={29}
            />
            Full Stack Human
          </p>
          <h1 className="fa-acceso-titulo fa-acceso-titulo--grande">
            Tu arquitectura técnica ya es fuerte. Ahora fortalece tu
            arquitectura humana.
          </h1>
          {!configured && (
            <Alert tone="error">
              Falta configurar <code>VITE_POLLAR_PUBLISHABLE_KEY</code>. El
              inicio de sesión con Google se activa al definir la clave de
              Pollar.
            </Alert>
          )}
          {typeof estado === "object" && (
            <Alert tone="error">{estado.mensaje}</Alert>
          )}
          {botonGoogle}
          <p className="fa-acceso-lead">
            Sin contraseñas ni instalaciones. Funciona en tu celular y en tu
            computador.
          </p>
        </div>
      </div>
    </main>
  );
}
