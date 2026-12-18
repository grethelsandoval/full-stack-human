import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { crearEntorno, type Entorno } from "../../../pruebas/entorno.ts";
import {
  crearModuloPublicado,
  crearPersona,
  crearProfesional,
} from "../../../pruebas/semillas.ts";
import type { Db } from "../../../servidor/comun/db.ts";
import type { Identidad } from "../../../servidor/comun/tipos.ts";
import { dibujarPagina } from "../../panel/prueba";
import Precios from "./precios";

const AHORA = "2026-12-17T12:00:00.000Z";
const LUNES_10 = "2026-12-21T14:00:00.000Z";
const LUNES_11 = "2026-12-21T15:00:00.000Z";
const LUNES_12 = "2026-12-21T16:00:00.000Z";

const ADMIN: Identidad = {
  id: "00000000-0000-4000-8000-0000000000a1",
  correo: "admin@ejemplo.com",
  rol: "administracion",
};

interface MonedaVista {
  moneda: string;
  centavos: number | null;
  activa: boolean;
  actualizadoEn: string | null;
}

interface Vista {
  monedas: MonedaVista[];
  profesional: { centavos: number | null; actualizadoEn: string | null };
}

let entorno: Entorno;
let db: Db;
let builder: Entorno;
let moduloA: string;
let moduloB: string;

beforeEach(async () => {
  entorno = await crearEntorno({ identidad: ADMIN, ahora: AHORA });
  db = entorno.contexto.db;
  const profesional = await crearProfesional(db);
  moduloA = (
    await crearModuloPublicado(db, profesional.id, { nombre: "Módulo A" })
  ).modulo_id;
  moduloB = (
    await crearModuloPublicado(db, profesional.id, { nombre: "Módulo B" })
  ).modulo_id;
  const persona = await crearPersona(db);
  builder = entorno.como({
    id: persona.id,
    correo: persona.correo ?? "builder@ejemplo.com",
    rol: "builder",
  });
  for (const hora of [LUNES_10, LUNES_11, LUNES_12]) {
    await db.consultar(
      "insert into casillas (profesional_id, inicia_en) values ($1, $2)",
      [profesional.id, hora],
    );
  }
});

async function leer() {
  const respuesta = await entorno.pedir("GET", "/api/admin/precios");
  expect(respuesta.estado).toBe(200);
  return respuesta.cuerpo as Vista;
}

async function sembrar(valores: {
  bob?: { centavos: number; activa?: boolean };
  ars?: { centavos: number; activa?: boolean };
  profesional?: number;
}) {
  const ahora = new Date(AHORA);
  if (valores.bob) {
    await db.consultar(
      `insert into precios (moneda, monto, activa, actualizado_en)
       values ('BOB', $1, $2, $3)`,
      [valores.bob.centavos, valores.bob.activa ?? false, ahora],
    );
  }
  if (valores.ars) {
    await db.consultar(
      `insert into precios (moneda, monto, activa, actualizado_en)
       values ('ARS', $1, $2, $3)`,
      [valores.ars.centavos, valores.ars.activa ?? false, ahora],
    );
  }
  if (valores.profesional !== undefined) {
    await db.consultar(
      `insert into ajustes (pago_profesional_bs, actualizado_en) values ($1, $2)`,
      [valores.profesional, ahora],
    );
  }
}

async function pagar(
  quien: Entorno,
  moduloId: string,
  hora: string,
  clave: string,
  moneda = "BOB",
) {
  const reserva = await quien.pedir("POST", "/api/reservas", {
    moduloId,
    iniciaEn: hora,
  });
  expect(reserva.estado).toBe(201);
  return quien.pedir("POST", "/api/pagos", {
    clave,
    moneda,
    alcance: "sesion",
    sesionId: reserva.cuerpo.sesion.id,
  });
}

const tarjeta = (nombre: string) =>
  screen.findByRole("article", { name: nombre });

const montos = async () =>
  db.consultar<{ moneda: string; monto: number; activa: boolean }>(
    "select moneda, monto, activa from precios order by moneda",
  );

describe("Precios", () => {
  it("arranca sin precios, con las monedas apagadas y los pagos en pausa", async () => {
    await dibujarPagina(Precios, { entorno });
    const bolivianos = await tarjeta("Bolivianos (Bs)");
    const pesos = await tarjeta("Pesos argentinos (ARS)");
    expect(bolivianos).toHaveTextContent("Sin precio");
    expect(bolivianos).toHaveTextContent("Desactivada");
    expect(pesos).toHaveTextContent("Sin precio");
    expect(pesos).toHaveTextContent("Desactivada");
    const pausa = screen.getByRole("alert");
    expect(pausa).toHaveTextContent("No hay ninguna moneda activa.");
    expect(pausa).toHaveTextContent("Los pagos están en pausa");
    expect(pausa).toHaveTextContent("no se les cobra nada");
    expect(
      screen.getByRole("region", { name: "Lo que recibe la profesional" }),
    ).toHaveTextContent("Por definir");
    expect(await db.consultar("select * from precios")).toEqual([]);
  });

  it("CP-N-08: al confirmar, el precio nuevo se cobra en todos los módulos y lo demás no cambia", async () => {
    await sembrar({
      bob: { centavos: 15_000, activa: true },
      ars: { centavos: 1_500_000, activa: true },
      profesional: 7_000,
    });
    const viejo = await pagar(builder, moduloA, LUNES_10, "pago-viejo");
    expect(viejo.cuerpo.pago.monto).toBe(15_000);

    await dibujarPagina(Precios, { entorno });
    const bolivianos = await tarjeta("Bolivianos (Bs)");
    expect(bolivianos).toHaveTextContent("150 Bs");
    expect(await tarjeta("Pesos argentinos (ARS)")).toHaveTextContent(
      "15.000 ARS",
    );

    await userEvent.click(
      within(bolivianos).getByRole("button", { name: "Cambiar precio" }),
    );
    const dialogo = screen.getByRole("dialog", {
      name: "Cambia el precio en bolivianos",
    });
    expect(dialogo).toHaveTextContent(
      "Ahora: 150 Bs. Vale para los pagos nuevos; lo ya pagado no cambia.",
    );
    await userEvent.type(
      within(dialogo).getByLabelText("Precio por sesión, en Bs"),
      "100",
    );
    await userEvent.click(
      within(dialogo).getByRole("button", { name: "Confirmar" }),
    );

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Nuevo precio guardado. Vale para los pagos nuevos de todos los módulos.",
    );
    expect(await tarjeta("Bolivianos (Bs)")).toHaveTextContent("100 Bs");
    expect(await tarjeta("Pesos argentinos (ARS)")).toHaveTextContent(
      "15.000 ARS",
    );
    expect(screen.queryByRole("dialog")).toBeNull();

    const otra = await crearPersona(db);
    const nuevoA = await pagar(
      entorno.como({
        id: otra.id,
        correo: otra.correo ?? "builder2@ejemplo.com",
        rol: "builder",
      }),
      moduloA,
      LUNES_11,
      "pago-nuevo-a",
    );
    expect(nuevoA.estado).toBe(200);
    expect(nuevoA.cuerpo.pago).toMatchObject({ monto: 10_000, moneda: "BOB" });
    const nuevoB = await pagar(builder, moduloB, LUNES_12, "pago-nuevo-b");
    expect(nuevoB.cuerpo.pago).toMatchObject({ monto: 10_000, moneda: "BOB" });

    const filas = await db.consultar<{
      monto: number;
      moneda: string;
      clave: string;
    }>("select monto, moneda, clave from pagos order by clave");
    expect(filas).toEqual([
      { monto: 10_000, moneda: "BOB", clave: "pago-nuevo-a" },
      { monto: 10_000, moneda: "BOB", clave: "pago-nuevo-b" },
      { monto: 15_000, moneda: "BOB", clave: "pago-viejo" },
    ]);
    expect(await montos()).toEqual([
      { moneda: "ARS", monto: 1_500_000, activa: true },
      { moneda: "BOB", monto: 10_000, activa: true },
    ]);
    expect(entorno.contexto.pasarela.operaciones).toHaveLength(3);
  });

  it("CP-N-09: vacío, cero, negativo o letras no se guardan y señalan qué corregir", async () => {
    await sembrar({ bob: { centavos: 10_000, activa: true } });
    await dibujarPagina(Precios, { entorno });
    const bolivianos = await tarjeta("Bolivianos (Bs)");
    await userEvent.click(
      within(bolivianos).getByRole("button", { name: "Cambiar precio" }),
    );
    const dialogo = screen.getByRole("dialog", {
      name: "Cambia el precio en bolivianos",
    });
    const campo = within(dialogo).getByLabelText("Precio por sesión, en Bs");
    const confirmar = () =>
      userEvent.click(within(dialogo).getByRole("button", { name: "Confirmar" }));

    await confirmar();
    expect(within(dialogo).getByRole("alert")).toHaveTextContent(
      "Escribe un monto.",
    );

    await userEvent.type(campo, "0");
    await confirmar();
    expect(within(dialogo).getByRole("alert")).toHaveTextContent(
      "El monto debe ser mayor que cero.",
    );

    await userEvent.clear(campo);
    await userEvent.type(campo, "-20");
    await confirmar();
    expect(within(dialogo).getByRole("alert")).toHaveTextContent(
      "Escribe solo números mayores que cero.",
    );

    await userEvent.clear(campo);
    await userEvent.type(campo, "abc");
    await confirmar();
    expect(within(dialogo).getByRole("alert")).toHaveTextContent(
      "Escribe solo números mayores que cero.",
    );

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(bolivianos).toHaveTextContent("100 Bs");
    expect(await montos()).toEqual([
      { moneda: "BOB", monto: 10_000, activa: true },
    ]);
  });

  it("CP-N-10: activar una moneda con precio permite pagar; sin precio, no", async () => {
    await sembrar({
      bob: { centavos: 10_000, activa: false },
      profesional: 7_000,
    });
    await dibujarPagina(Precios, { entorno });
    const bolivianos = await tarjeta("Bolivianos (Bs)");
    const pesos = await tarjeta("Pesos argentinos (ARS)");
    expect(bolivianos).toHaveTextContent("Desactivada");

    await userEvent.click(
      within(pesos).getByRole("button", { name: "Activar" }),
    );
    expect(await within(pesos).findByRole("alert")).toHaveTextContent(
      "Ponle un precio antes de activarla.",
    );
    expect(pesos).toHaveTextContent("Desactivada");

    await userEvent.click(
      within(bolivianos).getByRole("button", { name: "Activar" }),
    );
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Activaste Bolivianos (Bs). Vale para los pagos nuevos.",
    );
    expect(
      within(await tarjeta("Bolivianos (Bs)")).getByText("Activa", {
        exact: true,
      }),
    ).toBeInTheDocument();

    const precios = await builder.pedir("GET", `/api/precios?modulo=${moduloA}`);
    expect(
      precios.cuerpo.opciones.map((o: { moneda: string }) => o.moneda),
    ).toEqual(["BOB"]);
    const pago = await pagar(builder, moduloA, LUNES_10, "pago-bob");
    expect(pago.estado).toBe(200);
    expect(pago.cuerpo.pago).toMatchObject({ monto: 10_000, moneda: "BOB" });
    expect(
      await db.consultar<{ activa: boolean }>(
        "select activa from precios where moneda = 'ARS'",
      ),
    ).toEqual([]);
  });

  it("CP-N-11: desactivar una moneda la quita de los pagos nuevos y el ya hecho sigue", async () => {
    await sembrar({
      bob: { centavos: 10_000, activa: true },
      ars: { centavos: 1_500_000, activa: true },
      profesional: 7_000,
    });
    const hecho = await pagar(builder, moduloA, LUNES_10, "pago-ars", "ARS");
    expect(hecho.cuerpo.pago).toMatchObject({
      monto: 1_500_000,
      moneda: "ARS",
      estado: "protegido",
    });

    await dibujarPagina(Precios, { entorno });
    const pesos = await tarjeta("Pesos argentinos (ARS)");
    await userEvent.click(
      within(pesos).getByRole("button", { name: "Desactivar" }),
    );
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Desactivaste Pesos argentinos (ARS). Vale para los pagos nuevos.",
    );
    expect(await tarjeta("Pesos argentinos (ARS)")).toHaveTextContent(
      "Desactivada",
    );

    const precios = await builder.pedir("GET", `/api/precios?modulo=${moduloB}`);
    expect(
      precios.cuerpo.opciones.map((o: { moneda: string }) => o.moneda),
    ).toEqual(["BOB"]);
    const otra = await crearPersona(db);
    const nuevo = await pagar(
      entorno.como({
        id: otra.id,
        correo: otra.correo ?? "builder2@ejemplo.com",
        rol: "builder",
      }),
      moduloB,
      LUNES_11,
      "pago-ars-nuevo",
      "ARS",
    );
    expect(nuevo.estado).toBe(422);

    const abierto = await builder.pedir(
      "GET",
      `/api/pagos/${hecho.cuerpo.pago.id}`,
    );
    expect(abierto.cuerpo.pago).toMatchObject({
      monto: 1_500_000,
      moneda: "ARS",
      estado: "protegido",
    });
  });

  it("CP-N-12: con las dos monedas apagadas el alumno ve la pausa y no se le cobra", async () => {
    await sembrar({
      bob: { centavos: 10_000, activa: false },
      ars: { centavos: 1_500_000, activa: false },
    });
    await dibujarPagina(Precios, { entorno });
    const pausa = await screen.findByRole("alert");
    expect(pausa).toHaveTextContent("No hay ninguna moneda activa.");
    expect(pausa).toHaveTextContent(
      "Los builders ven «Los pagos están en pausa» y no se les cobra nada.",
    );

    const precios = await builder.pedir("GET", `/api/precios?modulo=${moduloA}`);
    expect(precios.estado).toBe(409);
    expect(precios.cuerpo.error).toEqual({
      codigo: "pagos_en_pausa",
      mensaje: "Los pagos están en pausa. No se cobró nada.",
    });
    const pago = await pagar(builder, moduloA, LUNES_10, "pago-pausa");
    expect(pago.estado).toBe(409);
    expect(await db.consultar("select id from pagos")).toEqual([]);
    expect(entorno.contexto.pasarela.operaciones).toEqual([]);
  });

  it("CP-N-27: el monto de la profesional vale para lo que se pague desde ahora", async () => {
    await sembrar({
      bob: { centavos: 10_000, activa: true },
      profesional: 7_000,
    });
    const viejo = await pagar(builder, moduloA, LUNES_10, "pago-viejo");
    expect(viejo.estado).toBe(200);

    await dibujarPagina(Precios, { entorno });
    const region = await screen.findByRole("region", {
      name: "Lo que recibe la profesional",
    });
    expect(region).toHaveTextContent("70 Bs");
    expect(region).toHaveTextContent(
      "Es el mismo monto fijo en bolivianos, sin importar en qué moneda pagó el builder.",
    );
    await userEvent.click(
      within(region).getByRole("button", { name: "Cambiar monto" }),
    );
    const dialogo = screen.getByRole("dialog", {
      name: "Cambia lo que recibe la profesional",
    });
    expect(dialogo).toHaveTextContent(
      "Ahora: 70 Bs. Vale para los pagos nuevos; lo ya pagado no cambia.",
    );
    await userEvent.type(
      within(dialogo).getByLabelText("Monto por sesión, en Bs"),
      "80",
    );
    await userEvent.click(
      within(dialogo).getByRole("button", { name: "Confirmar" }),
    );
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Nuevo monto guardado. Vale para las sesiones que se paguen desde ahora.",
    );
    expect(
      await screen.findByRole("region", { name: "Lo que recibe la profesional" }),
    ).toHaveTextContent("80 Bs");

    const otra = await crearPersona(db);
    const nuevo = await pagar(
      entorno.como({
        id: otra.id,
        correo: otra.correo ?? "builder2@ejemplo.com",
        rol: "builder",
      }),
      moduloA,
      LUNES_11,
      "pago-nuevo",
    );
    expect(nuevo.estado).toBe(200);
    const filas = await db.consultar<{
      clave: string;
      pago_profesional_bs: number;
    }>("select clave, pago_profesional_bs from pagos order by clave");
    expect(filas).toEqual([
      { clave: "pago-nuevo", pago_profesional_bs: 8_000 },
      { clave: "pago-viejo", pago_profesional_bs: 7_000 },
    ]);
  });

  it("cancelar no guarda, y si otra persona cambió el precio avisa el valor actual", async () => {
    await sembrar({ bob: { centavos: 10_000, activa: true } });
    await dibujarPagina(Precios, { entorno });
    const bolivianos = await tarjeta("Bolivianos (Bs)");
    await userEvent.click(
      within(bolivianos).getByRole("button", { name: "Cambiar precio" }),
    );
    await userEvent.type(
      screen.getByLabelText("Precio por sesión, en Bs"),
      "200",
    );
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect((await montos())[0].monto).toBe(10_000);

    await userEvent.click(
      within(await tarjeta("Bolivianos (Bs)")).getByRole("button", {
        name: "Cambiar precio",
      }),
    );
    const vista = await leer();
    const otra = entorno.como({
      ...ADMIN,
      id: "00000000-0000-4000-8000-0000000000a2",
      correo: "admin2@ejemplo.com",
    });
    const cambio = await otra.pedir("POST", "/api/admin/precios/BOB", {
      texto: "120",
      visto: vista.monedas.find((m) => m.moneda === "BOB"),
    });
    expect(cambio.estado).toBe(200);

    await userEvent.type(
      screen.getByLabelText("Precio por sesión, en Bs"),
      "150",
    );
    await userEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    const aviso = await screen.findByRole("alert");
    expect(aviso).toHaveTextContent("Otra persona ya lo cambió.");
    expect(aviso).toHaveTextContent("120 Bs");
    expect(await tarjeta("Bolivianos (Bs)")).toHaveTextContent("120 Bs");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect((await montos())[0].monto).toBe(12_000);
  });
});
