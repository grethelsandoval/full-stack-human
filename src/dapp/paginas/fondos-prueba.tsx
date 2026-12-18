import { useState } from "react";
import { usePollar } from "@pollar/react";
import { Aviso, Boton } from "../../ui";
import { token } from "../../cliente/sesion";

const AYUDA = "Solo para probar: no es dinero real.";
const BOTON = "Cargar saldo de prueba";
const CARGANDO = "Cargando saldo…";
const LISTO = "Listo: sumamos 1.000 USDC de prueba.";
const FALLO = "No se pudo cargar el saldo. Inténtalo otra vez.";
const FALLO_LINEA = "No se pudo preparar tu cuenta. Inténtalo otra vez.";

type Estado =
  | { tipo: "inicial" }
  | { tipo: "cargando" }
  | { tipo: "hecho" }
  | { tipo: "espera"; segundos: number }
  | { tipo: "error"; mensaje: string };

interface Fallo {
  codigo?: string;
  mensaje?: string;
  segundos?: number;
}

async function pedirSaldo() {
  const acceso = await token().catch(() => null);
  const headers = new Headers({ accept: "application/json" });
  if (acceso) headers.set("authorization", `Bearer ${acceso}`);
  return fetch("/api/fondos-prueba", {
    method: "POST",
    headers,
    cache: "no-store",
  });
}

async function leerFallo(respuesta: Response): Promise<Fallo> {
  try {
    const cuerpo = (await respuesta.json()) as { error?: Fallo };
    return cuerpo.error ?? {};
  } catch {
    return {};
  }
}

/** Botón de saldo de prueba. Solo se monta con la red de testnet. */
export function FondosDePrueba() {
  if (import.meta.env.VITE_STELLAR_RED !== "testnet") return null;
  return <CargarSaldo />;
}

function CargarSaldo() {
  const pollar = usePollar();
  const [estado, setEstado] = useState<Estado>({ tipo: "inicial" });

  async function crearLinea() {
    const emisor = import.meta.env.VITE_USDC_EMISOR;
    if (typeof emisor !== "string" || emisor.trim() === "") {
      setEstado({ tipo: "error", mensaje: FALLO_LINEA });
      return false;
    }
    const resultado = await pollar.setTrustline({
      code: "USDC",
      issuer: emisor.trim(),
    });
    if (resultado.status === "error") {
      setEstado({ tipo: "error", mensaje: FALLO_LINEA });
      return false;
    }
    return true;
  }

  async function cargar(trasLinea: boolean) {
    setEstado({ tipo: "cargando" });
    try {
      const respuesta = await pedirSaldo();
      if (respuesta.ok) {
        setEstado({ tipo: "hecho" });
        return;
      }
      const fallo = await leerFallo(respuesta);
      if (respuesta.status === 409 && fallo.codigo === "sin_linea" && !trasLinea) {
        if (await crearLinea()) await cargar(true);
        return;
      }
      if (
        respuesta.status === 429 &&
        typeof fallo.segundos === "number" &&
        Number.isFinite(fallo.segundos)
      ) {
        setEstado({
          tipo: "espera",
          segundos: Math.max(0, Math.ceil(fallo.segundos)),
        });
        return;
      }
      setEstado({
        tipo: "error",
        mensaje: fallo.mensaje?.trim() || FALLO,
      });
    } catch {
      setEstado({ tipo: "error", mensaje: FALLO });
    }
  }

  const ocupado = estado.tipo === "cargando";
  const textoBoton =
    estado.tipo === "cargando"
      ? CARGANDO
      : estado.tipo === "error"
        ? "Reintentar"
        : BOTON;

  return (
    <div data-testid="fondos-prueba">
      <p className="fa-pagar-nota">{AYUDA}</p>
      {estado.tipo === "hecho" && <Aviso tono="ok">{LISTO}</Aviso>}
      {estado.tipo === "espera" && (
        <Aviso tono="atencion">
          Espera {estado.segundos} segundos para volver a cargar.
        </Aviso>
      )}
      {estado.tipo === "error" && <p role="alert">{estado.mensaje}</p>}
      <div className="fa-pagar-acciones">
        <Boton
          variante="secundario"
          ocupado={ocupado}
          disabled={estado.tipo === "espera"}
          onClick={() => void cargar(false)}
        >
          {textoBoton}
        </Boton>
      </div>
    </div>
  );
}
