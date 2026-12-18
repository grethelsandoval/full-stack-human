/**
 * Closing check for the pollar-usdc cases: each new payment case marked
 * covered names a test file that exists on disk.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const AQUI = dirname(fileURLToPath(import.meta.url));
const RAIZ = join(AQUI, "../..");

/** Themes the build adds to G-pagos. The title of a covered case must match one. */
const TEMAS = [
  /pagar una sesión en USDC/i,
  /firma rechazada/i,
  /24 h/,
  /sin cuenta lista/i,
  /fondos de prueba/i,
];

interface Caso {
  id: string;
  titulo: string;
  pruebas: string[];
}

function casosCubiertos(): Caso[] {
  const texto = readFileSync(join(AQUI, "G-pagos.md"), "utf8");
  const lista: Caso[] = [];
  for (const bloque of texto.split(/\n(?=## CP-)/)) {
    const id = bloque.match(/^## (CP-G-\d+)/)?.[1];
    const estado = bloque.match(/^- Estado: (.+)$/m)?.[1]?.trim();
    if (!id || estado !== "cubierto") continue;
    const titulo = bloque.match(/^## CP-G-\d+ · (.+)$/m)?.[1]?.trim() ?? "";
    const linea = bloque.match(/^- Prueba: (.+)$/m)?.[1] ?? "";
    const pruebas = [...linea.matchAll(/`([^`]+)`/g)].map((coincidencia) => coincidencia[1]);
    lista.push({ id, titulo, pruebas });
  }
  return lista;
}

describe("cierre de los casos de USDC", () => {
  const cubiertos = casosCubiertos();

  it("cada caso nuevo de G-pagos con estado cubierto nombra un archivo de prueba que existe", () => {
    for (const tema of TEMAS) {
      expect(cubiertos.some((caso) => tema.test(caso.titulo))).toBe(true);
    }
    const rotos = cubiertos.filter(
      (caso) =>
        caso.pruebas.length === 0 ||
        caso.pruebas.some((ruta) => !existsSync(join(RAIZ, ruta))),
    );
    expect(rotos.map((caso) => caso.id)).toEqual([]);
  });

  it("el ingreso de la app es con Google por Pollar y pacientes sigue con Supabase y TOTP", () => {
    const texto = readFileSync(join(AQUI, "A-acceso.md"), "utf8");
    expect(texto).toMatch(/Google por Pollar/);
    expect(texto).toMatch(/Supabase/);
    expect(texto).toMatch(/TOTP/);
    expect(texto).toMatch(/pacientes/i);
  });
});
