/** `sin-sesion`: nadie entró. `cerrada`: el servidor cortó la sesión (baja o inactividad). */
export type EstadoSesion = "sin-sesion" | "activa" | "cerrada";

export type Ruta =
  | { nombre: "builders" }
  | { nombre: "carpeta"; codigo: string }
  | { nombre: "accesos" }
  | { nombre: "pruebas"; enlace: string }
  | { nombre: "no-encontrada" };

function decodificar(parte: string): string | null {
  try {
    return decodeURIComponent(parte);
  } catch {
    return null;
  }
}

/** Qué página corresponde a una dirección. */
export function resolverRuta(camino: string): Ruta {
  const partes = camino.split("/").filter(Boolean);
  const [seccion, valor, ...resto] = partes;
  if (partes.length === 0) return { nombre: "builders" };
  if (seccion === "accesos" && partes.length === 1)
    return { nombre: "accesos" };
  if (resto.length === 0 && valor !== undefined) {
    const decodificado = decodificar(valor);
    if (decodificado) {
      if (seccion === "carpeta") {
        return { nombre: "carpeta", codigo: decodificado };
      }
      if (seccion === "pruebas") {
        return { nombre: "pruebas", enlace: decodificado };
      }
    }
  }
  return { nombre: "no-encontrada" };
}

export type Navegar = (camino: string) => void;
