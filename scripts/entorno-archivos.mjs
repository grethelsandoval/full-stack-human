// Lee los archivos que escribe generar-entorno.mjs. Nunca imprime valores.

import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

export const CARPETA_POR_DEFECTO = join(homedir(), "fsh-entorno");

/** `NOMBRE="valor"` por línea; ignora comentarios y líneas vacías. */
export function leerArchivo(ruta) {
  if (!existsSync(ruta)) throw new Error(`No existe ${ruta}. Créalo con scripts/generar-entorno.mjs.`);
  const valores = {};
  for (const linea of readFileSync(ruta, "utf8").split("\n")) {
    const m = linea.match(/^([A-Z0-9_]+)=(.*)$/);
    if (!m) continue;
    let valor = m[2].trim();
    if (valor.length >= 2 && valor.startsWith('"') && valor.endsWith('"')) valor = valor.slice(1, -1);
    valores[m[1]] = valor;
  }
  return valores;
}

export function leerEntorno(carpeta = CARPETA_POR_DEFECTO) {
  const base = resolve(carpeta);
  return {
    carpeta: base,
    app: leerArchivo(join(base, "app.env")),
    pacientes: leerArchivo(join(base, "pacientes.env")),
  };
}

/** Variables obligatorias de cada sitio. `VITE_SERVIDOR` se enciende al final. */
export const OBLIGATORIAS = {
  app: [
    "DATABASE_URL", "URL_PACIENTES", "FSH_URL_PACIENTES", "VITE_URL_PACIENTES",
    "FSH_PASE_CLAVE_PRIVADA", "FSH_FIRMA_APP_A_PACIENTES", "FSH_FIRMA_PACIENTES_A_APP",
    "FSH_CLAVE_TRABAJOS", "PAGOS_AVISO_CLAVE", "VITE_POLLAR_PUBLISHABLE_KEY", "POLLAR_SECRET_KEY",
    "TRUSTLESS_WORK_API_KEY", "STELLAR_RED", "VITE_STELLAR_RED", "FSH_STELLAR_CLAVE_PLATAFORMA",
    "FSH_STELLAR_CLAVE_RESOLUTOR", "FSH_USDC_EMISOR", "VITE_USDC_EMISOR", "FSH_USDC_EMISOR_CLAVE",
  ],
  pacientes: [
    "DATABASE_URL", "VITE_SUPABASE_URL", "VITE_SUPABASE_ANON_KEY", "VITE_URL_APP", "FSH_URL_APP",
    "FSH_APP_ORIGEN", "FSH_PASE_CLAVE_PUBLICA", "FSH_FIRMA_APP_A_PACIENTES",
    "FSH_FIRMA_PACIENTES_A_APP", "FSH_CLAVE_TRABAJOS",
  ],
};

export function faltan(sitio, valores) {
  return OBLIGATORIAS[sitio].filter((n) => !valores[n] || valores[n].trim() === "");
}

/** Dirección pública propia de cada sitio, sacada del archivo del otro. */
export function direccionPropia(sitio, entorno) {
  return sitio === "app" ? entorno.pacientes.VITE_URL_APP : entorno.app.URL_PACIENTES;
}

export const opcion = (args, nombre) =>
  args.find((a) => a.startsWith(`--${nombre}=`))?.split("=").slice(1).join("=");
export const bandera = (args, nombre) => args.includes(`--${nombre}`);
export const posicional = (args) => args.find((a) => !a.startsWith("--"));
