/**
 * Escrow single-release en la API de testnet de Trustless Work.
 * Quien abre la disputa es la plataforma; la resuelve otra cuenta.
 * Las dos firmas se hacen aquí. Ninguna clave sale en cuerpos ni errores.
 */
import { Keypair, Networks, TransactionBuilder } from "@stellar/stellar-sdk";
import type {
  ContratoEscrow,
  Escrow,
  EstadoEscrow,
  FondeoEscrow,
  PedidoEscrow,
} from "./escrow.ts";

const BASE = "https://dev.api.trustlesswork.com";
/** La documentación pide esta cabecera, no Authorization. */
const CABECERA = "x-api-key";
const TOPE_POR_MINUTO = 50;
const VENTANA_MS = 60_000;
const REINTENTOS_429 = 3;

export interface OpcionesEscrow {
  fetch?: typeof fetch;
}

interface Guardado {
  pedido: PedidoEscrow;
  contrato: ContratoEscrow;
}

interface CrudoEscrow {
  contractId?: unknown;
  engagementId?: unknown;
  amount?: unknown;
  balance?: unknown;
  platformFee?: unknown;
  roles?: { receiver?: unknown };
  trustline?: { address?: unknown; symbol?: unknown };
  flags?: {
    disputed?: unknown;
    released?: unknown;
    resolved?: unknown;
  };
}

export function escrowTrustless(opciones: OpcionesEscrow = {}): Escrow {
  const pedirRed = opciones.fetch ?? fetch;
  const apiKey = exigirEnv("TRUSTLESS_WORK_API_KEY");
  const secretoPlataforma = exigirEnv("FSH_STELLAR_CLAVE_PLATAFORMA");
  const secretoResolutor = exigirEnv("FSH_STELLAR_CLAVE_RESOLUTOR");
  const plataforma = cuenta(secretoPlataforma);
  const resolutor = cuenta(secretoResolutor);
  const secretos = [secretoPlataforma, secretoResolutor, apiKey];
  const porClave = new Map<string, Guardado>();
  const porId = new Map<string, Guardado>();
  const marcas: number[] = [];

  function fallar(mensaje: string): never {
    rechazar(mensaje, secretos);
  }

  const copiar = (contrato: ContratoEscrow): ContratoEscrow => ({
    ...contrato,
    activo: { ...contrato.activo },
  });

  const recordar = (
    pedido: PedidoEscrow,
    id: string,
    estado: EstadoEscrow,
    saldo: number,
  ) => {
    const contrato: ContratoEscrow = {
      id,
      clave: pedido.clave,
      estado,
      receptor: pedido.receptor,
      pagador: pedido.pagador,
      monto: pedido.monto,
      activo: { ...pedido.activo },
      comisionPct: pedido.comisionPct,
      saldo,
    };
    const guardado = { pedido, contrato };
    porClave.set(pedido.clave, guardado);
    porId.set(id, guardado);
    return copiar(contrato);
  };

  const fijar = (id: string, estado: EstadoEscrow) => {
    const guardado = porId.get(id);
    if (!guardado) fallar("No hay un escrow con ese contrato.");
    guardado.contrato = { ...guardado.contrato, estado };
    return copiar(guardado.contrato);
  };

  async function dormir(ms: number) {
    if (ms <= 0) return;
    await new Promise((resolver) => setTimeout(resolver, ms));
  }

  async function cupo() {
    const ahora = Date.now();
    while (marcas.length > 0 && ahora - marcas[0]! >= VENTANA_MS) marcas.shift();
    if (marcas.length >= TOPE_POR_MINUTO) {
      await dormir(VENTANA_MS - (ahora - marcas[0]!) + 1);
      await cupo();
      return;
    }
    marcas.push(Date.now());
  }

  async function pedir(ruta: string, cuerpo?: unknown): Promise<unknown> {
    const body = cuerpo === undefined ? undefined : JSON.stringify(cuerpo);
    if (body && secretos.some((secreto) => body.includes(secreto))) {
      fallar("La solicitud no puede incluir una clave.");
    }
    let intento = 0;
    for (;;) {
      await cupo();
      let respuesta: Response;
      try {
        respuesta = await pedirRed(`${BASE}${ruta}`, {
          method: body === undefined ? "GET" : "POST",
          headers: {
            "content-type": "application/json",
            [CABECERA]: apiKey,
          },
          body,
        });
      } catch {
        fallar("Escrow sin conexión.");
      }
      if (respuesta.status === 429 && intento < REINTENTOS_429) {
        intento += 1;
        await respuesta.text().catch(() => "");
        await dormir(espera(respuesta, intento));
        continue;
      }
      const texto = await respuesta.text();
      if (respuesta.status === 404 || ausente(respuesta.status, texto)) return null;
      if (!respuesta.ok) fallar(`Trustless Work respondió ${respuesta.status}.`);
      if (!texto) return {};
      try {
        return JSON.parse(texto) as unknown;
      } catch {
        fallar("Trustless Work devolvió una respuesta ilegible.");
      }
    }
  }

  function xdrDe(respuesta: unknown): string {
    if (!respuesta || typeof respuesta !== "object") {
      fallar("Trustless Work no devolvió la transacción.");
    }
    const datos = respuesta as { status?: unknown; unsignedTransaction?: unknown };
    if (datos.status && datos.status !== "SUCCESS") {
      fallar("Trustless Work rechazó la transacción.");
    }
    if (typeof datos.unsignedTransaction !== "string" || !datos.unsignedTransaction) {
      fallar("Trustless Work no devolvió la transacción.");
    }
    return datos.unsignedTransaction;
  }

  async function firmarYEnviar(ruta: string, cuerpo: unknown, secreto: string) {
    const preparado = await pedir(ruta, cuerpo);
    const signedXdr = firmar(xdrDe(preparado), secreto);
    return pedir("/helper/send-transaction", { signedXdr });
  }

  function mapear(crudo: CrudoEscrow, guardado: Guardado | undefined): ContratoEscrow {
    const monto = guardado?.contrato.monto ?? centavos(crudo.amount);
    const saldo = centavos(crudo.balance);
    const flags = crudo.flags ?? {};
    let estado: EstadoEscrow = "desplegado";
    if (flags.resolved === true) estado = "resuelto";
    else if (flags.disputed === true) estado = "en_disputa";
    else if (flags.released === true) estado = "liberado";
    else if (monto > 0 && saldo >= monto) estado = "fondeado";
    const receptor =
      typeof crudo.roles?.receiver === "string"
        ? crudo.roles.receiver
        : (guardado?.contrato.receptor ?? "");
    const codigo =
      typeof crudo.trustline?.symbol === "string"
        ? crudo.trustline.symbol
        : (guardado?.contrato.activo.codigo ?? "USDC");
    const emisor =
      typeof crudo.trustline?.address === "string"
        ? crudo.trustline.address
        : (guardado?.contrato.activo.emisor ?? "");
    return {
      id: typeof crudo.contractId === "string" ? crudo.contractId : (guardado?.contrato.id ?? ""),
      clave:
        typeof crudo.engagementId === "string"
          ? crudo.engagementId
          : (guardado?.contrato.clave ?? ""),
      estado,
      receptor,
      pagador: guardado?.contrato.pagador ?? "",
      monto,
      activo: { codigo, emisor },
      comisionPct:
        typeof crudo.platformFee === "number"
          ? crudo.platformFee
          : (guardado?.contrato.comisionPct ?? 0),
      saldo,
    };
  }

  async function consultar(contratoId: string): Promise<ContratoEscrow | null> {
    const guardado = porId.get(contratoId);
    const params = new URLSearchParams();
    params.append("contractIds[]", contratoId);
    params.set("validateOnChain", "true");
    const datos = await pedir(`/helper/get-escrow-by-contract-ids?${params}`);
    const lista = comoLista(datos);
    const crudo = lista.find(
      (item) => item.contractId === contratoId || lista.length === 1,
    );
    if (!crudo) return guardado ? copiar(guardado.contrato) : null;
    const contrato = mapear(crudo, guardado);
    if (guardado) guardado.contrato = contrato;
    else if (contrato.clave) {
      porId.set(contratoId, {
        pedido: pedidoDe(contrato),
        contrato,
      });
    }
    return copiar(contrato);
  }

  async function exigir(contratoId: string) {
    const contrato = await consultar(contratoId);
    if (!contrato) fallar("No hay un escrow con ese contrato.");
    return contrato;
  }

  async function buscarId(clave: string): Promise<string | null> {
    const params = new URLSearchParams({
      role: "platformAddress",
      roleAddress: plataforma.publicKey(),
      engagementId: clave,
      type: "single-release",
    });
    const datos = await pedir(`/helper/get-escrows-by-role?${params}`);
    const hallado = comoLista(datos).find((item) => item.engagementId === clave);
    return typeof hallado?.contractId === "string" ? hallado.contractId : null;
  }

  return {
    async desplegar(pedido) {
      if (!Number.isSafeInteger(pedido.monto) || pedido.monto <= 0) {
        fallar("El monto debe ser un entero positivo en centavos.");
      }
      const previo = porClave.get(pedido.clave);
      if (previo) {
        if (!mismoPedido(previo.pedido, pedido)) {
          fallar("La clave ya se usó en otro contrato.");
        }
        return copiar(previo.contrato);
      }
      const yaHecho = await buscarId(pedido.clave);
      if (yaHecho) {
        recordar(pedido, yaHecho, "desplegado", 0);
        return (await consultar(yaHecho)) ?? copiar(porId.get(yaHecho)!.contrato);
      }
      const publico = plataforma.publicKey();
      const preparado = await pedir("/deployer/single-release", {
        signer: publico,
        engagementId: pedido.clave,
        title: "Sesión",
        description: "Sesión",
        roles: {
          approver: publico,
          serviceProvider: publico,
          releaseSigner: publico,
          platformAddress: publico,
          disputeResolver: resolutor.publicKey(),
          receiver: pedido.receptor,
        },
        amount: unidades(pedido.monto),
        platformFee: pedido.comisionPct,
        trustline: {
          address: pedido.activo.emisor,
          symbol: pedido.activo.codigo,
        },
        milestones: [{ description: "Sesión" }],
      });
      const signedXdr = firmar(xdrDe(preparado), secretoPlataforma);
      const enviado = await pedir("/helper/send-transaction", { signedXdr });
      const id = idDe(enviado) ?? idDe(preparado);
      if (!id) fallar("Trustless Work no devolvió el contrato.");
      return recordar(pedido, id, "desplegado", 0);
    },

    async prepararFondeo(contratoId) {
      const guardado = porId.get(contratoId);
      if (!guardado) fallar("No hay un escrow con ese contrato.");
      const actual = await exigir(contratoId);
      if (actual.estado !== "desplegado") {
        fallar("El escrow no está pendiente de fondeo.");
      }
      const falta = actual.monto - actual.saldo;
      const preparado = await pedir("/escrow/single-release/fund-escrow", {
        contractId: contratoId,
        signer: guardado.pedido.pagador,
        amount: unidades(falta > 0 ? falta : actual.monto),
      });
      return { xdr: xdrDe(preparado), red: "testnet" } satisfies FondeoEscrow;
    },

    consultar,

    async liberar(contratoId) {
      const actual = await exigir(contratoId);
      if (actual.estado !== "fondeado") fallar("El escrow no tiene fondos.");
      const publico = plataforma.publicKey();
      try {
        await firmarYEnviar(
          "/escrow/single-release/approve-milestone",
          { contractId: contratoId, milestoneIndex: "0", approver: publico },
          secretoPlataforma,
        );
      } catch {
        // Un intento anterior pudo dejarlo aprobado. Si no lo está, el contrato
        // rechaza la liberación de abajo y no se mueve nada.
      }
      await firmarYEnviar(
        "/escrow/single-release/release-funds",
        { contractId: contratoId, releaseSigner: publico },
        secretoPlataforma,
      );
      return fijar(contratoId, "liberado");
    },

    async disputar(contratoId) {
      const actual = await exigir(contratoId);
      if (actual.estado !== "fondeado") fallar("El escrow no tiene fondos.");
      await firmarYEnviar(
        "/escrow/single-release/dispute-escrow",
        { contractId: contratoId, signer: plataforma.publicKey() },
        secretoPlataforma,
      );
      return fijar(contratoId, "en_disputa");
    },

    async resolver(contratoId, pagador) {
      const actual = await exigir(contratoId);
      if (actual.estado !== "en_disputa") fallar("El escrow no está en disputa.");
      const guardado = porId.get(contratoId);
      const destino = guardado?.pedido.pagador || actual.pagador || pagador;
      if (!destino) fallar("No hay un escrow con ese contrato.");
      await firmarYEnviar(
        "/escrow/single-release/resolve-dispute",
        {
          contractId: contratoId,
          disputeResolver: resolutor.publicKey(),
          distributions: [{ address: destino, amount: unidades(actual.saldo || actual.monto) }],
        },
        secretoResolutor,
      );
      return fijar(contratoId, "resuelto");
    },
  };
}

function rechazar(mensaje: string, secretos: readonly string[]): never {
  let salida = mensaje;
  for (const secreto of secretos) salida = salida.split(secreto).join("…");
  throw new Error(salida);
}

function exigirEnv(nombre: string) {
  const valor = process.env[nombre];
  if (!valor) throw new Error(`Falta ${nombre}.`);
  return valor;
}

function cuenta(secreto: string) {
  try {
    return Keypair.fromSecret(secreto);
  } catch {
    throw new Error("La clave de firma no es válida.");
  }
}

function firmar(xdr: string, secreto: string) {
  try {
    const tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET);
    tx.sign(Keypair.fromSecret(secreto));
    return tx.toXDR();
  } catch {
    throw new Error("No se pudo firmar la transacción.");
  }
}

function espera(respuesta: Response, intento: number) {
  const crudo = respuesta.headers.get("retry-after");
  const segundos = crudo === null ? Number.NaN : Number(crudo);
  if (Number.isFinite(segundos) && segundos >= 0) return segundos * 1000;
  return Math.min(VENTANA_MS, 500 * 2 ** (intento - 1));
}

function ausente(status: number, texto: string) {
  return status === 500 && /not found|no escrow/i.test(texto);
}

function unidades(centavos: number) {
  return Number((centavos / 100).toFixed(2));
}

function centavos(valor: unknown) {
  const numero = typeof valor === "number" ? valor : Number(valor);
  if (!Number.isFinite(numero) || numero <= 0) return 0;
  return Math.round(numero * 100);
}

function idDe(respuesta: unknown) {
  if (!respuesta || typeof respuesta !== "object") return;
  const datos = respuesta as { contractId?: unknown; escrow?: { contractId?: unknown } };
  if (typeof datos.contractId === "string") return datos.contractId;
  if (typeof datos.escrow?.contractId === "string") return datos.escrow.contractId;
}

function comoLista(datos: unknown): CrudoEscrow[] {
  if (Array.isArray(datos)) return datos.filter(esCrudo);
  if (datos && typeof datos === "object" && Array.isArray((datos as { data?: unknown }).data)) {
    return (datos as { data: unknown[] }).data.filter(esCrudo);
  }
  return [];
}

function esCrudo(valor: unknown): valor is CrudoEscrow {
  return Boolean(valor) && typeof valor === "object";
}

function pedidoDe(contrato: ContratoEscrow): PedidoEscrow {
  return {
    clave: contrato.clave,
    receptor: contrato.receptor,
    pagador: contrato.pagador,
    monto: contrato.monto,
    activo: { ...contrato.activo },
    comisionPct: contrato.comisionPct,
  };
}

function mismoPedido(guardado: PedidoEscrow, pedido: PedidoEscrow) {
  return (
    guardado.receptor === pedido.receptor &&
    guardado.pagador === pedido.pagador &&
    guardado.monto === pedido.monto &&
    guardado.comisionPct === pedido.comisionPct &&
    guardado.activo.codigo === pedido.activo.codigo &&
    guardado.activo.emisor === pedido.activo.emisor
  );
}
