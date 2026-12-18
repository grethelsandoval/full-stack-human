// Configura los dos proyectos de Vercel con las variables de ~/fsh-entorno.
//
//   VERCEL_TOKEN=… node scripts/configurar-vercel.mjs [carpeta] [opciones]
//
// Opciones:
//   --repo=dueño/nombre   repositorio de GitHub (por defecto grethelsandoval/full-stack-human)
//   --rama=main           rama que se publica
//   --app=fsh-app         nombre del proyecto de la app en Vercel
//   --pacientes=fsh-pacientes  nombre del proyecto de pacientes
//   --equipo=slug         equipo de Vercel, si los proyectos no son de tu cuenta personal
//   --sitio=app|pacientes solo uno de los dos
//   --encender-servidor   sube VITE_SERVIDOR=si (último paso, cuando todo funciona)
//   --desplegar           publica en producción y espera a que termine
//   --simular             solo dice qué haría
//
// Por cada sitio: crea el proyecto si no existe (enlazado al repositorio), fija
// la carpeta raíz, Vite, Node 24 y los archivos fuera de la raíz, y sube las
// variables a Production. Las claves van como «sensitive»: Vercel no las vuelve
// a mostrar. Nunca imprime valores.
//
// El token se crea en https://vercel.com/account/tokens y se pasa solo en la
// variable VERCEL_TOKEN, nunca como argumento. Para enlazar un proyecto nuevo,
// la app de GitHub de Vercel debe tener acceso a ese repositorio.

import { bandera, faltan, leerEntorno, opcion, posicional } from "./entorno-archivos.mjs";

const args = process.argv.slice(2);
const API = process.env.VERCEL_API ?? "https://api.vercel.com";
const token = process.env.VERCEL_TOKEN?.trim();
const simular = bandera(args, "simular");
if (!token && !simular) {
  console.error("Falta VERCEL_TOKEN. Créalo en https://vercel.com/account/tokens y ejecútalo así:\n  VERCEL_TOKEN=… node scripts/configurar-vercel.mjs");
  process.exit(2);
}

const repo = opcion(args, "repo") ?? "grethelsandoval/full-stack-human";
if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) { console.error("--repo debe ser dueño/nombre."); process.exit(2); }
const rama = opcion(args, "rama") ?? "main";
const equipo = opcion(args, "equipo");
const sitios = opcion(args, "sitio") ? [opcion(args, "sitio")] : ["app", "pacientes"];
if (sitios.some((s) => s !== "app" && s !== "pacientes")) { console.error("--sitio debe ser app o pacientes."); process.exit(2); }

const PROYECTOS = {
  app: { nombre: opcion(args, "app") ?? "fsh-app", raiz: null },
  pacientes: { nombre: opcion(args, "pacientes") ?? "fsh-pacientes", raiz: "pacientes" },
};

/** Variables que no son secretas: se guardan como «plain» para poder revisarlas. */
const PUBLICAS = new Set([
  "URL_PACIENTES", "FSH_URL_PACIENTES", "VITE_URL_PACIENTES", "VITE_URL_APP", "FSH_URL_APP",
  "FSH_APP_ORIGEN", "STELLAR_RED", "VITE_STELLAR_RED", "FSH_USDC_EMISOR", "VITE_USDC_EMISOR",
  "VITE_SERVIDOR", "VITE_SUPABASE_URL",
]);

let entorno;
try { entorno = leerEntorno(posicional(args)); } catch (e) { console.error(e.message); process.exit(2); }
const secretos = [...Object.values(entorno.app), ...Object.values(entorno.pacientes), token ?? ""].filter((v) => v && v.length >= 8);
const limpio = (texto) => secretos.reduce((t, v) => t.split(v).join("«oculto»"), String(texto));

async function api(metodo, camino, cuerpo, consulta = {}) {
  const url = new URL(camino, API);
  if (equipo) url.searchParams.set("slug", equipo);
  for (const [k, v] of Object.entries(consulta)) url.searchParams.set(k, v);
  const r = await fetch(url, {
    method: metodo,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
  const datos = await r.json().catch(() => ({}));
  if (r.status === 404 && metodo === "GET") return null;
  if (!r.ok) {
    const e = datos?.error;
    throw new Error(limpio(`Vercel respondió ${r.status} en ${metodo} ${camino}: ${e?.message ?? e?.code ?? "sin detalle"}`));
  }
  return datos;
}

function variablesDe(sitio) {
  const valores = { ...entorno[sitio] };
  if (sitio === "app") {
    if (bandera(args, "encender-servidor")) valores.VITE_SERVIDOR = "si";
    else delete valores.VITE_SERVIDOR;
  }
  return Object.entries(valores)
    .filter(([, v]) => v !== "")
    .map(([key, value]) => ({ key, value, type: PUBLICAS.has(key) ? "plain" : "sensitive", target: ["production"] }));
}

async function configurar(sitio) {
  const p = PROYECTOS[sitio];
  console.log(`\n${sitio === "app" ? "App" : "Pacientes"} → proyecto ${p.nombre}`);
  const vacias = faltan(sitio, entorno[sitio]);
  if (vacias.length) throw new Error(`Rellena antes en ${sitio}.env: ${vacias.join(", ")}`);

  const ajustes = { framework: "vite", rootDirectory: p.raiz, nodeVersion: "24.x", sourceFilesOutsideRootDirectory: true };
  const variables = variablesDe(sitio);
  if (simular) {
    console.log(`  crearía el proyecto si no existe, enlazado a ${repo}`);
    console.log(`  ajustes: raíz ${p.raiz ?? "(la del repositorio)"}, Vite, Node 24.x, archivos fuera de la raíz`);
    console.log(`  subiría ${variables.length} variables a Production (${variables.filter((v) => v.type === "sensitive").length} secretas)`);
    if (bandera(args, "desplegar")) console.log(`  publicaría ${repo}@${rama} en producción`);
    return;
  }

  let proyecto = await api("GET", `/v9/projects/${encodeURIComponent(p.nombre)}`);
  if (proyecto) console.log("  ya existía");
  else {
    proyecto = await api("POST", "/v11/projects", {
      name: p.nombre, framework: "vite", rootDirectory: p.raiz, gitRepository: { type: "github", repo },
    });
    console.log(`  creado y enlazado a ${repo}`);
  }
  await api("PATCH", `/v9/projects/${proyecto.id}`, ajustes);
  console.log("  ajustes: raíz, Vite, Node 24.x, archivos fuera de la raíz");

  const r = await api("POST", `/v10/projects/${proyecto.id}/env`, variables, { upsert: "true" });
  const fallidas = r?.failed ?? [];
  console.log(`  variables en Production: ${variables.length - fallidas.length} de ${variables.length}`);
  for (const f of fallidas) console.log(`  no se guardó una variable: ${limpio(f.error?.message ?? f.error?.code ?? "sin detalle")}`);
  if (fallidas.length) throw new Error("Revisa las variables que no se guardaron antes de publicar.");

  if (bandera(args, "desplegar")) await desplegar(proyecto, p.nombre);
}

async function desplegar(proyecto, nombre) {
  const [org, nombreRepo] = repo.split("/");
  const d = await api("POST", "/v13/deployments", {
    name: nombre, project: proyecto.id, target: "production",
    gitSource: { type: "github", org, repo: nombreRepo, ref: rama },
  }, { skipAutoDetectionConfirmation: "1" });
  console.log(`  publicando ${repo}@${rama}…`);
  const limite = Date.now() + 20 * 60 * 1000;
  let estado = d.readyState;
  while (!["READY", "ERROR", "CANCELED"].includes(estado) && Date.now() < limite) {
    await new Promise((r) => setTimeout(r, 10_000));
    estado = (await api("GET", `/v13/deployments/${d.id}`)).readyState;
  }
  if (estado !== "READY") throw new Error(`El despliegue terminó en ${estado ?? "sin estado"}. Mira el registro en Vercel → Deployments.`);
  console.log(`  publicado: https://${d.url}`);
}

let mal = false;
for (const sitio of sitios) {
  try { await configurar(sitio); } catch (e) { mal = true; console.error(`  Error: ${limpio(e.message)}`); }
}
if (simular) console.log("\nSimulación: no cambié nada.");
process.exit(mal ? 1 : 0);
