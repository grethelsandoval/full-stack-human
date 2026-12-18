// Prepara las dos bases de Supabase con las variables de ~/fsh-entorno.
//
//   node scripts/aplicar-migraciones.mjs [carpeta] [--sitio=app|pacientes] [--admin=correo] [--cron] [--simular]
//                                        [--ya-aplicadas=0003]
//
// - Aplica en orden las migraciones de supabase/<sitio>/migrations que falten,
//   cada una en su transacción, y anota las aplicadas en fsh_privado.migraciones.
// - --admin agrega ese correo a administradores de la app (solo la app).
// - --cron activa pg_cron y pg_net, guarda trabajos_url y trabajos_clave en Vault
//   y ejecuta supabase/<sitio>/cron.sql. Necesita las direcciones públicas.
// - --simular solo dice qué haría.
// - --ya-aplicadas=NNNN: si ya corriste migraciones a mano en el SQL Editor,
//   anótalas hasta esa (incluida) sin volver a correrlas.
//
// Nunca imprime la cadena de conexión ni las claves.

import { readdirSync, readFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import { bandera, direccionPropia, leerEntorno, opcion, posicional } from "./entorno-archivos.mjs";

const args = process.argv.slice(2);
const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const sitios = opcion(args, "sitio") ? [opcion(args, "sitio")] : ["app", "pacientes"];
if (sitios.some((s) => s !== "app" && s !== "pacientes")) {
  console.error("--sitio debe ser app o pacientes.");
  process.exit(2);
}
const admin = opcion(args, "admin")?.trim().toLowerCase();
if (admin !== undefined && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(admin)) {
  console.error("--admin debe ser un correo.");
  process.exit(2);
}
const yaAplicadas = opcion(args, "ya-aplicadas");
const simular = bandera(args, "simular");
const conCron = bandera(args, "cron");

let entorno;
try {
  entorno = leerEntorno(posicional(args));
} catch (e) {
  console.error(e.message);
  process.exit(2);
}

/** Quita de un mensaje de error cualquier valor de los archivos. */
function limpio(mensaje, valores) {
  let texto = String(mensaje);
  for (const v of Object.values(valores)) if (v && v.length >= 8) texto = texto.split(v).join("«oculto»");
  return texto.replace(/postgres(ql)?:\/\/[^\s]+/g, "«conexión oculta»");
}

const migracionesDe = (sitio) => {
  const carpeta = join(raiz, "supabase", sitio, "migrations");
  return readdirSync(carpeta).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort()
    .map((f) => ({ nombre: f.slice(0, -4), numero: f.slice(0, 4), ruta: join(carpeta, f) }));
};

async function prepararSitio(sitio) {
  const valores = entorno[sitio];
  const titulo = sitio === "app" ? "App" : "Pacientes";
  console.log(`\n${titulo}`);
  if (!valores.DATABASE_URL) throw new Error(`Falta DATABASE_URL en ${sitio}.env.`);
  const sql = postgres(valores.DATABASE_URL, { prepare: false, max: 1, connect_timeout: 15, onnotice: () => {} });
  try {
    if (!simular) {
      await sql`create schema if not exists fsh_privado`;
      await sql`revoke all on schema fsh_privado from public`;
      await sql`create table if not exists fsh_privado.migraciones (nombre text primary key, aplicada_en timestamptz not null default now())`;
    }
    const [{ existe }] = await sql`select to_regclass('fsh_privado.migraciones') is not null as existe`;
    const hechas = new Set(existe ? (await sql`select nombre from fsh_privado.migraciones`).map((f) => f.nombre) : []);
    const todas = migracionesDe(sitio);

    if (hechas.size === 0) {
      const [{ n }] = await sql`select count(*)::int as n from pg_tables where schemaname = 'public'`;
      if (n > 0 && !yaAplicadas) {
        throw new Error(
          "La base ya tiene tablas, pero no sé qué migraciones corriste a mano. " +
          "Repite con --ya-aplicadas=NNNN (la última que corriste) o usa una base vacía.",
        );
      }
      if (n > 0 && yaAplicadas) {
        const previas = todas.filter((m) => m.numero <= yaAplicadas);
        for (const m of previas) {
          if (!simular) await sql`insert into fsh_privado.migraciones (nombre) values (${m.nombre}) on conflict do nothing`;
          hechas.add(m.nombre);
          console.log(`  anotada como ya aplicada: ${m.nombre}`);
        }
      }
    }

    const pendientes = todas.filter((m) => !hechas.has(m.nombre));
    if (pendientes.length === 0) console.log("  migraciones al día");
    for (const m of pendientes) {
      if (simular) { console.log(`  aplicaría ${m.nombre}`); continue; }
      const texto = readFileSync(m.ruta, "utf8");
      await sql.begin(async (tx) => {
        await tx.unsafe(texto);
        await tx`insert into fsh_privado.migraciones (nombre) values (${m.nombre})`;
      });
      console.log(`  aplicada ${m.nombre}`);
    }

    if (sitio === "app" && admin) {
      if (simular) console.log("  agregaría el correo de administración");
      else {
        await sql`insert into administradores (correo, agregado_en) values (${admin}, now()) on conflict (correo) do nothing`;
        console.log("  administración agregada");
      }
    }

    if (conCron) await prepararCron(sql, sitio, valores);
  } catch (e) {
    throw new Error(limpio(e.message, { ...entorno.app, ...entorno.pacientes }), { cause: e });
  } finally {
    await sql.end({ timeout: 5 });
  }
}

async function prepararCron(sql, sitio, valores) {
  const url = direccionPropia(sitio, entorno);
  if (!url || !/^https:\/\/[^/\s]+$/.test(url)) {
    throw new Error(`Para --cron falta la dirección pública de ${sitio}: genérala con --app-url y --pacientes-url.`);
  }
  if (!valores.FSH_CLAVE_TRABAJOS) throw new Error(`Falta FSH_CLAVE_TRABAJOS en ${sitio}.env.`);
  const cron = join(raiz, "supabase", sitio, "cron.sql");
  if (!existsSync(cron)) throw new Error(`No existe supabase/${sitio}/cron.sql.`);
  if (simular) { console.log("  activaría pg_cron y pg_net, guardaría los secretos en Vault y programaría fsh-trabajos"); return; }
  await sql`create extension if not exists pg_cron with schema pg_catalog`;
  await sql`create extension if not exists pg_net with schema extensions`;
  for (const [nombre, valor] of [["trabajos_url", url], ["trabajos_clave", valores.FSH_CLAVE_TRABAJOS]]) {
    const [previo] = await sql`select id from vault.secrets where name = ${nombre}`;
    if (previo) await sql`select vault.update_secret(${previo.id}, ${valor})`;
    else await sql`select vault.create_secret(${valor}, ${nombre})`;
  }
  await sql.unsafe(readFileSync(cron, "utf8"));
  const [{ n }] = await sql`select count(*)::int as n from cron.job where jobname = 'fsh-trabajos'`;
  console.log(n === 1 ? "  tareas cada minuto programadas" : "  no quedó programada fsh-trabajos: revisa cron.sql");
}

let mal = false;
for (const sitio of sitios) {
  try {
    await prepararSitio(sitio);
  } catch (e) {
    mal = true;
    console.error(`  Error: ${e.message}`);
  }
}
if (simular) console.log("\nSimulación: no cambié nada.");
process.exit(mal ? 1 : 0);
