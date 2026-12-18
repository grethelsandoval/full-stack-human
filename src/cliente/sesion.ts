/**
 * La sesión de Pollar en el navegador: entrar con Google, salir y el token
 * para `/api`. Sin `VITE_POLLAR_PUBLISHABLE_KEY` no hay sesión.
 */
import { PollarClient, type AuthState } from "@pollar/core";

let cliente: PollarClient | null = null;
let claveUsada: string | undefined;

/** Hay una clave pública de Pollar. */
export const configurada = () =>
  Boolean(import.meta.env.VITE_POLLAR_PUBLISHABLE_KEY);

/**
 * El mismo cliente que usa el `PollarProvider` del modo servidor. Así la
 * sesión con la que se entra es la que después puede firmar.
 */
export function clientePollar(): PollarClient | null {
  return obtener();
}

function obtener(): PollarClient | null {
  const clave = import.meta.env.VITE_POLLAR_PUBLISHABLE_KEY;
  if (typeof clave !== "string" || clave === "") {
    cliente = null;
    claveUsada = undefined;
    return null;
  }
  if (!cliente || claveUsada !== clave) {
    claveUsada = clave;
    // Este build solo usa testnet (D5). El SDK, si no se le dice, también.
    cliente = new PollarClient({ apiKey: clave, stellarNetwork: "testnet" });
  }
  return cliente;
}

/**
 * Abre Google. La promesa sigue hasta que la sesión queda lista o falla, para
 * que el botón mantenga su estado de carga. Si la persona cierra la ventana,
 * Pollar informa `LOGIN_TIMEOUT`: es el ingreso cancelado de siempre.
 */
export async function entrar(): Promise<void> {
  const pollar = obtener();
  if (!pollar) throw new Error("El ingreso estará disponible pronto.");
  let quitar = () => {};
  const listo = new Promise<void>((resolver, rechazar) => {
    let primero = true;
    quitar = pollar.onAuthStateChange((estado) => {
      if (primero) {
        primero = false;
        return;
      }
      if (estado.step === "authenticated") {
        quitar();
        resolver();
        return;
      }
      if (estado.step === "error") {
        quitar();
        rechazar(errorDeIngreso(estado));
      }
    });
  });
  pollar.login({ provider: "google" });
  await listo;
}

function errorDeIngreso(estado: Extract<AuthState, { step: "error" }>) {
  if (estado.errorCode === "LOGIN_TIMEOUT") {
    return new DOMException("Ingreso cancelado.", "AbortError");
  }
  return new Error("No se pudo entrar. Vuelve a intentarlo.");
}

/** Cierra la sesión en este navegador. No falla si ya estaba cerrada. */
export async function salir(): Promise<void> {
  const pollar = obtener();
  if (!pollar) return;
  await pollar.logout();
}

/** El token de acceso vigente, o `null` sin sesión. */
export async function token(): Promise<string | null> {
  const pollar = obtener();
  if (!pollar) return null;
  const estado = pollar.getAuthState();
  if (estado.step !== "authenticated") return null;
  return estado.session.token.accessToken || null;
}

/** Quién tiene la sesión de Pollar en este navegador. */
export interface CuentaAuth {
  id: string;
  correo: string;
  /** El que entrega Google, para proponerlo en el primer acceso. */
  nombre: string;
}

function cuentaDe(pollar: PollarClient): CuentaAuth | null {
  const estado = pollar.getAuthState();
  if (estado.step !== "authenticated") return null;
  const id = estado.session.user.id || estado.session.userId || "";
  if (!id) return null;
  const perfil = pollar.getUserProfile();
  const nombre = [perfil?.first_name, perfil?.last_name]
    .filter((parte): parte is string => typeof parte === "string" && parte.trim() !== "")
    .map((parte) => parte.trim())
    .join(" ");
  return {
    id,
    correo: (perfil?.mail ?? "").trim().toLowerCase(),
    nombre,
  };
}

/** La cuenta de ahora, o `null` si nadie entró o no hay clave. */
export async function cuenta(): Promise<CuentaAuth | null> {
  const pollar = obtener();
  if (!pollar) return null;
  return cuentaDe(pollar);
}

/**
 * Avisa al entrar, al salir y al cambiar de cuenta. La primera vez avisa con
 * la cuenta de ahora. Sin clave, avisa `null` y no escucha nada.
 */
export function observar(aviso: (cuenta: CuentaAuth | null) => void): () => void {
  const pollar = obtener();
  if (!pollar) {
    aviso(null);
    return () => {};
  }
  return pollar.onAuthStateChange(() => {
    aviso(cuentaDe(pollar));
  });
}
