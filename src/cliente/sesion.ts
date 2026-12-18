/**
 * La sesión de Supabase Auth en el navegador: entrar con Google, salir y el
 * token para `/api`. Sin `VITE_SUPABASE_URL` no hay sesión: la app sigue en
 * el modo de prueba.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

let cliente: Promise<SupabaseClient | null> | undefined;

/** Hay un proyecto de Supabase configurado. */
export const configurada = () =>
  Boolean(
    import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY,
  );

// Se carga aparte, solo cuando hace falta.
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

/** Lleva a Google y vuelve a `volverA`. */
export async function entrar(volverA = window.location.href): Promise<void> {
  const supabase = await obtener();
  if (!supabase) throw new Error("El ingreso estará disponible pronto.");
  const { error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: volverA },
  });
  if (error) throw new Error("No se pudo entrar. Vuelve a intentarlo.");
}

/** Cierra la sesión en este navegador. No falla si ya estaba cerrada. */
export async function salir(): Promise<void> {
  const supabase = await obtener();
  await supabase?.auth.signOut({ scope: "local" });
}

/** El token vigente, renovado si hace falta, o `null` sin sesión. */
export async function token(): Promise<string | null> {
  const supabase = await obtener();
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

/** Quién tiene la sesión de Supabase en este navegador. */
export interface CuentaAuth {
  id: string;
  correo: string;
  /** El que entrega Google, para proponerlo en el primer acceso. */
  nombre: string;
}

function cuentaDe(
  session: {
    user: {
      id: string;
      email?: string;
      user_metadata?: { full_name?: unknown; name?: unknown };
    };
  } | null,
): CuentaAuth | null {
  if (!session) return null;
  const { user } = session;
  const meta = user.user_metadata;
  const sugerido = meta?.full_name ?? meta?.name;
  return {
    id: user.id,
    correo: user.email ?? "",
    nombre: typeof sugerido === "string" ? sugerido : "",
  };
}

/** La cuenta de ahora, o `null` si nadie entró o no hay servidor. */
export async function cuenta(): Promise<CuentaAuth | null> {
  const supabase = await obtener();
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return cuentaDe(data.session);
}

/**
 * Avisa al entrar, al salir y al cambiar de cuenta. La primera vez avisa con
 * la cuenta de ahora. Sin servidor, avisa `null` y no escucha nada.
 */
export function observar(aviso: (cuenta: CuentaAuth | null) => void): () => void {
  let cancelado = false;
  let quitar = () => {};
  void obtener().then((supabase) => {
    if (cancelado || !supabase) {
      if (!cancelado) aviso(null);
      return;
    }
    const { data } = supabase.auth.onAuthStateChange((_evento, session) => {
      aviso(cuentaDe(session));
    });
    quitar = () => data.subscription.unsubscribe();
    if (cancelado) quitar();
  });
  return () => {
    cancelado = true;
    quitar();
  };
}
