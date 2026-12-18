import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { crearEntorno, type Entorno } from "../../pruebas/entorno.ts";
import { conflicto } from "./errores.ts";
import { crearEnrutador, ruta } from "./rutas.ts";
import type { Identidad } from "./tipos.ts";

const builder: Identidad = {
  id: "b-1",
  correo: "builder@ejemplo.com",
  rol: "builder",
};
const administracion: Identidad = {
  id: "a-1",
  correo: "administracion@ejemplo.com",
  rol: "administracion",
};

const alLlamar = vi.fn();
const rutas = [
  ruta("GET", "/api/prueba", "publica", () => ({ ok: true })),
  ruta("POST", "/api/prueba", "builder", (_contexto, { cuerpo }) => {
    alLlamar();
    return { recibido: cuerpo };
  }),
  ruta(
    "GET",
    "/api/prueba/varios",
    ["profesional", "administracion"],
    ({ identidad }) => ({ rol: identidad.rol }),
  ),
  ruta(
    "GET",
    "/api/prueba/:id",
    "publica",
    (_contexto, { parametros, consulta }) => ({
      id: parametros.id,
      orden: consulta.get("orden"),
    }),
  ),
  ruta("DELETE", "/api/prueba/:id", "publica", () => undefined),
  ruta("GET", "/api/falla", "publica", () => {
    throw new Error("clave=secreta de builder@ejemplo.com");
  }),
  ruta("GET", "/api/conflicto", "publica", () => {
    throw conflicto("Esa hora ya no está libre.");
  }),
  ruta(
    "POST",
    "/api/aviso",
    "sistema",
    (_contexto, { cuerpo }) => {
      alLlamar();
      return cuerpo;
    },
    (_contexto, { texto, cabeceras }) =>
      cabeceras.get("x-firma") === `firma:${texto}`,
  ),
];

let entorno: Entorno;
beforeAll(async () => {
  entorno = await crearEntorno({ rutas });
});
afterAll(() => entorno.cerrar());
afterEach(() => {
  alLlamar.mockClear();
  vi.restoreAllMocks();
});

describe("permisos", () => {
  it("sin identidad responde 401 y no ejecuta el manejador", async () => {
    const r = await entorno.pedir("POST", "/api/prueba", {});
    expect(r.estado).toBe(401);
    expect(r.cuerpo.error.codigo).toBe("sin_sesion");
    expect(alLlamar).not.toHaveBeenCalled();
  });

  it("con otro rol responde 403 y no ejecuta el manejador", async () => {
    const r = await entorno
      .como(administracion)
      .pedir("POST", "/api/prueba", {});
    expect(r.estado).toBe(403);
    expect(r.cuerpo.error.codigo).toBe("sin_permiso");
    expect(alLlamar).not.toHaveBeenCalled();
  });

  it("con su rol ejecuta el manejador", async () => {
    const r = await entorno
      .como(builder)
      .pedir("POST", "/api/prueba", { a: 1 });
    expect(r).toMatchObject({ estado: 200, cuerpo: { recibido: { a: 1 } } });
  });

  it("una ruta para varios roles acepta esos y ningún otro", async () => {
    const r = await entorno
      .como(administracion)
      .pedir("GET", "/api/prueba/varios");
    expect(r).toMatchObject({ estado: 200, cuerpo: { rol: "administracion" } });
    const otro = await entorno.como(builder).pedir("GET", "/api/prueba/varios");
    expect(otro.estado).toBe(403);
  });

  it("una ruta de sistema exige su firma, aunque haya una persona con sesión", async () => {
    const sinFirma = await entorno
      .como(administracion)
      .pedir("POST", "/api/aviso", { a: 1 });
    expect(sinFirma.estado).toBe(401);
    expect(alLlamar).not.toHaveBeenCalled();

    const firmada = await entorno.pedir(
      "POST",
      "/api/aviso",
      { a: 1 },
      {
        "x-firma": 'firma:{"a":1}',
      },
    );
    expect(firmada).toMatchObject({ estado: 200, cuerpo: { a: 1 } });
  });

  it("sin rol declarado no compila", () => {
    // @ts-expect-error falta el rol
    void (() => ruta("GET", "/api/x", () => null));
    // @ts-expect-error una ruta de sistema necesita cómo comprobar la firma
    void (() => ruta("GET", "/api/x", "sistema", () => null));
  });
});

describe("rutas", () => {
  it("una ruta inexistente responde 404", async () => {
    for (const [metodo, camino] of [
      ["GET", "/api/no-existe"],
      ["PUT", "/api/prueba"],
      ["GET", "/api/prueba/1/2"],
      ["GET", "/api/prueba/%E0%A4%A"],
    ] as const) {
      const r = await entorno.pedir(metodo, camino);
      expect(r.estado, camino).toBe(404);
      expect(r.cuerpo.error.codigo).toBe("no_encontrado");
    }
  });

  it("lee los parámetros y prefiere la ruta fija a la variable", async () => {
    const r = await entorno.pedir("GET", "/api/prueba/a%20b?orden=fecha");
    expect(r.cuerpo).toEqual({ id: "a b", orden: "fecha" });
    expect((await entorno.pedir("GET", "/api/prueba/varios")).estado).toBe(401);
  });

  it("quita el `ruta` que agrega Vercel al reenviar, y solo ese", async () => {
    const leidas: string[] = [];
    const atender = crearEnrutador(
      [
        ruta("GET", "/api/eco/:id", "publica", (_contexto, { consulta }) => {
          leidas.push(consulta.toString());
        }),
      ],
      () => entorno.contexto,
    );
    for (const consulta of [
      "ruta=eco/uno",
      "ruta=eco&ruta=uno",
      "orden=a&ruta=eco%2Funo",
      "ruta=otra",
    ]) {
      await atender(new Request(`https://app.ejemplo.com/api/eco/uno?${consulta}`));
    }
    expect(leidas).toEqual(["", "", "orden=a", "ruta=otra"]);
  });

  it("sin resultado responde 204", async () => {
    const r = await entorno.pedir("DELETE", "/api/prueba/1");
    expect(r).toMatchObject({ estado: 204, cuerpo: undefined });
  });

  it("no deja declarar dos veces la misma ruta", () => {
    const repetidas = [
      ruta("GET", "/api/x/:id", "publica", () => null),
      ruta("GET", "/api/x/:codigo", "publica", () => null),
    ];
    expect(() => crearEnrutador(repetidas, () => entorno.contexto)).toThrow(
      /repetida/,
    );
  });

  it("sin rutas propias usa las reales", async () => {
    const real = await crearEntorno();
    expect((await real.pedir("GET", "/api/no-existe")).estado).toBe(404);
    await real.cerrar();
  });
});

describe("errores", () => {
  it("un cuerpo que no es JSON responde 422", async () => {
    const r = await entorno.como(builder).pedir("POST", "/api/prueba", "{no");
    expect(r.estado).toBe(422);
    expect(r.cuerpo.error.codigo).toBe("no_valido");
    expect(alLlamar).not.toHaveBeenCalled();
  });

  it("un error conocido llega con su código y mensaje", async () => {
    const r = await entorno.pedir("GET", "/api/conflicto");
    expect(r).toMatchObject({
      estado: 409,
      cuerpo: {
        error: { codigo: "conflicto", mensaje: "Esa hora ya no está libre." },
      },
    });
  });

  it("un error inesperado responde 500 sin mostrar ni registrar el detalle", async () => {
    const registro = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await entorno.pedir("GET", "/api/falla");
    expect(r.estado).toBe(500);
    expect(r.cuerpo.error.codigo).toBe("interno");
    expect(JSON.stringify(r.cuerpo)).not.toMatch(/secreta|ejemplo\.com/);
    expect(registro).toHaveBeenCalledOnce();
    expect(JSON.stringify(registro.mock.calls)).toContain("/api/falla");
    expect(JSON.stringify(registro.mock.calls)).not.toMatch(
      /secreta|ejemplo\.com/,
    );
  });
});
