// Administración fija precios y el monto de la profesional. Los montos viajan
// en centavos: 100 Bs se cobran como 10000.
import { describe, expect, it } from "vitest";
import { crearEntorno, type Entorno } from "../pruebas/entorno.ts";
import {
  crearModuloPublicado,
  crearPersona,
  crearProfesional,
} from "../pruebas/semillas.ts";
import type { Db } from "./comun/db.ts";
import type { Identidad } from "./comun/tipos.ts";

const AHORA = "2026-12-17T12:00:00.000Z";
const LUNES_10 = "2026-12-21T14:00:00.000Z";
const LUNES_11 = "2026-12-21T15:00:00.000Z";
const LUNES_12 = "2026-12-21T16:00:00.000Z";
const MARTES_10 = "2026-12-22T14:00:00.000Z";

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

interface PagoFila {
  id: string;
  monto: number;
  moneda: string;
  estado: string;
  pago_profesional_bs: number;
  sesion_id: string | null;
}

const VACIA: MonedaVista = {
  moneda: "BOB",
  centavos: null,
  activa: false,
  actualizadoEn: null,
};

async function preparar() {
  const base = await crearEntorno({ identidad: ADMIN, ahora: AHORA });
  const db = base.contexto.db;
  const profesional = await crearProfesional(db);
  const moduloA = await crearModuloPublicado(db, profesional.id, {
    nombre: "Módulo A",
  });
  const moduloB = await crearModuloPublicado(db, profesional.id, {
    nombre: "Módulo B",
  });
  const persona = await crearPersona(db);
  const builder = base.como({
    id: persona.id,
    correo: persona.correo ?? "builder@ejemplo.com",
    rol: "builder",
  });
  for (const hora of [LUNES_10, LUNES_11, LUNES_12, MARTES_10]) {
    await db.consultar(
      "insert into casillas (profesional_id, inicia_en) values ($1, $2)",
      [profesional.id, hora],
    );
  }
  return { base, db, admin: base, builder, persona, moduloA, moduloB };
}

async function leer(admin: Entorno) {
  const respuesta = await admin.pedir("GET", "/api/admin/precios");
  expect(respuesta.estado).toBe(200);
  return respuesta.cuerpo as Vista;
}

const monedaDe = (vista: Vista, moneda: string) =>
  vista.monedas.find((item) => item.moneda === moneda) ?? VACIA;

async function cambiar(
  admin: Entorno,
  moneda: string,
  texto: string,
  visto: Pick<MonedaVista, "centavos" | "activa" | "actualizadoEn">,
) {
  return admin.pedir("POST", `/api/admin/precios/${moneda}`, { texto, visto });
}

async function activar(
  admin: Entorno,
  moneda: string,
  activa: boolean,
  visto: Pick<MonedaVista, "centavos" | "activa" | "actualizadoEn">,
) {
  return admin.pedir("POST", `/api/admin/precios/${moneda}/activa`, {
    activa,
    visto,
  });
}

async function pagar(
  builder: Entorno,
  moduloId: string,
  hora: string,
  clave: string,
  moneda = "BOB",
) {
  const reserva = await builder.pedir("POST", "/api/reservas", {
    moduloId,
    iniciaEn: hora,
  });
  expect(reserva.estado).toBe(201);
  return builder.pedir("POST", "/api/pagos", {
    clave,
    moneda,
    alcance: "sesion",
    sesionId: reserva.cuerpo.sesion.id,
  });
}

async function pagosDe(db: Db) {
  return db.consultar<PagoFila>(
    `select id, monto, moneda, estado, pago_profesional_bs, sesion_id
     from pagos order by creado_en, clave`,
  );
}

async function fijarProfesional(admin: Entorno, texto: string) {
  const vista = await leer(admin);
  const respuesta = await admin.pedir("POST", "/api/admin/precios/profesional", {
    texto,
    visto: vista.profesional,
  });
  expect(respuesta.estado).toBe(200);
  return respuesta;
}

describe("precios de administración", () => {
  it("arranca sin precios y con las dos monedas apagadas", async () => {
    const { admin, db } = await preparar();
    const vista = await leer(admin);
    expect(vista.monedas).toEqual([
      { moneda: "BOB", centavos: null, activa: false, actualizadoEn: null },
      { moneda: "ARS", centavos: null, activa: false, actualizadoEn: null },
    ]);
    expect(vista.profesional).toEqual({ centavos: null, actualizadoEn: null });
    expect(
      await db.consultar("select * from precios"),
    ).toEqual([]);
    expect(await db.consultar("select * from ajustes")).toEqual([]);
  });

  it("100 Bs se guardan y se cobran como 10000 centavos, en cualquier módulo", async () => {
    const { admin, builder, db, moduloA, moduloB } = await preparar();
    await fijarProfesional(admin, "70");
    const antes = await leer(admin);
    const guardado = await cambiar(admin, "BOB", "100", monedaDe(antes, "BOB"));
    expect(guardado.estado).toBe(200);
    expect(guardado.cuerpo).toMatchObject({
      moneda: "BOB",
      centavos: 10_000,
      activa: false,
    });

    const conPrecio = await leer(admin);
    const encendida = await activar(
      admin,
      "BOB",
      true,
      monedaDe(conPrecio, "BOB"),
    );
    expect(encendida.estado).toBe(200);
    expect(encendida.cuerpo).toMatchObject({ centavos: 10_000, activa: true });

    const ars = await cambiar(
      admin,
      "ARS",
      "15000",
      monedaDe(await leer(admin), "ARS"),
    );
    expect(ars.estado).toBe(200);
    expect(ars.cuerpo.centavos).toBe(1_500_000);
    await activar(admin, "ARS", true, monedaDe(await leer(admin), "ARS"));

    const enA = await pagar(builder, moduloA.modulo_id, LUNES_10, "pago-mod-a");
    expect(enA.estado).toBe(200);
    expect(enA.cuerpo.pago).toMatchObject({ monto: 10_000, moneda: "BOB" });
    const otra = await crearPersona(db);
    const enB = await pagar(
      builder.como({
        id: otra.id,
        correo: otra.correo ?? "builder2@ejemplo.com",
        rol: "builder",
      }),
      moduloB.modulo_id,
      LUNES_11,
      "pago-mod-b",
    );
    expect(enB.cuerpo.pago).toMatchObject({ monto: 10_000, moneda: "BOB" });
    expect(
      (await pagosDe(db)).map((p) => p.pago_profesional_bs),
    ).toEqual([7_000, 7_000]);

    const despues = await leer(admin);
    expect(monedaDe(despues, "ARS").centavos).toBe(1_500_000);
    expect(monedaDe(despues, "BOB").centavos).toBe(10_000);
  });

  it("acepta coma o punto, con uno o dos decimales", async () => {
    const { admin } = await preparar();
    const coma = await cambiar(
      admin,
      "BOB",
      "100,50",
      monedaDe(await leer(admin), "BOB"),
    );
    expect(coma.estado).toBe(200);
    expect(coma.cuerpo.centavos).toBe(10_050);

    const punto = await cambiar(
      admin,
      "ARS",
      "99.5",
      monedaDe(await leer(admin), "ARS"),
    );
    expect(punto.estado).toBe(200);
    expect(punto.cuerpo.centavos).toBe(9_950);

    const profesional = await fijarProfesional(admin, "80,5");
    expect(profesional.cuerpo.centavos).toBe(8_050);
  });

  it("rechaza vacío, cero, negativo, letras y más de dos decimales", async () => {
    const { admin, db } = await preparar();
    await cambiar(admin, "BOB", "100", monedaDe(await leer(admin), "BOB"));
    const visto = monedaDe(await leer(admin), "BOB");
    const casos: [string, string][] = [
      ["", "Escribe un monto."],
      ["0", "El monto debe ser mayor que cero."],
      ["0,00", "El monto debe ser mayor que cero."],
      ["-20", "Escribe solo números mayores que cero."],
      ["abc", "Escribe solo números mayores que cero."],
      ["10,555", "Escribe solo números mayores que cero."],
    ];
    for (const [texto, mensaje] of casos) {
      const respuesta = await cambiar(admin, "BOB", texto, visto);
      expect(respuesta.estado, texto).toBe(422);
      expect(respuesta.cuerpo.error).toEqual({
        codigo: "no_valido",
        mensaje,
      });
    }
    expect(monedaDe(await leer(admin), "BOB").centavos).toBe(10_000);
    expect(
      await db.consultar<{ monto: number }>("select monto from precios"),
    ).toEqual([{ monto: 10_000 }]);
  });

  it("no deja activar una moneda sin precio", async () => {
    const { admin } = await preparar();
    const vista = await leer(admin);
    const respuesta = await activar(admin, "ARS", true, monedaDe(vista, "ARS"));
    expect(respuesta.estado).toBe(422);
    expect(respuesta.cuerpo.error).toEqual({
      codigo: "no_valido",
      mensaje: "Ponle un precio antes de activarla.",
    });
    expect(monedaDe(await leer(admin), "ARS")).toMatchObject({
      centavos: null,
      activa: false,
    });
  });

  it("desactivar una moneda la saca de los pagos nuevos", async () => {
    const { admin, builder, moduloA } = await preparar();
    await fijarProfesional(admin, "70");
    await cambiar(admin, "BOB", "100", monedaDe(await leer(admin), "BOB"));
    await activar(admin, "BOB", true, monedaDe(await leer(admin), "BOB"));
    await cambiar(admin, "ARS", "15000", monedaDe(await leer(admin), "ARS"));
    await activar(admin, "ARS", true, monedaDe(await leer(admin), "ARS"));

    const apagada = await activar(
      admin,
      "ARS",
      false,
      monedaDe(await leer(admin), "ARS"),
    );
    expect(apagada.estado).toBe(200);
    expect(apagada.cuerpo.activa).toBe(false);
    expect(apagada.cuerpo.centavos).toBe(1_500_000);

    const precios = await builder.pedir(
      "GET",
      `/api/precios?modulo=${moduloA.modulo_id}`,
    );
    expect(precios.estado).toBe(200);
    expect(
      precios.cuerpo.opciones.map((o: { moneda: string }) => o.moneda),
    ).toEqual(["BOB"]);

    const nuevo = await pagar(
      builder,
      moduloA.modulo_id,
      LUNES_10,
      "pago-ars",
      "ARS",
    );
    expect(nuevo.estado).toBe(422);
  });

  it("sin monedas activas el pago queda en pausa y no se cobra", async () => {
    const { admin, builder, db, moduloA, base } = await preparar();
    await cambiar(admin, "BOB", "100", monedaDe(await leer(admin), "BOB"));
    const precios = await builder.pedir(
      "GET",
      `/api/precios?modulo=${moduloA.modulo_id}`,
    );
    expect(precios.estado).toBe(409);
    expect(precios.cuerpo.error.codigo).toBe("pagos_en_pausa");

    const pago = await pagar(builder, moduloA.modulo_id, LUNES_10, "pago-pausa");
    expect(pago.estado).toBe(409);
    expect(pago.cuerpo.error).toEqual({
      codigo: "pagos_en_pausa",
      mensaje: "Los pagos están en pausa. No se cobró nada.",
    });
    expect(await pagosDe(db)).toEqual([]);
    expect(base.contexto.pasarela.operaciones).toEqual([]);
  });

  it("cada cambio guarda el antes y el después", async () => {
    const { admin, db } = await preparar();
    await cambiar(admin, "BOB", "100", monedaDe(await leer(admin), "BOB"));
    baseAvanzar(admin);
    await activar(admin, "BOB", true, monedaDe(await leer(admin), "BOB"));
    baseAvanzar(admin);
    await cambiar(admin, "BOB", "120", monedaDe(await leer(admin), "BOB"));
    baseAvanzar(admin);
    await activar(admin, "BOB", false, monedaDe(await leer(admin), "BOB"));
    baseAvanzar(admin);
    await fijarProfesional(admin, "70");
    baseAvanzar(admin);
    await fijarProfesional(admin, "80");

    const cambios = await db.consultar<{
      accion: string;
      objeto: string;
      antes: { centavos: number | null; activa?: boolean };
      despues: { centavos: number | null; activa?: boolean };
      rol: string;
    }>("select accion, objeto, antes, despues, rol from cambios order by en");
    expect(cambios.map((c) => c.accion)).toEqual([
      "precio.cambiar",
      "precio.activar",
      "precio.cambiar",
      "precio.desactivar",
      "pago_profesional.cambiar",
      "pago_profesional.cambiar",
    ]);
    expect(cambios[0]).toMatchObject({
      objeto: "precios/BOB",
      rol: "administracion",
      antes: { centavos: null, activa: false },
      despues: { centavos: 10_000, activa: false },
    });
    expect(cambios[2]).toMatchObject({
      antes: { centavos: 10_000, activa: true },
      despues: { centavos: 12_000, activa: true },
    });
    expect(cambios[4]).toMatchObject({
      objeto: "ajustes/pago_profesional_bs",
      antes: { centavos: null },
      despues: { centavos: 7_000 },
    });
    expect(cambios[5]).toMatchObject({
      antes: { centavos: 7_000 },
      despues: { centavos: 8_000 },
    });
  });

  it("si otra persona lo cambió, avisa el valor actual y no lo pisa", async () => {
    const { admin, base } = await preparar();
    await cambiar(admin, "BOB", "100", monedaDe(await leer(admin), "BOB"));
    const visto = monedaDe(await leer(admin), "BOB");
    const otra = base.como({
      ...ADMIN,
      id: "00000000-0000-4000-8000-0000000000a2",
      correo: "admin2@ejemplo.com",
    });
    const suyo = await cambiar(otra, "BOB", "120", visto);
    expect(suyo.estado).toBe(200);

    const pisado = await cambiar(admin, "BOB", "150", visto);
    expect(pisado.estado).toBe(409);
    expect(pisado.cuerpo.error).toEqual({
      codigo: "conflicto",
      mensaje: "Otra persona ya lo cambió. Ahora: 120 Bs.",
    });
    expect(monedaDe(await leer(admin), "BOB").centavos).toBe(12_000);
  });

  it("el monto de la profesional vale solo para los pagos nuevos", async () => {
    const { admin, builder, db, moduloA } = await preparar();
    await cambiar(admin, "BOB", "100", monedaDe(await leer(admin), "BOB"));
    await activar(admin, "BOB", true, monedaDe(await leer(admin), "BOB"));
    await fijarProfesional(admin, "70");
    const primero = await pagar(builder, moduloA.modulo_id, LUNES_10, "pago-uno");
    expect(primero.estado).toBe(200);

    await fijarProfesional(admin, "80");
    const otra = await crearPersona(db);
    const segundo = await pagar(
      builder.como({
        id: otra.id,
        correo: otra.correo ?? "builder2@ejemplo.com",
        rol: "builder",
      }),
      moduloA.modulo_id,
      LUNES_11,
      "pago-dos",
    );
    expect(segundo.estado).toBe(200);
    const filas = await pagosDe(db);
    expect(filas.find((p) => p.sesion_id !== null && p.monto === 10_000)).toBeTruthy();
    expect(filas.map((p) => p.pago_profesional_bs).sort()).toEqual([7_000, 8_000]);
  });

  it("un builder no administra los precios", async () => {
    const { builder, db } = await preparar();
    const lectura = await builder.pedir("GET", "/api/admin/precios");
    expect(lectura.estado).toBe(403);
    const escritura = await builder.pedir("POST", "/api/admin/precios/BOB", {
      texto: "100",
      visto: { centavos: null, activa: false, actualizadoEn: null },
    });
    expect(escritura.estado).toBe(403);
    expect(await db.consultar("select * from precios")).toEqual([]);
  });
});

function baseAvanzar(admin: Entorno) {
  admin.avanzar(1000);
}

describe("CP-G-10 · lo ya pagado conserva su precio", () => {
  it("al abrirlo o reprogramarlo no cambia el precio, la moneda ni cobra diferencia", async () => {
    const { admin, builder, db, base, moduloA } = await preparar();
    await cambiar(admin, "BOB", "150", monedaDe(await leer(admin), "BOB"));
    await activar(admin, "BOB", true, monedaDe(await leer(admin), "BOB"));
    await fijarProfesional(admin, "70");
    const pago = await pagar(builder, moduloA.modulo_id, LUNES_10, "pago-viejo");
    expect(pago.cuerpo.pago).toMatchObject({
      monto: 15_000,
      moneda: "BOB",
      estado: "protegido",
    });
    const cobrosAntes = base.contexto.pasarela.operaciones.length;

    await cambiar(admin, "BOB", "100", monedaDe(await leer(admin), "BOB"));
    await fijarProfesional(admin, "80");

    const abierto = await builder.pedir("GET", `/api/pagos/${pago.cuerpo.pago.id}`);
    expect(abierto.estado).toBe(200);
    expect(abierto.cuerpo.pago).toMatchObject({
      monto: 15_000,
      moneda: "BOB",
      estado: "protegido",
    });

    const cambio = await builder.pedir(
      "POST",
      `/api/sesiones/${pago.cuerpo.sesion.id}/reprogramar`,
      { iniciaEn: MARTES_10 },
    );
    expect(cambio.estado).toBe(200);
    const filas = await pagosDe(db);
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({
      id: pago.cuerpo.pago.id,
      monto: 15_000,
      moneda: "BOB",
      pago_profesional_bs: 7_000,
      estado: "protegido",
    });
    expect(base.contexto.pasarela.operaciones).toHaveLength(cobrosAntes);
  });
});
