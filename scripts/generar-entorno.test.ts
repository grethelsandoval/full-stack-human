import { execFile } from "node:child_process";
import {
  createPrivateKey,
  createPublicKey,
  createSign,
  createVerify,
} from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { StrKey } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const script = join(raiz, "scripts", "generar-entorno.mjs");

// Esta suite no pasa --friendbot y no abre red.
function correr(args: string[]): Promise<{ codigo: number; salida: string }> {
  return new Promise((resolver) => {
    execFile(
      process.execPath,
      [script, ...args],
      { timeout: 20_000, env: { PATH: process.env.PATH ?? "" } },
      (error, stdout, stderr) => {
        const codigo =
          error && typeof error.code === "number" ? error.code : error ? 1 : 0;
        resolver({ codigo, salida: `${stdout}${stderr}` });
      },
    );
  });
}

function carpetaFuera(): string {
  return mkdtempSync(join(tmpdir(), "fsh-entorno-"));
}

function borrar(carpeta: string) {
  rmSync(carpeta, { recursive: true, force: true });
}

function variables(ruta: string): Map<string, string> {
  const mapa = new Map<string, string>();
  for (const linea of readFileSync(ruta, "utf8").split("\n")) {
    if (!linea || linea.startsWith("#")) continue;
    const corte = linea.indexOf("=");
    if (corte === -1) continue;
    let valor = linea.slice(corte + 1);
    if (valor.startsWith('"') && valor.endsWith('"')) {
      valor = valor.slice(1, -1);
    }
    mapa.set(linea.slice(0, corte), valor);
  }
  return mapa;
}

function modo(ruta: string) {
  return statSync(ruta).mode & 0o777;
}

function pem(valor: string) {
  return valor.replaceAll("\\n", "\n");
}

function direccionImpresa(salida: string, etiqueta: string) {
  const linea = salida.split("\n").find((fila) => fila.includes(`${etiqueta} `));
  return linea?.trim().split(/\s+/).at(-1) ?? "";
}

const SECRETOS = [
  "FSH_PASE_CLAVE_PRIVADA",
  "FSH_FIRMA_APP_A_PACIENTES",
  "FSH_FIRMA_PACIENTES_A_APP",
  "FSH_CLAVE_TRABAJOS",
  "PAGOS_AVISO_CLAVE",
  "FSH_STELLAR_CLAVE_PLATAFORMA",
  "FSH_USDC_EMISOR_CLAVE",
] as const;

describe("generar entorno", () => {
  it("crea los dos archivos fuera del repositorio, sin financiar y sin imprimir secretos", async () => {
    const carpeta = carpetaFuera();
    try {
      const resultado = await correr([carpeta]);
      expect(resultado.codigo).toBe(0);
      expect(resultado.salida.includes("Sin financiar")).toBe(true);
      expect(resultado.salida.includes("financiada")).toBe(false);
      expect(resultado.salida.includes("friendbot.stellar.org")).toBe(false);

      const appRuta = join(carpeta, "app.env");
      const pacientesRuta = join(carpeta, "pacientes.env");
      expect(modo(appRuta)).toBe(0o600);
      expect(modo(pacientesRuta)).toBe(0o600);

      const app = variables(appRuta);
      const pacientes = variables(pacientesRuta);

      expect(
        app.get("FSH_FIRMA_APP_A_PACIENTES") === pacientes.get("FSH_FIRMA_APP_A_PACIENTES"),
      ).toBe(true);
      expect(
        app.get("FSH_FIRMA_PACIENTES_A_APP") === pacientes.get("FSH_FIRMA_PACIENTES_A_APP"),
      ).toBe(true);
      expect(app.get("FSH_FIRMA_APP_A_PACIENTES") === app.get("FSH_FIRMA_PACIENTES_A_APP")).toBe(
        false,
      );
      expect(app.get("FSH_CLAVE_TRABAJOS") === pacientes.get("FSH_CLAVE_TRABAJOS")).toBe(
        false,
      );
      expect((app.get("FSH_CLAVE_TRABAJOS") ?? "").length > 0).toBe(true);
      expect((pacientes.get("FSH_CLAVE_TRABAJOS") ?? "").length > 0).toBe(true);

      const datos = Buffer.from("comprobacion-del-pase");
      const firma = createSign("SHA256")
        .update(datos)
        .sign(createPrivateKey(pem(app.get("FSH_PASE_CLAVE_PRIVADA") ?? "")));
      expect(
        createVerify("SHA256")
          .update(datos)
          .verify(createPublicKey(pem(pacientes.get("FSH_PASE_CLAVE_PUBLICA") ?? "")), firma),
      ).toBe(true);

      const emisor = app.get("FSH_USDC_EMISOR") ?? "";
      expect(emisor === (app.get("VITE_USDC_EMISOR") ?? "")).toBe(true);
      expect(StrKey.isValidEd25519PublicKey(emisor)).toBe(true);
      const plataforma = direccionImpresa(resultado.salida, "plataforma");
      const emisorImpreso = direccionImpresa(resultado.salida, "emisor");
      expect(StrKey.isValidEd25519PublicKey(plataforma)).toBe(true);
      expect(StrKey.isValidEd25519PublicKey(emisorImpreso)).toBe(true);
      expect(emisorImpreso === emisor).toBe(true);
      expect(plataforma === emisor).toBe(false);

      for (const nombre of SECRETOS) {
        const valor = app.get(nombre) ?? "";
        expect(valor.length > 0).toBe(true);
        expect(resultado.salida.includes(valor)).toBe(false);
      }
      const trabajosPacientes = pacientes.get("FSH_CLAVE_TRABAJOS") ?? "";
      expect(resultado.salida.includes(trabajosPacientes)).toBe(false);
      const publica = pacientes.get("FSH_PASE_CLAVE_PUBLICA") ?? "";
      expect(resultado.salida.includes(publica)).toBe(false);
    } finally {
      borrar(carpeta);
    }
  });

  it("se niega dentro del repositorio", async () => {
    const carpeta = join(raiz, "tmp-prueba-generar-entorno");
    try {
      const resultado = await correr([carpeta]);
      expect(resultado.codigo).toBe(2);
      expect(existsSync(join(carpeta, "app.env"))).toBe(false);
      expect(existsSync(join(carpeta, "pacientes.env"))).toBe(false);
    } finally {
      borrar(carpeta);
    }
  });

  it("se niega con una URL sin https", async () => {
    const carpeta = carpetaFuera();
    try {
      const resultado = await correr([
        carpeta,
        "--app-url=http://app.ejemplo.test",
      ]);
      expect(resultado.codigo).toBe(2);
      expect(existsSync(join(carpeta, "app.env"))).toBe(false);
      expect(existsSync(join(carpeta, "pacientes.env"))).toBe(false);
    } finally {
      borrar(carpeta);
    }
  });

  it("se niega si los archivos ya existen y no se pasa --forzar", async () => {
    const carpeta = carpetaFuera();
    try {
      const primero = await correr([carpeta]);
      expect(primero.codigo).toBe(0);
      const appAntes = readFileSync(join(carpeta, "app.env"));
      const pacientesAntes = readFileSync(join(carpeta, "pacientes.env"));

      const segundo = await correr([carpeta]);
      expect(segundo.codigo).toBe(2);
      expect(readFileSync(join(carpeta, "app.env")).equals(appAntes)).toBe(true);
      expect(readFileSync(join(carpeta, "pacientes.env")).equals(pacientesAntes)).toBe(
        true,
      );
    } finally {
      borrar(carpeta);
    }
  });
});
