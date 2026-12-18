import { describe, expect, it } from "vitest";
import { escrowSimulado } from "./escrow.ts";
import { pasarelaUsdc } from "./pasarela-usdc.ts";
import { redSimulada, type Activo } from "./red-stellar.ts";

const activo: Activo = { codigo: "USDC", emisor: "GEMISOR" };
const pagador = "GBUILDER";
const destino = "GPROFESIONAL";

function datos(clave: string) {
  return {
    clave,
    monto: 300,
    moneda: "USDC",
    pagador,
    destino,
    comisionPct: 2.5,
  };
}

async function lista(red: ReturnType<typeof redSimulada>, cuenta: string) {
  await red.financiarConFriendbot(cuenta);
  red.abrirLinea(cuenta, activo);
}

describe("pasarela USDC", () => {
  it("cobra una sola vez por clave y queda pendiente de la firma del pagador", async () => {
    const escrow = escrowSimulado();
    const red = redSimulada();
    await lista(red, destino);
    const pasarela = pasarelaUsdc({ escrow, red, activo });

    const primera = await pasarela.cobrar(datos("pago-1"));
    const segunda = await pasarela.cobrar(datos("pago-1"));

    expect(segunda.id).toBe(primera.id);
    expect(primera.estado).toBe("pendiente");
    expect(primera.firmar?.red).toBe("testnet");
    expect(primera.firmar?.xdr.length).toBeGreaterThan(0);
    expect(await escrow.consultar(primera.id)).toMatchObject({
      clave: "pago-1",
      receptor: destino,
      pagador,
      comisionPct: 2.5,
      saldo: 0,
    });
  });

  it("consultar da hecha con el monto completo y sigue pendiente si el fondeo es parcial", async () => {
    const escrow = escrowSimulado();
    const red = redSimulada();
    await lista(red, destino);
    const pasarela = pasarelaUsdc({ escrow, red, activo });
    const operacion = await pasarela.cobrar(datos("pago-fondeo"));

    expect((await pasarela.consultar("pago-fondeo"))?.estado).toBe("pendiente");

    await escrow.fondear(operacion.id, 100);
    expect(await pasarela.consultar("pago-fondeo")).toEqual({
      id: operacion.id,
      estado: "pendiente",
      firmar: operacion.firmar,
    });

    await escrow.fondear(operacion.id, 200);
    expect(await pasarela.consultar("pago-fondeo")).toEqual({
      id: operacion.id,
      estado: "hecha",
    });
  });

  it("rechaza sin desplegar si el destino no tiene línea de confianza", async () => {
    const escrow = escrowSimulado();
    const red = redSimulada();
    await red.financiarConFriendbot(destino);
    const pasarela = pasarelaUsdc({ escrow, red, activo });

    const operacion = await pasarela.cobrar(datos("pago-sin-linea"));

    expect(operacion).toEqual({ id: "pago-sin-linea", estado: "rechazada" });
    expect(await escrow.consultar("escrow_pago-sin-linea")).toBeNull();
  });

  it("liberar deja el fondeo en el destino y devolver lo devuelve todo al pagador", async () => {
    const escrow = escrowSimulado();
    const red = redSimulada();
    await lista(red, destino);
    const pasarela = pasarelaUsdc({ escrow, red, activo });

    const cobro = await pasarela.cobrar(datos("pago-libera"));
    await escrow.fondear(cobro.id);
    await pasarela.liberar({
      ...datos("pago-libera"),
      cobroId: cobro.id,
      profesionalId: "pro-1",
    });
    expect(await escrow.consultar(cobro.id)).toMatchObject({
      estado: "liberado",
      receptor: destino,
    });

    const vuelta = await pasarela.cobrar(datos("pago-devuelve"));
    await escrow.fondear(vuelta.id);
    await pasarela.devolver({ ...datos("pago-devuelve"), cobroId: vuelta.id });
    expect(await escrow.consultar(vuelta.id)).toMatchObject({
      estado: "resuelto",
      pagador,
    });
  });

  it("un fallo de red lanza y repetir no despliega otro escrow", async () => {
    const escrow = escrowSimulado();
    const red = redSimulada();
    await lista(red, destino);
    const pasarela = pasarelaUsdc({ escrow, red, activo });
    escrow.programar("ok", "fallo");

    await expect(pasarela.cobrar(datos("pago-corte"))).rejects.toThrow(
      /sin conexión/,
    );

    const yaDesplegado = await escrow.consultar("escrow_pago-corte");
    expect(yaDesplegado?.clave).toBe("pago-corte");

    const reintento = await pasarela.cobrar(datos("pago-corte"));
    const otra = await pasarela.cobrar(datos("pago-corte"));

    expect(reintento.id).toBe(yaDesplegado?.id);
    expect(otra.id).toBe(yaDesplegado?.id);
    expect(reintento.estado).toBe("pendiente");
  });
});
