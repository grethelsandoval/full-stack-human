import { afterEach, describe, expect, it, vi } from "vitest";
import {
  Account,
  Asset,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
} from "@stellar/stellar-sdk";
import { escrowTrustless } from "./escrow-trustless.ts";
import type { PedidoEscrow } from "./escrow.ts";

const plataforma = Keypair.random();
const resolutor = Keypair.random();
const emisor = Keypair.random().publicKey();
const receptor = Keypair.random().publicKey();
const pagador = Keypair.random().publicKey();
const apiKey = "tw_test_key";

const ENTORNO = [
  "TRUSTLESS_WORK_API_KEY",
  "FSH_STELLAR_CLAVE_PLATAFORMA",
  "FSH_STELLAR_CLAVE_RESOLUTOR",
  "FSH_USDC_EMISOR",
  "STELLAR_RED",
] as const;

const antes = Object.fromEntries(ENTORNO.map((nombre) => [nombre, process.env[nombre]]));

function xdrSinFirmar(fuente: string) {
  return new TransactionBuilder(new Account(fuente, "0"), {
    fee: "100",
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(
      Operation.payment({
        destination: fuente,
        asset: Asset.native(),
        amount: "1",
      }),
    )
    .setTimeout(30)
    .build()
    .toXDR();
}

function firmadaPor(xdr: string, quien: Keypair) {
  const tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET);
  const esperada = Buffer.from(quien.signatureHint());
  return tx.signatures.some((firma) =>
    Buffer.from(firma.hint.value).equals(esperada),
  );
}

function json(datos: unknown, status = 200, extra?: Record<string, string>) {
  return new Response(JSON.stringify(datos), {
    status,
    headers: { "content-type": "application/json", ...extra },
  });
}

interface Llamada {
  url: string;
  body?: string;
  headers: Headers;
}

function pedido(clave = "pago-1"): PedidoEscrow {
  return {
    clave,
    receptor,
    pagador,
    monto: 300,
    activo: { codigo: "USDC", emisor },
    comisionPct: 2.5,
  };
}

function montar(
  responder: (url: string, init: RequestInit | undefined) => Response,
) {
  process.env.TRUSTLESS_WORK_API_KEY = apiKey;
  process.env.FSH_STELLAR_CLAVE_PLATAFORMA = plataforma.secret();
  process.env.FSH_STELLAR_CLAVE_RESOLUTOR = resolutor.secret();
  process.env.FSH_USDC_EMISOR = emisor;
  process.env.STELLAR_RED = "testnet";

  const llamadas: Llamada[] = [];
  const fetchMock: typeof fetch = async (input, init) => {
    const url = String(input);
    llamadas.push({
      url,
      body: typeof init?.body === "string" ? init.body : undefined,
      headers: new Headers(init?.headers),
    });
    return responder(url, init);
  };
  return { llamadas, escrow: escrowTrustless({ fetch: fetchMock }) };
}

function sinClaves(texto: string) {
  expect(texto.includes(plataforma.secret())).toBe(false);
  expect(texto.includes(resolutor.secret())).toBe(false);
}

afterEach(() => {
  vi.restoreAllMocks();
  for (const nombre of ENTORNO) {
    if (antes[nombre] === undefined) delete process.env[nombre];
    else process.env[nombre] = antes[nombre];
  }
});

describe("escrow de Trustless Work", () => {
  it("el despliegue manda roles, monto, platformFee y activo", async () => {
    const xdr = xdrSinFirmar(plataforma.publicKey());
    const { llamadas, escrow } = montar((url) => {
      if (url.includes("/helper/get-escrows-by-role")) return json([]);
      if (url.includes("/deployer/single-release")) {
        return json({ status: "SUCCESS", unsignedTransaction: xdr });
      }
      if (url.includes("/helper/send-transaction")) {
        return json({ status: "SUCCESS", contractId: "CCONTRATO", message: "ok" });
      }
      return json({ message: "no" }, 404);
    });

    const contrato = await escrow.desplegar(pedido());
    const deploy = llamadas.find((llamada) =>
      llamada.url.includes("/deployer/single-release"),
    );

    expect(contrato.id).toBe("CCONTRATO");
    expect(deploy?.headers.get("x-api-key")).toBe(apiKey);
    expect(deploy?.headers.get("authorization")).toBeNull();
    expect(JSON.parse(deploy?.body ?? "{}")).toMatchObject({
      signer: plataforma.publicKey(),
      engagementId: "pago-1",
      amount: 3,
      platformFee: 2.5,
      roles: {
        approver: plataforma.publicKey(),
        serviceProvider: plataforma.publicKey(),
        releaseSigner: plataforma.publicKey(),
        platformAddress: plataforma.publicKey(),
        disputeResolver: resolutor.publicKey(),
        receiver: receptor,
      },
      trustline: { address: emisor, symbol: "USDC" },
    });
    for (const llamada of llamadas) sinClaves(llamada.body ?? "");
  });

  it("firma en el servidor y la clave no aparece en el cuerpo ni en el error", async () => {
    const xdr = xdrSinFirmar(plataforma.publicKey());
    const xdrFondeo = xdrSinFirmar(pagador);
    const registros: string[] = [];
    vi.spyOn(console, "log").mockImplementation((...partes) => {
      registros.push(partes.map(String).join(" "));
    });
    vi.spyOn(console, "error").mockImplementation((...partes) => {
      registros.push(partes.map(String).join(" "));
    });
    vi.spyOn(console, "warn").mockImplementation((...partes) => {
      registros.push(partes.map(String).join(" "));
    });

    const { llamadas, escrow } = montar((url) => {
      if (url.includes("/helper/get-escrows-by-role")) return json([]);
      if (url.includes("/deployer/single-release")) {
        return json({ status: "SUCCESS", unsignedTransaction: xdr });
      }
      if (url.includes("/helper/send-transaction")) {
        return json({ status: "SUCCESS", contractId: "CCONTRATO", message: "ok" });
      }
      if (url.includes("/fund-escrow")) {
        return json({ status: "SUCCESS", unsignedTransaction: xdrFondeo });
      }
      return json({ message: "no" }, 404);
    });

    const contrato = await escrow.desplegar(pedido());
    const fondeo = await escrow.prepararFondeo(contrato.id);
    const envio = llamadas.find((llamada) =>
      llamada.url.includes("/helper/send-transaction"),
    );
    const firmado = JSON.parse(envio?.body ?? "{}").signedXdr as string;

    expect(firmadaPor(firmado, plataforma)).toBe(true);
    expect(firmadaPor(firmado, resolutor)).toBe(false);
    expect(fondeo).toEqual({ xdr: xdrFondeo, red: "testnet" });
    expect(
      llamadas.filter((llamada) => llamada.url.includes("/helper/send-transaction")),
    ).toHaveLength(1);
    for (const llamada of llamadas) {
      sinClaves(llamada.body ?? "");
      sinClaves(JSON.stringify(Object.fromEntries(llamada.headers.entries())));
    }

    const { escrow: roto } = montar((url) => {
      if (url.includes("/helper/get-escrows-by-role")) return json([]);
      if (url.includes("/deployer/single-release")) {
        return json({ status: "SUCCESS", unsignedTransaction: "no-es-xdr" });
      }
      return json({ message: "no" }, 500);
    });
    const error = await roto.desplegar(pedido("pago-roto")).then(
      () => null,
      (fallo: unknown) => fallo,
    );
    expect(error).toBeInstanceOf(Error);
    sinClaves(String(error));
    sinClaves(registros.join("\n"));
  });

  it("resuelve la disputa con la otra cuenta y deja todo al pagador", async () => {
    const xdrPlataforma = xdrSinFirmar(plataforma.publicKey());
    const xdrResolutor = xdrSinFirmar(resolutor.publicKey());
    let enDisputa = false;
    const { llamadas, escrow } = montar((url) => {
      if (url.includes("/helper/get-escrows-by-role")) return json([]);
      if (url.includes("/deployer/single-release")) {
        return json({ status: "SUCCESS", unsignedTransaction: xdrPlataforma });
      }
      if (url.includes("/dispute-escrow")) {
        enDisputa = true;
        return json({ status: "SUCCESS", unsignedTransaction: xdrPlataforma });
      }
      if (url.includes("/resolve-dispute")) {
        return json({ status: "SUCCESS", unsignedTransaction: xdrResolutor });
      }
      if (url.includes("/helper/get-escrow-by-contract-ids")) {
        return json([
          {
            contractId: "CCONTRATO",
            engagementId: "pago-disputa",
            amount: 3,
            balance: 3,
            platformFee: 2.5,
            roles: { receiver: receptor },
            trustline: { address: emisor, symbol: "USDC" },
            flags: enDisputa ? { disputed: true } : {},
          },
        ]);
      }
      if (url.includes("/helper/send-transaction")) {
        return json({ status: "SUCCESS", contractId: "CCONTRATO", message: "ok" });
      }
      return json({ message: "no" }, 404);
    });

    const contrato = await escrow.desplegar(pedido("pago-disputa"));
    await escrow.disputar(contrato.id);
    await escrow.resolver(contrato.id);

    const disputa = llamadas.find((llamada) => llamada.url.includes("/dispute-escrow"));
    const resolucion = llamadas.find((llamada) =>
      llamada.url.includes("/resolve-dispute"),
    );
    const envios = llamadas.filter((llamada) =>
      llamada.url.includes("/helper/send-transaction"),
    );

    expect(JSON.parse(disputa?.body ?? "{}").signer).toBe(plataforma.publicKey());
    expect(JSON.parse(resolucion?.body ?? "{}")).toMatchObject({
      disputeResolver: resolutor.publicKey(),
      distributions: [{ address: pagador, amount: 3 }],
    });
    expect(firmadaPor(JSON.parse(envios[1]?.body ?? "{}").signedXdr, plataforma)).toBe(
      true,
    );
    expect(firmadaPor(JSON.parse(envios[2]?.body ?? "{}").signedXdr, resolutor)).toBe(
      true,
    );
    for (const llamada of llamadas) sinClaves(llamada.body ?? "");
  });

  it("un 429 se reintenta sin desplegar otro escrow", async () => {
    const xdr = xdrSinFirmar(plataforma.publicKey());
    let despliegues = 0;
    const { llamadas, escrow } = montar((url) => {
      if (url.includes("/helper/get-escrows-by-role")) return json([]);
      if (url.includes("/deployer/single-release")) {
        despliegues += 1;
        if (despliegues === 1) {
          return json({ code: "TOO_MANY_REQUESTS" }, 429, { "retry-after": "0" });
        }
        return json({ status: "SUCCESS", unsignedTransaction: xdr });
      }
      if (url.includes("/helper/send-transaction")) {
        return json({ status: "SUCCESS", contractId: "CCONTRATO", message: "ok" });
      }
      return json({ message: "no" }, 404);
    });

    const contrato = await escrow.desplegar(pedido("pago-reintento"));
    const repetido = await escrow.desplegar(pedido("pago-reintento"));
    const cuerpos = llamadas
      .filter((llamada) => llamada.url.includes("/deployer/single-release"))
      .map((llamada) => llamada.body);

    expect(contrato.id).toBe("CCONTRATO");
    expect(repetido.id).toBe(contrato.id);
    expect(cuerpos).toHaveLength(2);
    expect(cuerpos[0]).toBe(cuerpos[1]);
    expect(
      llamadas.filter((llamada) => llamada.url.includes("/helper/send-transaction")),
    ).toHaveLength(1);
  });

  it("otra instancia resuelve la disputa con la billetera que guarda la base", async () => {
    const xdr = xdrSinFirmar(resolutor.publicKey());
    const { llamadas, escrow } = montar((url) => {
      if (url.includes("/helper/get-escrow-by-contract-ids")) {
        return json([
          {
            contractId: "CCONTRATO",
            engagementId: "pago-frio",
            amount: 3,
            balance: 3,
            flags: { disputed: true },
          },
        ]);
      }
      if (url.includes("/resolve-dispute")) {
        return json({ status: "SUCCESS", unsignedTransaction: xdr });
      }
      if (url.includes("/helper/send-transaction")) {
        return json({ status: "SUCCESS" });
      }
      return json({ message: "no" }, 404);
    });

    await escrow.resolver("CCONTRATO", pagador);

    const resolucion = llamadas.find((l) => l.url.includes("/resolve-dispute"));
    expect(JSON.parse(resolucion?.body ?? "{}").distributions).toEqual([
      { address: pagador, amount: 3 },
    ]);
  });

  it("libera aunque un intento anterior ya dejó la sesión aprobada", async () => {
    const xdr = xdrSinFirmar(plataforma.publicKey());
    const { llamadas, escrow } = montar((url) => {
      if (url.includes("/helper/get-escrow-by-contract-ids")) {
        return json([
          { contractId: "CCONTRATO", engagementId: "pago-a", amount: 3, balance: 3 },
        ]);
      }
      if (url.includes("/approve-milestone")) {
        return json({ message: "already approved" }, 400);
      }
      if (url.includes("/release-funds")) {
        return json({ status: "SUCCESS", unsignedTransaction: xdr });
      }
      if (url.includes("/helper/send-transaction")) {
        return json({ status: "SUCCESS" });
      }
      return json({ message: "no" }, 404);
    });

    expect((await escrow.liberar("CCONTRATO")).estado).toBe("liberado");
    expect(llamadas.some((l) => l.url.includes("/release-funds"))).toBe(true);
  });
});
