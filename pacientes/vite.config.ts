import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
import { empaquetarApi } from "../scripts/empaquetar-api.ts";

export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  // Las fuentes y las imágenes de marca son las mismas de la app.
  publicDir: "../public",
  plugins: [react(), tailwindcss(), empaquetarApi()],
});
