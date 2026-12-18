import { copyFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { empaquetarApi } from "./scripts/empaquetar-api.ts";

/** Serve the same SPA shell at /app for static hosts without rewrites. */
function dappEntry(): Plugin {
  let outDir = "dist";
  return {
    name: "fsh-dapp-entry",
    apply: "build",
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      mkdirSync(resolve(outDir, "app"), { recursive: true });
      copyFileSync(
        resolve(outDir, "index.html"),
        resolve(outDir, "app", "index.html"),
      );
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), dappEntry(), empaquetarApi()],
  test: {
    css: false,
    // Las pruebas fijan horas: sin esto pasan en la nube (UTC) y fallan en
    // un equipo con otra zona horaria.
    env: { TZ: "UTC" },
    // Sin tope, Vitest abre un proceso por núcleo y cada uno ocupa más de
    // 1 GB: con varios agentes a la vez se llena la memoria del equipo.
    maxWorkers: 4,
    // Varios archivos levantan a la vez su Postgres en memoria: en un equipo
    // cargado, los 5 s de siempre no alcanzan. CP-B-07 abre las dos bases y
    // en la integración superó los 30 s.
    testTimeout: 60_000,
    hookTimeout: 60_000,
    projects: [
      {
        extends: true,
        test: {
          name: "pantallas",
          environment: "jsdom",
          setupFiles: ["./src/test-setup.ts"],
          include: ["{src,pacientes/src}/**/*.test.{ts,tsx}"],
        },
      },
      {
        extends: true,
        test: {
          name: "servidor",
          environment: "node",
          // Todo lo que no es pantalla, para que ninguna prueba quede sin ejecutar.
          include: ["**/*.test.{ts,tsx}"],
          exclude: [
            "**/node_modules/**",
            "**/dist/**",
            ".claude/**",
            "src/**",
            "pacientes/src/**",
          ],
        },
      },
    ],
  },
});
