import { copyFileSync, existsSync } from "node:fs";
import { isBuiltin } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { build, type Plugin } from "vite";

/**
 * Al compilar un sitio, une su `api/index.ts` y todo lo que importa en
 * `dist-api/index.js`, y comprueba que Node lo carga. En Vercel, además, pone
 * ese archivo en lugar de `api/index.ts`: Vercel prepara las funciones después
 * de compilar el sitio, así que publica el archivo único y no tiene que
 * resolver módulos.
 */
export function empaquetarApi(): Plugin {
  let raiz = "";
  return {
    name: "fsh-empaquetar-api",
    apply: "build",
    configResolved(config) {
      raiz = config.root;
    },
    async closeBundle() {
      const entrada = resolve(raiz, "api/index.ts");
      if (!existsSync(entrada)) return;
      const salida = resolve(raiz, "dist-api");
      await build({
        configFile: false,
        root: raiz,
        publicDir: false,
        logLevel: "warn",
        ssr: { noExternal: true },
        build: {
          ssr: entrada,
          outDir: salida,
          emptyOutDir: true,
          target: "node24",
          rollupOptions: {
            output: {
              entryFileNames: "index.js",
              codeSplitting: false,
              // Si Vercel revisa los tipos de `api/index.ts`, este ya es JavaScript.
              banner: "// @ts-nocheck",
            },
          },
        },
        plugins: [
          {
            name: "fsh-solo-modulos-de-node",
            generateBundle(_opciones, archivos) {
              for (const archivo of Object.values(archivos)) {
                if (archivo.type !== "chunk") continue;
                const externos = [
                  ...archivo.imports,
                  ...archivo.dynamicImports,
                ].filter((id) => !isBuiltin(id));
                if (externos.length) {
                  this.error(`La función depende de: ${externos.join(", ")}`);
                }
              }
            },
          },
        ],
      });
      const paquete = resolve(salida, "index.js");
      const modulo = await import(pathToFileURL(paquete).href);
      if (typeof modulo.default?.fetch !== "function") {
        this.error("dist-api/index.js no exporta la función del servidor.");
      }
      if (process.env.VERCEL) copyFileSync(paquete, entrada);
    },
  };
}
