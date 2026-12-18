/**
 * Cada caso marcado como automático en qa/casos/ tiene una prueba con su ID,
 * y ninguna prueba cita un ID que no exista.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const ID = /CP-[A-Z]-\d+/g;

interface Caso {
  id: string;
  estado: string;
  archivo: string;
}

function walk(dir: string, archivos: string[] = []) {
  for (const nombre of readdirSync(dir)) {
    if (nombre === "node_modules" || nombre === "dist" || nombre === ".git")
      continue;
    const ruta = join(dir, nombre);
    if (statSync(ruta).isDirectory()) walk(ruta, archivos);
    else archivos.push(ruta);
  }
  return archivos;
}

function casos(): Caso[] {
  const lista: Caso[] = [];
  for (const ruta of walk(join(RAIZ, "qa/casos"))) {
    if (!ruta.endsWith(".md") || ruta.endsWith("README.md")) continue;
    const texto = readFileSync(ruta, "utf8");
    for (const bloque of texto.split(/\n(?=## CP-)/)) {
      const id = bloque.match(/^## (CP-[A-Z]-\d+)/)?.[1];
      const estado = bloque.match(/^- Estado: (.+)$/m)?.[1];
      if (id && estado)
        lista.push({
          id,
          estado,
          archivo: relative(RAIZ, ruta),
        });
    }
  }
  return lista;
}

/** IDs citados en el título de una prueba. Una llamada pendiente no cuenta. */
function pruebas() {
  const reales = new Map<string, string[]>();
  const todas = new Map<string, string[]>();
  const pendiente = "to" + "do";
  for (const ruta of walk(RAIZ)) {
    if (!/\.test\.tsx?$/.test(ruta)) continue;
    const limpio = readFileSync(ruta, "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");
    const rel = relative(RAIZ, ruta);
    const llamadas =
      /\b(?:it|test|describe)((?:\.(?:each|fails|todo|only|skip))*)\s*\(/g;
    for (const llamada of limpio.matchAll(llamadas)) {
      const esTodo = (llamada[1] ?? "").includes(pendiente);
      const desde = llamada.index ?? 0;
      const titulo = limpio.slice(desde, desde + 800).split(/\)\s*=>/)[0];
      for (const id of titulo.match(ID) ?? []) {
        const donde = todas.get(id) ?? [];
        donde.push(rel);
        todas.set(id, donde);
        if (!esTodo) {
          const hechas = reales.get(id) ?? [];
          hechas.push(rel);
          reales.set(id, hechas);
        }
      }
    }
  }
  return { reales, todas };
}

describe("cobertura de los casos", () => {
  const lista = casos();
  const { reales, todas } = pruebas();
  const conocidos = new Set(lista.map((caso) => caso.id));

  it("cada caso automático tiene una prueba con su ID", () => {
    const faltan = lista
      .filter((caso) => caso.estado.startsWith("automático"))
      .filter((caso) => !reales.has(caso.id))
      .map((caso) => caso.id);
    expect(faltan).toEqual([]);
  });

  it("ninguna prueba usa un ID que no existe", () => {
    const inventados = [...todas.keys()]
      .filter((id) => !conocidos.has(id))
      .sort();
    expect(inventados).toEqual([]);
  });
});
