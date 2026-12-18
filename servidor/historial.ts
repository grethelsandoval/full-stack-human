/**
 * Lectura del historial. Las filas no se editan ni se borran: la base lo
 * rechaza y aquí no hay ruta que lo intente.
 */
import { formatear, type Moneda } from "../src/dominio/pagos.ts";
import { noValido } from "./comun/errores.ts";
import type { Contexto } from "./comun/tipos.ts";

export const POR_PAGINA = 20;

const FILTROS = {
  precio: `accion in ('precio.cambiar', 'precio.activar', 'precio.desactivar', 'pago_profesional.cambiar')`,
  alta: `accion in ('profesional.invitar', 'profesional.reactivar')`,
  baja: `accion = 'profesional.baja'`,
  modulo: `accion = 'modulo.publicar'`,
} as const;

type Filtro = keyof typeof FILTROS;

const ESTADOS: Record<string, string> = {
  invitada: "Invitada",
  activa: "Activa",
  baja: "Baja",
  en_revision: "En revisión",
  publicada: "Publicada",
  devuelta: "Devuelta",
  borrador: "Borrador",
  valido: "Válido",
  anulado: "Anulado",
};

const CAPAS: Record<string, string> = {
  runtime: "Runtime",
  api: "API",
  merge: "Merge",
  firewall: "Firewall",
  fork: "Fork",
};

const ETIQUETAS: Record<string, string> = {
  "pago_profesional.cambiar": "Cambió lo que recibe la profesional",
  "profesional.invitar": "Agregó a una profesional",
  "profesional.reactivar": "Volvió a invitar a una profesional",
  "profesional.baja": "Dio de baja a una profesional",
  "modulo.publicar": "Publicó una versión de módulo",
};

export interface CambioVista {
  id: string;
  quien: string;
  rol: string | null;
  accion: string;
  que: string;
  objeto: string;
  antes: unknown;
  despues: unknown;
  antesTexto: string;
  despuesTexto: string;
  en: string;
}

interface Fila {
  id: string;
  quien: string | null;
  rol: string | null;
  accion: string;
  objeto: string;
  antes: unknown;
  despues: unknown;
  en: Date | string;
  nombre: string | null;
}

function monedaDe(objeto: string): Moneda {
  return objeto.split("/")[1]?.toUpperCase() === "ARS" ? "ARS" : "BOB";
}

function queDe(accion: string, objeto: string) {
  if (accion === "precio.cambiar") {
    return monedaDe(objeto) === "ARS"
      ? "Cambió el precio en ARS"
      : "Cambió el precio en Bs";
  }
  if (accion === "precio.activar" || accion === "precio.desactivar") {
    const verbo = accion === "precio.activar" ? "Activó" : "Desactivó";
    return monedaDe(objeto) === "ARS"
      ? `${verbo} pesos argentinos`
      : `${verbo} bolivianos`;
  }
  return ETIQUETAS[accion] ?? accion;
}

function quienDe(nombre: string | null, rol: string | null) {
  const limpio = nombre?.trim();
  if (limpio) return limpio;
  if (rol === "administracion") return "Administración";
  if (rol === "profesional") return "Profesional";
  if (rol === "builder") return "Builder";
  return "Sistema";
}

function textoDe(valor: unknown, objeto: string) {
  if (valor === null || typeof valor !== "object" || Array.isArray(valor)) {
    return "Sin registro";
  }
  const datos = valor as Record<string, unknown>;
  const partes: string[] = [];
  if ("centavos" in datos) {
    if (datos.centavos == null) partes.push("Sin precio");
    else if (typeof datos.centavos === "number") {
      partes.push(formatear({ centavos: datos.centavos, moneda: monedaDe(objeto) }));
    }
  }
  if (typeof datos.activa === "boolean") {
    partes.push(datos.activa ? "Activa" : "Desactivada");
  }
  if (typeof datos.estado === "string") {
    partes.push(ESTADOS[datos.estado] ?? datos.estado);
  }
  if (typeof datos.capa === "string") {
    partes.push(`Capa ${CAPAS[datos.capa] ?? datos.capa}`);
  }
  return partes.length > 0 ? partes.join(" · ") : "Sin registro";
}

function leerFiltro(valor: string | null): Filtro | null {
  if (valor === null || valor === "" || valor === "todo") return null;
  if (Object.hasOwn(FILTROS, valor)) return valor as Filtro;
  throw noValido("Ese filtro no existe.");
}

function leerPagina(valor: string | null, paginas: number) {
  if (valor === null || valor === "") return 1;
  if (!/^[1-9]\d*$/.test(valor)) throw noValido("La página no es válida.");
  const pagina = Number(valor);
  const tope = Math.max(paginas, 1);
  if (pagina > tope) throw noValido("La página no es válida.");
  return pagina;
}

function vista(fila: Fila): CambioVista {
  return {
    id: fila.id,
    quien: quienDe(fila.nombre, fila.rol),
    rol: fila.rol,
    accion: fila.accion,
    que: queDe(fila.accion, fila.objeto),
    objeto: fila.objeto,
    antes: fila.antes,
    despues: fila.despues,
    antesTexto: textoDe(fila.antes, fila.objeto),
    despuesTexto: textoDe(fila.despues, fila.objeto),
    en: new Date(fila.en).toISOString(),
  };
}

/** Cambios de lo más nuevo a lo más viejo, con filtro y páginas. */
export async function listar(
  { db }: Contexto,
  consulta: URLSearchParams,
): Promise<{
  cambios: CambioVista[];
  pagina: number;
  paginas: number;
  total: number;
}> {
  const filtro = leerFiltro(consulta.get("filtro"));
  const donde = filtro ? `where ${FILTROS[filtro]}` : "";
  const [cuenta] = await db.consultar<{ n: number }>(
    `select count(*)::int as n from cambios ${donde}`,
  );
  const total = Number(cuenta?.n ?? 0);
  const paginas = total === 0 ? 1 : Math.ceil(total / POR_PAGINA);
  const pagina = leerPagina(consulta.get("pagina"), paginas);
  const filas = await db.consultar<Fila>(
    `select c.id, c.quien, c.rol, c.accion, c.objeto, c.antes, c.despues, c.en,
            p.nombre
     from cambios c
     left join personas p on p.id::text = c.quien
     ${donde}
     order by c.en desc, c.id desc
     limit $1 offset $2`,
    [POR_PAGINA, (pagina - 1) * POR_PAGINA],
  );
  return {
    cambios: filas.map(vista),
    pagina,
    paginas,
    total,
  };
}
