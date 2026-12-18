import type { SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import type { EstadoSesion } from "./rutas";

/** Cierre de la sesión abierta si no hay actividad. */
export const INACTIVIDAD_MS = 15 * 60 * 1000;

const CLAVE_PASE = "fsh.pase.vincular";

export type PasoIngreso =
  | { paso: "google"; disponible: boolean }
  | { paso: "alta"; disponible: true }
  | { paso: "codigo"; factorId: string; disponible: true }
  | { paso: "listo"; disponible: true };

export interface FactorNuevo {
  id: string;
  qr: string;
  secreto: string;
}

/** Lo que la página de ingreso necesita de la cuenta. Las pruebas pasan una doble. */
export interface PuertaDeIngreso {
  leer(): Promise<PasoIngreso>;
  entrarConGoogle(): Promise<void>;
  inscribir(): Promise<FactorNuevo>;
  confirmar(codigo: string, factorId: string): Promise<void>;
  token(): Promise<string | null>;
  salir(): Promise<void>;
  vincular(pase: string): Promise<void>;
  comprobar(): Promise<"ok" | "sin-acceso" | "cerrada">;
}

let cliente: Promise<SupabaseClient | null> | undefined;

function configurada() {
  return Boolean(
    import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY,
  );
}

function obtener(): Promise<SupabaseClient | null> {
  cliente ??= configurada()
    ? import("@supabase/supabase-js").then(({ createClient }) =>
        createClient(
          import.meta.env.VITE_SUPABASE_URL as string,
          import.meta.env.VITE_SUPABASE_ANON_KEY as string,
        ),
      )
    : Promise.resolve(null);
  return cliente;
}

async function exigirCliente() {
  const supabase = await obtener();
  if (!supabase) throw new Error("El ingreso estará disponible pronto.");
  return supabase;
}

async function leerError(respuesta: Response): Promise<string> {
  const cuerpo = (await respuesta.json().catch(() => null)) as {
    error?: { mensaje?: unknown };
  } | null;
  const mensaje = cuerpo?.error?.mensaje;
  return typeof mensaje === "string" ? mensaje : "";
}

/**
 * Lee `#pase=…`, lo guarda fuera de la dirección y lo quita del fragmento.
 * Así sobrevive al salto a Google y no viaja en la consulta.
 */
export function tomarPaseDelFragmento(): string | null {
  const bruto = window.location.hash.startsWith("#")
    ? window.location.hash.slice(1)
    : "";
  const params = new URLSearchParams(bruto);
  const delFragmento = params.get("pase");
  if (delFragmento !== null) {
    params.delete("pase");
    const resto = params.toString();
    const limpia = `${window.location.pathname}${window.location.search}${resto ? `#${resto}` : ""}`;
    window.history.replaceState(window.history.state, "", limpia);
    if (delFragmento.trim() !== "") {
      sessionStorage.setItem(CLAVE_PASE, delFragmento);
    }
    return delFragmento.trim() === "" ? null : delFragmento;
  }
  return sessionStorage.getItem(CLAVE_PASE);
}

export function olvidarPase() {
  sessionStorage.removeItem(CLAVE_PASE);
}

export const puertaReal: PuertaDeIngreso = {
  async leer() {
    const supabase = await obtener();
    if (!supabase) return { paso: "google", disponible: false };
    const { data } = await supabase.auth.getSession();
    if (!data.session) return { paso: "google", disponible: true };
    const { data: nivel } =
      await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (nivel?.currentLevel === "aal2") return { paso: "listo", disponible: true };
    const { data: factores, error } = await supabase.auth.mfa.listFactors();
    if (error) {
      throw new Error("No pudimos preparar el segundo paso. Inténtalo otra vez.");
    }
    const factorId = factores.totp[0]?.id;
    if (factorId) return { paso: "codigo", factorId, disponible: true };
    return { paso: "alta", disponible: true };
  },

  async entrarConGoogle() {
    const supabase = await exigirCliente();
    const volver = `${window.location.origin}${window.location.pathname}${window.location.search}`;
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: volver },
    });
    if (error) throw new Error("No se pudo entrar. Vuelve a intentarlo.");
  },

  async inscribir() {
    const supabase = await exigirCliente();
    const { data: lista } = await supabase.auth.mfa.listFactors();
    for (const factor of lista?.all ?? []) {
      if (factor.factor_type === "totp" && factor.status !== "verified") {
        await supabase.auth.mfa.unenroll({ factorId: factor.id });
      }
    }
    const { data, error } = await supabase.auth.mfa.enroll({
      factorType: "totp",
      friendlyName: "Full Stack Human",
    });
    if (error || !data.totp) {
      throw new Error("No pudimos preparar el segundo paso. Inténtalo otra vez.");
    }
    return { id: data.id, qr: data.totp.qr_code, secreto: data.totp.secret };
  },

  async confirmar(codigo, factorId) {
    const supabase = await exigirCliente();
    const { error } = await supabase.auth.mfa.challengeAndVerify({
      factorId,
      code: codigo,
    });
    if (error) throw new Error("El código no es correcto. Inténtalo otra vez.");
  },

  async token() {
    const supabase = await obtener();
    if (!supabase) return null;
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token ?? null;
  },

  async salir() {
    const supabase = await obtener();
    await supabase?.auth.signOut({ scope: "local" });
    olvidarPase();
  },

  async vincular(pase) {
    const acceso = await puertaReal.token();
    if (!acceso) {
      throw new Error(
        "Esta cuenta no tiene acceso. Entra desde tu panel de la app.",
      );
    }
    const respuesta = await fetch("/api/vincular", {
      method: "POST",
      headers: {
        authorization: `Bearer ${acceso}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ pase }),
    });
    if (!respuesta.ok) {
      const mensaje = await leerError(respuesta);
      if (mensaje === "Tu sesión se cerró") fijarSesion("cerrada");
      throw new Error(
        mensaje || "Esta cuenta no tiene acceso. Entra desde tu panel de la app.",
      );
    }
    olvidarPase();
  },

  async comprobar() {
    const acceso = await puertaReal.token();
    if (!acceso) return "sin-acceso";
    const respuesta = await fetch("/api/alumnos", {
      headers: { authorization: `Bearer ${acceso}` },
    });
    if (respuesta.ok) return "ok";
    const mensaje = await leerError(respuesta);
    if (mensaje === "Tu sesión se cerró") return "cerrada";
    return "sin-acceso";
  },
};

let estadoActual: EstadoSesion = "sin-sesion";
const oyentes = new Set<(estado: EstadoSesion) => void>();

export function fijarSesion(estado: EstadoSesion) {
  estadoActual = estado;
  for (const oir of oyentes) oir(estado);
}

/** Sesión de la profesional. Sin el segundo paso, el sitio no muestra datos. */
export function useSesion(): EstadoSesion {
  const [estado, setEstado] = useState(estadoActual);

  useEffect(() => {
    oyentes.add(setEstado);
    return () => {
      oyentes.delete(setEstado);
    };
  }, []);

  useEffect(() => {
    if (estado !== "activa") return;
    let temporizador = 0;
    const vencer = () => {
      fijarSesion("cerrada");
      void puertaReal.salir();
    };
    const rearmar = () => {
      window.clearTimeout(temporizador);
      temporizador = window.setTimeout(vencer, INACTIVIDAD_MS);
    };
    rearmar();
    const eventos = ["pointerdown", "keydown"] as const;
    for (const nombre of eventos) window.addEventListener(nombre, rearmar);
    return () => {
      window.clearTimeout(temporizador);
      for (const nombre of eventos) window.removeEventListener(nombre, rearmar);
    };
  }, [estado]);

  return estado;
}
