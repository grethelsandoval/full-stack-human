import { describe, expect, it } from "vitest";
import { ruta } from "../../servidor/comun/rutas.ts";
import { registrarAcceso } from "../servidor/comun/accesos.ts";
import type { Contexto } from "../servidor/comun/contexto.ts";
import { crearEntorno, profesional } from "./entorno.ts";

// Hasta que exista la migración de la base de pacientes, la cola se crea aquí
// con los campos del plan. Con la migración real, se usa la real.
const COLA = `create table if not exists mensajes_salida (
  id bigint generated always as identity primary key,
  tipo text not null,
  datos jsonb not null,
  intentos integer not null default 0,
  entregado_en timestamptz
)`;

const rutas = [
  ruta<Contexto>("GET", "/api/hora", "profesional", async (c) => {
    const [fila] = await c.db.consultar<{ hora: Date }>(
      "select $1::timestamptz as hora",
      [c.reloj()],
    );
    return { hora: fila.hora, quien: c.identidad.profesionalId };
  }),
  ruta<Contexto>("POST", "/api/carpeta/:codigo", "profesional", (c, p) =>
    c.db.transaccion(async (tx) => {
      await registrarAcceso(tx, {
        profesionalId: c.identidad.profesionalId,
        codigo: p.parametros.codigo,
        accion: "abrir_carpeta",
        en: c.reloj(),
      });
      if (p.consulta.has("fallar")) throw new Error("falla después");
    }),
  ),
];

describe("entorno del sitio de pacientes", () => {
  it("atiende con su reloj y como otra persona", async () => {
    const entorno = await crearEntorno({
      rutas,
      ahora: "2026-12-17T15:00:00Z",
    });
    expect((await entorno.pedir("GET", "/api/hora")).estado).toBe(401);
    const suya = entorno.como(profesional());
    entorno.avanzar(60_000);
    expect((await suya.pedir("GET", "/api/hora")).cuerpo).toEqual({
      hora: "2026-12-17T15:01:00.000Z",
      quien: "profesional-1",
    });
  });

  it("sin rutas propias, una dirección desconocida responde 404 sin caché", async () => {
    const entorno = await crearEntorno({ identidad: profesional() });
    const respuesta = await entorno.pedir("GET", "/api/carpeta/FSH-0001");
    expect(respuesta.estado).toBe(404);
    expect(respuesta.cabeceras.get("cache-control")).toBe("no-store");
  });
});

describe("registrarAcceso", () => {
  it("deja el acceso en la cola en la misma transacción, sin contenido", async () => {
    const entorno = await crearEntorno({
      rutas,
      identidad: profesional(),
      ahora: "2026-12-17T15:00:00Z",
    });
    await entorno.contexto.db.consultar(COLA);

    expect(
      (await entorno.pedir("POST", "/api/carpeta/FSH-0001?fallar")).estado,
    ).toBe(500);
    expect(
      await entorno.contexto.db.consultar("select * from mensajes_salida"),
    ).toEqual([]);

    expect((await entorno.pedir("POST", "/api/carpeta/FSH-0001")).estado).toBe(
      204,
    );
    const filas = await entorno.contexto.db.consultar<{
      tipo: string;
      datos: unknown;
      entregado_en: Date | null;
    }>("select tipo, datos, entregado_en from mensajes_salida");
    expect(filas).toEqual([
      {
        tipo: "acceso",
        datos: {
          profesional_id: "profesional-1",
          codigo: "FSH-0001",
          accion: "abrir_carpeta",
          en: "2026-12-17T15:00:00.000Z",
        },
        entregado_en: null,
      },
    ]);
  });
});
