// Operaciones de testnet con las cuentas de ~/fsh-entorno: el USDC de prueba y
// los escrows de Trustless Work. Nunca imprime claves. Solo funciona en testnet.
//
//   node scripts/stellar.mjs preparar          (financiar + lineas + desplegar-token, de una vez)
//   node scripts/stellar.mjs estado
//   node scripts/stellar.mjs financiar
//   node scripts/stellar.mjs lineas            (la plataforma y el resolutor aceptan el USDC de prueba)
//   node scripts/stellar.mjs desplegar-token
//   node scripts/stellar.mjs acunar <dirección G…> <monto>
//   node scripts/stellar.mjs escrow ver <contrato C…>
//   node scripts/stellar.mjs escrow liberar <contrato C…>
//   node scripts/stellar.mjs escrow devolver <contrato C…> <dirección G… del builder>
//
// Opcional, antes del comando: --carpeta=<ruta> (por defecto ~/fsh-entorno).

import {
  Asset, BASE_FEE, Horizon, Keypair, Networks, Operation, StrKey, TransactionBuilder, rpc, xdr,
} from "@stellar/stellar-sdk";
import { leerArchivo, opcion, CARPETA_POR_DEFECTO } from "./entorno-archivos.mjs";
import { join } from "node:path";

const HORIZON = "https://horizon-testnet.stellar.org";
const RPC = "https://soroban-testnet.stellar.org";
const TRUSTLESS = "https://dev.api.trustlesswork.com";
const RED = Networks.TESTNET;

const argumentos = process.argv.slice(2);
const carpeta = opcion(argumentos, "carpeta") ?? CARPETA_POR_DEFECTO;
const [comando, ...resto] = argumentos.filter((a) => !a.startsWith("--"));

function salir(mensaje, codigo = 2) {
  console.error(limpio(mensaje));
  process.exit(codigo);
}

let env = {};
try { env = leerArchivo(join(carpeta, "app.env")); } catch (e) { console.error(e.message); process.exit(2); }
const secretos = Object.values(env).filter((v) => v && v.length >= 20 && !/^(G|https)/.test(v));
function limpio(texto) {
  return secretos.reduce((t, s) => t.split(s).join("«oculto»"), String(texto));
}

if (env.STELLAR_RED !== "testnet") salir("STELLAR_RED no es testnet: este script solo trabaja en testnet.");

function par(nombre) {
  const s = env[nombre];
  if (!s || !StrKey.isValidEd25519SecretSeed(s)) salir(`Falta ${nombre} en app.env o no es una clave válida.`);
  return Keypair.fromSecret(s);
}
const cuentas = () => ({
  plataforma: par("FSH_STELLAR_CLAVE_PLATAFORMA"),
  resolutor: par("FSH_STELLAR_CLAVE_RESOLUTOR"),
  emisor: par("FSH_USDC_EMISOR_CLAVE"),
});
function activo() {
  const { emisor } = cuentas();
  if (env.FSH_USDC_EMISOR && env.FSH_USDC_EMISOR !== emisor.publicKey()) {
    salir("FSH_USDC_EMISOR no corresponde a FSH_USDC_EMISOR_CLAVE.");
  }
  return new Asset("USDC", emisor.publicKey());
}

const horizon = new Horizon.Server(HORIZON);
const soroban = new rpc.Server(RPC);

function direccion(valor, nombre = "dirección") {
  if (!valor || !StrKey.isValidEd25519PublicKey(valor)) salir(`Falta una ${nombre} G… válida.`);
  return valor;
}
function contrato(valor) {
  if (!valor || !StrKey.isValidContract(valor)) salir("Falta un contrato C… válido.");
  return valor;
}

async function saldos(cuenta) {
  try {
    const datos = await horizon.loadAccount(cuenta);
    const xlm = datos.balances.find((b) => b.asset_type === "native")?.balance ?? "0";
    const a = activo();
    const linea = datos.balances.find((b) => b.asset_code === a.code && b.asset_issuer === a.issuer);
    return { existe: true, xlm, usdc: linea ? linea.balance : "sin línea" };
  } catch (e) {
    if (e?.response?.status === 404) return { existe: false };
    throw e;
  }
}

async function tokenDesplegado(idContrato) {
  try {
    await soroban.getContractData(idContrato, xdr.ScVal.scvLedgerKeyContractInstance(), rpc.Durability.Persistent);
    return true;
  } catch {
    return false;
  }
}

async function estado() {
  const c = cuentas();
  for (const [nombre, kp] of Object.entries(c)) {
    const s = await saldos(kp.publicKey());
    const texto = s.existe
      ? `${s.xlm} XLM${nombre === "emisor" ? "" : ` · ${s.usdc}${s.usdc === "sin línea" ? "" : " USDC"}`}`
      : "no existe (usa financiar)";
    console.log(`${nombre.padEnd(10)} ${kp.publicKey()}  ${texto}`);
  }
  const id = activo().contractId(RED);
  console.log(`\nToken USDC de prueba: ${id}`);
  console.log((await tokenDesplegado(id)) ? "  contrato desplegado" : "  contrato sin desplegar (usa desplegar-token)");
}

async function financiar() {
  for (const [nombre, kp] of Object.entries(cuentas())) {
    const r = await fetch(`https://friendbot.stellar.org/?addr=${kp.publicKey()}`);
    const texto = await r.text();
    const ya = !r.ok && (texto.includes("createAccountAlreadyExist") || (await saldos(kp.publicKey())).existe);
    console.log(`${nombre.padEnd(10)} ${r.ok ? "financiada" : ya ? "ya existía con fondos" : `Friendbot respondió ${r.status}`}`);
  }
}

async function enviarClasica(origen, operaciones) {
  const cuenta = await horizon.loadAccount(origen.publicKey());
  const b = new TransactionBuilder(cuenta, { fee: BASE_FEE, networkPassphrase: RED });
  for (const op of operaciones) b.addOperation(op);
  const tx = b.setTimeout(180).build();
  tx.sign(origen);
  return horizon.submitTransaction(tx);
}

async function lineas() {
  const a = activo();
  const c = cuentas();
  for (const nombre of ["plataforma", "resolutor"]) {
    const s = await saldos(c[nombre].publicKey());
    if (!s.existe) salir(`La cuenta ${nombre} no existe: usa financiar.`, 1);
    if (s.usdc !== "sin línea") { console.log(`${nombre.padEnd(10)} ya aceptaba el USDC de prueba`); continue; }
    await enviarClasica(c[nombre], [Operation.changeTrust({ asset: a })]);
    console.log(`${nombre.padEnd(10)} ahora acepta el USDC de prueba`);
  }
}

async function preparar() {
  await financiar();
  await lineas();
  await desplegarToken();
}

async function desplegarToken() {
  const a = activo();
  const id = a.contractId(RED);
  if (await tokenDesplegado(id)) { console.log(`Ya estaba desplegado: ${id}`); return; }
  const { plataforma } = cuentas();
  const cuenta = await soroban.getAccount(plataforma.publicKey());
  const tx = new TransactionBuilder(cuenta, { fee: BASE_FEE, networkPassphrase: RED })
    .addOperation(Operation.createStellarAssetContract({ asset: a }))
    .setTimeout(180).build();
  const preparada = await soroban.prepareTransaction(tx);
  preparada.sign(plataforma);
  const enviada = await soroban.sendTransaction(preparada);
  if (enviada.status === "ERROR") salir("La red rechazó el despliegue del token.", 1);
  for (let i = 0; i < 30; i++) {
    const r = await soroban.getTransaction(enviada.hash);
    if (r.status === "SUCCESS") { console.log(`Token desplegado: ${id}`); return; }
    if (r.status === "FAILED") salir("El despliegue del token falló en la red.", 1);
    await new Promise((ok) => setTimeout(ok, 2000));
  }
  salir("El despliegue no se confirmó en 60 s. Revisa con estado.", 1);
}

async function acunar([hacia, monto]) {
  direccion(hacia);
  const cantidad = Number(monto);
  if (!Number.isFinite(cantidad) || cantidad <= 0 || cantidad > 1_000_000) salir("El monto debe ser un número entre 0 y 1.000.000.");
  const a = activo();
  const s = await saldos(hacia);
  if (!s.existe) salir("Esa cuenta no existe en testnet.", 1);
  if (s.usdc === "sin línea") salir("Esa cuenta no tiene la línea de confianza al USDC de prueba. Se crea al pagar o con «Cargar saldo de prueba» en la app.", 1);
  await enviarClasica(cuentas().emisor, [Operation.payment({ destination: hacia, asset: a, amount: cantidad.toFixed(7) })]);
  console.log(`Enviados ${cantidad} USDC de prueba a ${hacia}`);
}

/* ---------- Trustless Work ---------- */

async function tw(ruta, cuerpo) {
  if (!env.TRUSTLESS_WORK_API_KEY) salir("Falta TRUSTLESS_WORK_API_KEY en app.env.");
  const r = await fetch(`${TRUSTLESS}${ruta}`, {
    method: cuerpo === undefined ? "GET" : "POST",
    headers: { "content-type": "application/json", "x-api-key": env.TRUSTLESS_WORK_API_KEY },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
  const texto = await r.text();
  if (!r.ok) salir(`Trustless Work respondió ${r.status}: ${texto.slice(0, 300)}`, 1);
  return texto ? JSON.parse(texto) : {};
}

async function verEscrow(id) {
  const p = new URLSearchParams();
  p.append("contractIds[]", id);
  p.set("validateOnChain", "true");
  const datos = await tw(`/helper/get-escrow-by-contract-ids?${p}`);
  const lista = Array.isArray(datos) ? datos : (datos.data ?? datos.escrows ?? []);
  const e = lista.find((x) => x.contractId === id) ?? lista[0];
  if (!e) salir("Trustless Work no conoce ese contrato.", 1);
  return e;
}

async function firmarYEnviar(ruta, cuerpo, kp) {
  const r = await tw(ruta, cuerpo);
  if (typeof r.unsignedTransaction !== "string") salir(`Trustless Work no devolvió la transacción para ${ruta}.`, 1);
  const tx = TransactionBuilder.fromXDR(r.unsignedTransaction, RED);
  tx.sign(kp);
  await tw("/helper/send-transaction", { signedXdr: tx.toXDR() });
}

function resumen(e) {
  const f = e.flags ?? {};
  const etapa = f.resolved ? "resuelto" : f.disputed ? "en disputa" : f.released ? "liberado" : Number(e.balance) >= Number(e.amount) ? "fondeado" : "esperando fondos";
  console.log(`Contrato   ${e.contractId}`);
  console.log(`Pago       ${e.engagementId ?? "—"}`);
  console.log(`Estado     ${etapa}`);
  console.log(`Monto      ${e.amount} ${e.trustline?.symbol ?? ""} · saldo ${e.balance ?? 0}`);
  console.log(`Comisión   ${e.platformFee ?? 0}%`);
  console.log(`Recibe     ${e.roles?.receiver ?? "—"}`);
}

async function escrow([accion, id, destino]) {
  contrato(id);
  const e = await verEscrow(id);
  if (accion === "ver") return resumen(e);
  const { plataforma, resolutor } = cuentas();
  const f = e.flags ?? {};
  if (f.released || f.resolved) salir("Ese escrow ya terminó.", 1);
  if (accion === "liberar") {
    if (f.disputed) salir("Está en disputa: usa devolver.", 1);
    if (!(Number(e.balance) > 0)) salir("Ese escrow no tiene fondos.", 1);
    await firmarYEnviar("/escrow/single-release/approve-milestone", { contractId: id, milestoneIndex: "0", approver: plataforma.publicKey() }, plataforma);
    await firmarYEnviar("/escrow/single-release/release-funds", { contractId: id, releaseSigner: plataforma.publicKey() }, plataforma);
    console.log("Liberado a la profesional.");
    return;
  }
  if (accion === "devolver") {
    direccion(destino, "dirección del builder");
    if (!(Number(e.balance) > 0)) salir("Ese escrow no tiene fondos.", 1);
    if (!f.disputed) await firmarYEnviar("/escrow/single-release/dispute-escrow", { contractId: id, signer: plataforma.publicKey() }, plataforma);
    await firmarYEnviar("/escrow/single-release/resolve-dispute", {
      contractId: id, disputeResolver: resolutor.publicKey(),
      distributions: [{ address: destino, amount: Number(e.balance) }],
    }, resolutor);
    console.log(`Devuelto ${e.balance} al builder.`);
    return;
  }
  salir("Usa: escrow ver|liberar|devolver <contrato> [dirección del builder]");
}

const COMANDOS = { preparar, estado, financiar, lineas, "desplegar-token": desplegarToken, acunar, escrow };
if (!COMANDOS[comando]) {
  salir("Usa: node scripts/stellar.mjs preparar | estado | financiar | lineas | desplegar-token | acunar <G…> <monto> | escrow ver|liberar|devolver <C…> [G…]");
}
try {
  await COMANDOS[comando](resto);
} catch (e) {
  salir(`Error: ${e?.response?.data?.extras?.result_codes ? JSON.stringify(e.response.data.extras.result_codes) : (e?.message ?? e)}`, 1);
}
