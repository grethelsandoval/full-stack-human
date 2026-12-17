// @vitest-environment jsdom
// Las pantallas de los paneles se prueban en jsdom contra este servidor.
import { describe, expect, it } from "vitest";
import { ruta } from "../servidor/comun/rutas.ts";
import type { Identidad } from "../servidor/comun/tipos.ts";
import { crearEntorno } from "./entorno.ts";

const rutas = [
  ruta("GET", "/api/hora", "profesional", async ({ db, reloj, identidad }) => {
    const [fila] = await db.consultar<{ hora: Date }>(
      "select $1::timestamptz as hora",
      [reloj()],
    );
    return { hora: fila.hora, quien: identidad.profesionalId };
  }),
];
const profesional: Identidad = {
  id: "p-1",
  correo: "profesional@ejemplo.com",
  rol: "profesional",
  profesionalId: "profesional-1",
};

describe("entorno de pruebas", () => {
  it("atiende desde una pantalla, con la hora que se le da y como otra persona", async () => {
    const entorno = await crearEntorno({
      rutas,
      ahora: "2026-12-17T15:00:00Z",
    });
    expect((await entorno.pedir("GET", "/api/hora")).estado).toBe(401);

    const suya = entorno.como(profesional);
    entorno.avanzar(60_000);
    expect((await suya.pedir("GET", "/api/hora")).cuerpo).toEqual({
      hora: "2026-12-17T15:01:00.000Z",
      quien: "profesional-1",
    });
    const respuesta = await suya.atender(
      new Request("https://app.ejemplo.com/api/hora"),
    );
    expect(respuesta.status).toBe(200);
  });

  it("admite las restricciones de horario que no se cruza", async () => {
    const { db } = (await crearEntorno()).contexto;
    await db.consultar("create extension if not exists btree_gist");
    await db.consultar(`create table turno (
      quien int, rango tstzrange,
      exclude using gist (quien with =, rango with &&)
    )`);
    const reservar = (desde: string, hasta: string) =>
      db.consultar("insert into turno values (1, tstzrange($1, $2))", [
        new Date(desde),
        new Date(hasta),
      ]);
    await reservar("2026-12-17T15:00:00Z", "2026-12-17T16:00:00Z");
    await reservar("2026-12-17T16:00:00Z", "2026-12-17T17:00:00Z");
    await expect(
      reservar("2026-12-17T15:30:00Z", "2026-12-17T16:30:00Z"),
    ).rejects.toMatchObject({ code: "23P01" });
  });
});
