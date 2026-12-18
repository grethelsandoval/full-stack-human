import { describe, expect, it } from "vitest";
import { escrowSimulado, type PedidoEscrow } from "./escrow.ts";

const pedido = (clave: string): PedidoEscrow => ({
  clave,
  receptor: "GPROFESIONAL",
  pagador: "GBUILDER",
  monto: 300,
  activo: { codigo: "USDC", emisor: "GEMISOR" },
  comisionPct: 2.5,
});

describe("escrow simulado", () => {
  it("desplegar dos veces con la misma clave devuelve el mismo contrato", async () => {
    const escrow = escrowSimulado();
    const primero = await escrow.desplegar(pedido("pago-1"));
    await escrow.fondear(primero.id);
    const segundo = await escrow.desplegar(pedido("pago-1"));

    expect(segundo.id).toBe(primero.id);
    expect(segundo.estado).toBe("fondeado");
    expect(await escrow.consultar(primero.id)).toEqual(segundo);

    await expect(
      escrow.desplegar({ ...pedido("pago-1"), monto: 500 }),
    ).rejects.toThrow(/clave/);
  });

  it("fondear, liberar y resolver cambian su estado", async () => {
    const escrow = escrowSimulado();
    const contrato = await escrow.desplegar(pedido("pago-libera"));
    expect(contrato.estado).toBe("desplegado");

    const fondeo = await escrow.prepararFondeo(contrato.id);
    expect(fondeo.red).toBe("testnet");
    expect(fondeo.xdr.length).toBeGreaterThan(0);
    expect((await escrow.consultar(contrato.id))?.estado).toBe("desplegado");

    expect((await escrow.fondear(contrato.id)).estado).toBe("fondeado");
    expect((await escrow.liberar(contrato.id)).estado).toBe("liberado");

    const disputa = await escrow.desplegar(pedido("pago-disputa"));
    await escrow.fondear(disputa.id);
    expect((await escrow.disputar(disputa.id)).estado).toBe("en_disputa");
    expect((await escrow.resolver(disputa.id)).estado).toBe("resuelto");
  });

  it("liberar sin fondos falla", async () => {
    const escrow = escrowSimulado();
    const contrato = await escrow.desplegar(pedido("pago-vacio"));
    await expect(escrow.liberar(contrato.id)).rejects.toThrow(/fondos/);
    expect((await escrow.consultar(contrato.id))?.estado).toBe("desplegado");
  });

  it("un fallo programado lanza sin cambiar el estado", async () => {
    const escrow = escrowSimulado();
    const contrato = await escrow.desplegar(pedido("pago-fallo"));
    await escrow.fondear(contrato.id);
    escrow.programar("fallo");
    await expect(escrow.liberar(contrato.id)).rejects.toThrow(/sin conexión/);
    expect((await escrow.consultar(contrato.id))?.estado).toBe("fondeado");
  });
});
