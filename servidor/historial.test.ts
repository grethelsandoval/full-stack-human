// Historial de administración: quién, cuándo, antes y después. Solo lectura.
import { describe, expect, it } from "vitest";
import { crearEntorno, type Entorno } from "../pruebas/entorno.ts";
import { crearProfesional } from "../pruebas/semillas.ts";
import { registrarCambio } from "./comun/historial.ts";
import type { Identidad } from "./comun/tipos.ts";

const ADMIN: Identidad = {
  id: "00000000-0000-4000-8000-0000000000a1",
  correo: "admin@ejemplo.com",
  rol: "administracion",
};

const VISTO_VACIO = {
  centavos: null,
  activa: false,
  actualizadoEn: null,
};

async function admin() {
  const entorno = await crearEntorno({
    identidad: ADMIN,
    ahora: "2026-12-17T15:00:00.000Z",
  });
  await entorno.contexto.db.consultar(
    "insert into personas (id, correo, nombre) values ($1, $2, 'Admin Ejemplo')",
    [ADMIN.id, ADMIN.correo],
  );
  return entorno;
}

const minuto = (entorno: Entorno) => entorno.avanzar(60_000);

async function codigoDeError(promesa: Promise<unknown>) {
  try {
    await promesa;
  } catch (error) {
    return (error as { code?: string }).code;
  }
  throw new Error("Se esperaba que la base lo rechazara.");
}

describe("CP-N-25 · historial de cambios", () => {
  it("muestra quién, cuándo, el valor anterior y el nuevo de cada cambio", async () => {
    const entorno = await admin();
    const { db } = entorno.contexto;

    const precio = await entorno.pedir("POST", "/api/admin/precios/BOB", {
      texto: "150",
      visto: VISTO_VACIO,
    });
    expect(precio.estado).toBe(200);
    minuto(entorno);

    const ars = await entorno.pedir("POST", "/api/admin/precios/ARS", {
      texto: "200",
      visto: VISTO_VACIO,
    });
    expect(ars.estado).toBe(200);
    const vista = await entorno.pedir("GET", "/api/admin/precios");
    const pesos = vista.cuerpo.monedas.find(
      (item: { moneda: string }) => item.moneda === "ARS",
    );
    minuto(entorno);
    const activa = await entorno.pedir("POST", "/api/admin/precios/ARS/activa", {
      activa: true,
      visto: pesos,
    });
    expect(activa.estado).toBe(200);
    minuto(entorno);

    const alta = await entorno.pedir("POST", "/api/admin/profesionales", {
      correo: "nueva@ejemplo.com",
    });
    expect(alta.estado).toBe(200);
    minuto(entorno);

    const profesional = await crearProfesional(db);
    const baja = await entorno.pedir(
      "POST",
      `/api/admin/profesionales/${profesional.id}/baja`,
    );
    expect(baja.estado).toBe(204);
    minuto(entorno);

    const [modulo] = await db.consultar<{ id: string }>(
      "insert into modulos (profesional_id, creado_en) values ($1, $2) returning id",
      [profesional.id, new Date("2026-12-16T12:00:00.000Z")],
    );
    const [version] = await db.consultar<{ id: string }>(
      `insert into versiones_modulo
         (modulo_id, numero, nombre, sesiones, minutos, descripcion, capa,
          estado, enviada_en)
       values ($1, 1, 'Regulación de metas', 5, 50, 'Descripción de ejemplo.',
               'merge', 'en_revision', $2)
       returning id`,
      [modulo.id, new Date("2026-12-16T15:00:00.000Z")],
    );
    const publicado = await entorno.pedir(
      "POST",
      `/api/admin/modulos/versiones/${version.id}/publicar`,
    );
    expect(publicado.estado).toBe(200);

    const lista = await entorno.pedir("GET", "/api/admin/historial");
    expect(lista.estado).toBe(200);
    const cambios = lista.cuerpo.cambios as Array<{
      quien: string;
      accion: string;
      que: string;
      antes: unknown;
      despues: unknown;
      antesTexto: string;
      despuesTexto: string;
      en: string;
    }>;
    expect(cambios.map((c) => c.accion)).toEqual([
      "modulo.publicar",
      "profesional.baja",
      "profesional.invitar",
      "precio.activar",
      "precio.cambiar",
      "precio.cambiar",
    ]);
    for (const cambio of cambios) {
      expect(cambio.quien).toBe("Admin Ejemplo");
      expect(cambio.en).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    }
    expect(cambios[0]).toMatchObject({
      que: "Publicó una versión de módulo",
      antes: { estado: "en_revision" },
      despues: { estado: "publicada", capa: "merge" },
      antesTexto: "En revisión",
      despuesTexto: "Publicada · Capa Merge",
      en: "2026-12-17T15:05:00.000Z",
    });
    expect(cambios[1]).toMatchObject({
      que: "Dio de baja a una profesional",
      antes: { estado: "activa" },
      despues: { estado: "baja" },
      antesTexto: "Activa",
      despuesTexto: "Baja",
    });
    expect(cambios[2]).toMatchObject({
      que: "Agregó a una profesional",
      antes: null,
      despues: { estado: "invitada" },
      antesTexto: "Sin registro",
      despuesTexto: "Invitada",
    });
    expect(cambios[3]).toMatchObject({
      que: "Activó pesos argentinos",
      antes: { centavos: 20_000, activa: false },
      despues: { centavos: 20_000, activa: true },
      antesTexto: "200 ARS · Desactivada",
      despuesTexto: "200 ARS · Activa",
    });
    expect(cambios[5]).toMatchObject({
      que: "Cambió el precio en Bs",
      antes: { centavos: null, activa: false },
      despues: { centavos: 15_000, activa: false },
      antesTexto: "Sin precio · Desactivada",
      despuesTexto: "150 Bs · Desactivada",
      en: "2026-12-17T15:00:00.000Z",
    });
    expect(JSON.stringify(lista.cuerpo)).not.toContain("nueva@ejemplo.com");
    expect(JSON.stringify(lista.cuerpo)).not.toContain(ADMIN.correo);

    const precios = await entorno.pedir(
      "GET",
      "/api/admin/historial?filtro=precio",
    );
    expect(precios.cuerpo.cambios.map((c: { accion: string }) => c.accion)).toEqual([
      "precio.activar",
      "precio.cambiar",
      "precio.cambiar",
    ]);
    const altas = await entorno.pedir("GET", "/api/admin/historial?filtro=alta");
    expect(altas.cuerpo.total).toBe(1);
    expect(altas.cuerpo.cambios[0].accion).toBe("profesional.invitar");
    const bajas = await entorno.pedir("GET", "/api/admin/historial?filtro=baja");
    expect(bajas.cuerpo.cambios.map((c: { accion: string }) => c.accion)).toEqual([
      "profesional.baja",
    ]);
    const modulos = await entorno.pedir(
      "GET",
      "/api/admin/historial?filtro=modulo",
    );
    expect(modulos.cuerpo.cambios).toHaveLength(1);
    expect(modulos.cuerpo.pagina).toBe(1);

    const retiro = await entorno.pedir(
      "GET",
      "/api/admin/historial?filtro=retiro",
    );
    expect(retiro.estado).toBe(422);
  });

  it("nadie puede borrar ni editar el historial", async () => {
    const entorno = await admin();
    const { db } = entorno.contexto;
    const id = await db.transaccion((tx) =>
      registrarCambio(tx, {
        quien: ADMIN.id,
        rol: "administracion",
        accion: "precio.cambiar",
        objeto: "precios/BOB",
        antes: { centavos: 100 },
        despues: { centavos: 200 },
        en: new Date("2026-12-17T15:00:00.000Z"),
      }),
    );

    expect(
      (await entorno.pedir("DELETE", `/api/admin/historial/${id}`)).estado,
    ).toBe(404);
    expect(
      (
        await entorno.pedir("PATCH", `/api/admin/historial/${id}`, {
          despues: { centavos: 1 },
        })
      ).estado,
    ).toBe(404);
    expect(
      (await entorno.pedir("PUT", `/api/admin/historial/${id}`, {})).estado,
    ).toBe(404);
    expect((await entorno.pedir("POST", "/api/admin/historial", {})).estado).toBe(
      404,
    );

    expect(
      await codigoDeError(
        db.consultar("update cambios set accion = 'otra' where id = $1", [id]),
      ),
    ).toBe("P0001");
    expect(
      await codigoDeError(
        db.consultar("delete from cambios where id = $1", [id]),
      ),
    ).toBe("P0001");
    const [sigue] = await db.consultar<{ accion: string }>(
      "select accion from cambios where id = $1",
      [id],
    );
    expect(sigue.accion).toBe("precio.cambiar");

    const ajeno = await entorno
      .como({
        id: crypto.randomUUID(),
        correo: "builder@ejemplo.com",
        rol: "builder",
      })
      .pedir("GET", "/api/admin/historial");
    expect(ajeno.estado).toBe(403);
  });

  it("parte el historial en páginas de 20, de lo más nuevo a lo más viejo", async () => {
    const entorno = await admin();
    const { db } = entorno.contexto;
    await db.transaccion(async (tx) => {
      for (let i = 0; i < 21; i++) {
        await registrarCambio(tx, {
          quien: ADMIN.id,
          rol: "administracion",
          accion: "precio.cambiar",
          objeto: "precios/BOB",
          antes: { centavos: i, activa: false },
          despues: { centavos: i + 1, activa: false },
          en: new Date(Date.parse("2026-12-01T00:00:00.000Z") + i * 60_000),
        });
      }
    });

    const primera = await entorno.pedir("GET", "/api/admin/historial?pagina=1");
    expect(primera.estado).toBe(200);
    expect(primera.cuerpo.total).toBe(21);
    expect(primera.cuerpo.paginas).toBe(2);
    expect(primera.cuerpo.pagina).toBe(1);
    expect(primera.cuerpo.cambios).toHaveLength(20);
    expect(primera.cuerpo.cambios[0].despues).toMatchObject({ centavos: 21 });

    const segunda = await entorno.pedir("GET", "/api/admin/historial?pagina=2");
    expect(segunda.cuerpo.cambios).toHaveLength(1);
    expect(segunda.cuerpo.cambios[0].despues).toMatchObject({ centavos: 1 });

    const fuera = await entorno.pedir("GET", "/api/admin/historial?pagina=3");
    expect(fuera.estado).toBe(422);
    const mala = await entorno.pedir("GET", "/api/admin/historial?pagina=0");
    expect(mala.estado).toBe(422);
  });
});
