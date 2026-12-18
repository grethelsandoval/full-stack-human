// Genera de una vez las variables de la app y del sitio de pacientes.
//
//   node scripts/generar-entorno.mjs [carpeta] [--app-url=https://…] [--pacientes-url=https://…] [--friendbot] [--forzar]
//
// Crea `app.env` y `pacientes.env` en la carpeta (por defecto ~/fsh-entorno),
// siempre fuera del repositorio y solo legibles por ti. Rellena todo lo que se
// puede generar: claves del pase, claves de firma, claves de trabajos, clave de
// avisos de pago y las cuentas de testnet de la plataforma y del emisor del
// token de prueba, más la cuenta que resuelve disputas. Deja vacío lo que hay que copiar de otra plataforma.
//
// Nunca imprime una clave secreta: en pantalla solo salen direcciones públicas
// y la lista de lo que falta rellenar. Con --friendbot financia las dos cuentas
// de testnet (solo envía sus direcciones públicas).

import { generateKeyPairSync, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, relative, resolve, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";

/* ---------- argumentos ---------- */

const args = process.argv.slice(2);
const opcion = (nombre) => args.find((a) => a.startsWith(`--${nombre}=`))?.split("=").slice(1).join("=");
const bandera = (nombre) => args.includes(`--${nombre}`);
const carpeta = resolve(args.find((a) => !a.startsWith("--")) ?? join(homedir(), "fsh-entorno"));

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dentro = relative(raiz, carpeta);
if (dentro === "" || (!dentro.startsWith("..") && !isAbsolute(dentro))) {
  console.error("Elige una carpeta fuera del repositorio: es público y las claves no pueden quedar ahí.");
  process.exit(2);
}

function url(nombre) {
  const valor = opcion(nombre);
  if (valor === undefined) return "";
  const limpio = valor.replace(/\/+$/, "");
  if (!/^https:\/\/[^/\s]+$/.test(limpio)) {
    console.error(`--${nombre} debe ser https y sin camino, por ejemplo https://fsh.vercel.app`);
    process.exit(2);
  }
  return limpio;
}
const urlApp = url("app-url");
const urlPacientes = url("pacientes-url");

const archivos = { app: join(carpeta, "app.env"), pacientes: join(carpeta, "pacientes.env") };
if (!bandera("forzar") && Object.values(archivos).some(existsSync)) {
  console.error(`Ya hay variables en ${carpeta}. No las piso: usa otra carpeta o --forzar.`);
  process.exit(2);
}

/* ---------- generadores ---------- */

const contrasena = () => randomBytes(48).toString("base64url");

/** PEM en una línea con `\n` escritos, como lo lee `compartido/pase.ts`. */
function parDelPase() {
  const { privateKey, publicKey } = generateKeyPairSync("ec", {
    namedCurve: "P-256",
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
    publicKeyEncoding: { type: "spki", format: "pem" },
  });
  const unaLinea = (pem) => pem.trim().replaceAll("\n", "\\n");
  return { privada: unaLinea(privateKey), publica: unaLinea(publicKey) };
}

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function base32(bytes) {
  let bits = 0, valor = 0, salida = "";
  for (const b of bytes) {
    valor = (valor << 8) | b;
    bits += 8;
    while (bits >= 5) {
      salida += BASE32[(valor >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) salida += BASE32[(valor << (5 - bits)) & 31];
  return salida;
}
function crc16(bytes) {
  let crc = 0;
  for (const b of bytes) {
    crc ^= b << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc;
}
/** Formato StrKey de Stellar: versión + 32 bytes + CRC16 (little endian), en base32. */
function strkey(version, datos) {
  const cuerpo = Buffer.concat([Buffer.from([version]), datos]);
  const c = crc16(cuerpo);
  return base32(Buffer.concat([cuerpo, Buffer.from([c & 0xff, c >> 8])]));
}
function cuentaStellar() {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const semilla = Buffer.from(privateKey.export({ format: "jwk" }).d, "base64url");
  const publica = Buffer.from(publicKey.export({ format: "jwk" }).x, "base64url");
  return { direccion: strkey(6 << 3, publica), secreta: strkey(18 << 3, semilla) };
}

/* ---------- valores ---------- */

const pase = parDelPase();
const firmaAppAPacientes = contrasena();
const firmaPacientesAApp = contrasena();
const plataforma = cuentaStellar();
const resolutor = cuentaStellar();
const emisor = cuentaStellar();

const PEGAR = ""; // se copia de otra plataforma

const app = [
  ["# Base de datos (Supabase fsh-app → Connect → Transaction pooler)"],
  ["DATABASE_URL", PEGAR],
  ["# Direcciones públicas"],
  ["URL_PACIENTES", urlPacientes],
  ["FSH_URL_PACIENTES", urlPacientes],
  ["VITE_URL_PACIENTES", urlPacientes],
  ["# Pase de la profesional (la pública va en pacientes)"],
  ["FSH_PASE_CLAVE_PRIVADA", pase.privada],
  ["# Firmas entre sitios: el mismo valor en los dos"],
  ["FSH_FIRMA_APP_A_PACIENTES", firmaAppAPacientes],
  ["FSH_FIRMA_PACIENTES_A_APP", firmaPacientesAApp],
  ["# Tareas cada minuto: va también en el Vault de fsh-app como trabajos_clave"],
  ["FSH_CLAVE_TRABAJOS", contrasena()],
  ["PAGOS_AVISO_CLAVE", contrasena()],
  ["# Pollar (panel de Pollar, aplicación de testnet)"],
  ["VITE_POLLAR_PUBLISHABLE_KEY", PEGAR],
  ["POLLAR_SECRET_KEY", PEGAR],
  ["# Trustless Work (clave de testnet)"],
  ["TRUSTLESS_WORK_API_KEY", PEGAR],
  ["# Red y cuentas de testnet generadas aquí"],
  ["STELLAR_RED", "testnet"],
  ["VITE_STELLAR_RED", "testnet"],
  ["FSH_STELLAR_CLAVE_PLATAFORMA", plataforma.secreta],
  ["# Segunda cuenta: resuelve disputas (no puede ser la que las abre)"],
  ["FSH_STELLAR_CLAVE_RESOLUTOR", resolutor.secreta],
  ["FSH_USDC_EMISOR", emisor.direccion],
  ["VITE_USDC_EMISOR", emisor.direccion],
  ["FSH_USDC_EMISOR_CLAVE", emisor.secreta],
  ["# Vacías en un sitio publicado"],
  ["PAGOS_SIMULADOS", ""],
  ["ARCHIVOS_SIMULADOS", ""],
  ["# Último paso: pon «si» cuando todo lo demás funcione"],
  ["VITE_SERVIDOR", ""],
];

const pacientes = [
  ["# Base de datos (Supabase fsh-pacientes → Connect → Transaction pooler)"],
  ["DATABASE_URL", PEGAR],
  ["# Supabase fsh-pacientes → Project Settings → API"],
  ["VITE_SUPABASE_URL", PEGAR],
  ["VITE_SUPABASE_ANON_KEY", PEGAR],
  ["# Direcciones públicas de la app"],
  ["VITE_URL_APP", urlApp],
  ["FSH_URL_APP", urlApp],
  ["FSH_APP_ORIGEN", urlApp],
  ["# Pase de la profesional"],
  ["FSH_PASE_CLAVE_PUBLICA", pase.publica],
  ["# Firmas entre sitios: las mismas que en la app"],
  ["FSH_FIRMA_APP_A_PACIENTES", firmaAppAPacientes],
  ["FSH_FIRMA_PACIENTES_A_APP", firmaPacientesAApp],
  ["# Tareas cada minuto: distinta de la app; va en el Vault de fsh-pacientes"],
  ["FSH_CLAVE_TRABAJOS", contrasena()],
];

/* ---------- escribir ---------- */

const texto = (filas) =>
  filas.map(([nombre, valor]) => (valor === undefined ? `\n${nombre}` : `${nombre}="${valor}"`)).join("\n").trim() + "\n";
const vacias = (filas) => filas.filter(([, v]) => v === "").map(([n]) => n);

mkdirSync(carpeta, { recursive: true, mode: 0o700 });
writeFileSync(archivos.app, texto(app), { mode: 0o600 });
writeFileSync(archivos.pacientes, texto(pacientes), { mode: 0o600 });

/* ---------- testnet ---------- */

async function friendbot(direccion) {
  try {
    const r = await fetch(`https://friendbot.stellar.org/?addr=${encodeURIComponent(direccion)}`);
    return r.ok ? "financiada" : `Friendbot respondió ${r.status}`;
  } catch {
    return "Friendbot no respondió";
  }
}

const informe = [
  `Listo. Escribí:`,
  `  ${archivos.app}`,
  `  ${archivos.pacientes}`,
  ``,
  `Cuentas de testnet (direcciones públicas):`,
  `  plataforma ${plataforma.direccion}`,
  `  resolutor  ${resolutor.direccion}`,
  `  emisor     ${emisor.direccion}`,
];
if (bandera("friendbot")) {
  informe.push(`  plataforma: ${await friendbot(plataforma.direccion)}`);
  informe.push(`  resolutor:  ${await friendbot(resolutor.direccion)}`);
  informe.push(`  emisor:     ${await friendbot(emisor.direccion)}`);
} else {
  informe.push(`  Sin financiar: repite con --friendbot o usa https://lab.stellar.org`);
}
informe.push(
  ``,
  `Rellena a mano en app.env:`,
  ...vacias(app).filter((n) => !["PAGOS_SIMULADOS", "ARCHIVOS_SIMULADOS"].includes(n)).map((n) => `  ${n}`),
  `Rellena a mano en pacientes.env:`,
  ...vacias(pacientes).map((n) => `  ${n}`),
  ``,
  `Para cargarlas en Vercel: Settings → Environment Variables → pega el contenido del archivo.`,
  `Cuando estén en Vercel, borra la carpeta o guárdala en tu gestor de contraseñas.`,
);
console.log(informe.join("\n"));
