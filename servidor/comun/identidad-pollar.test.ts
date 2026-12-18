/**
 * CP-A-01 en el servidor: con un token de Pollar reconoce a la persona,
 * su rol y su billetera. `fetch` está simulado: no hay red ni clave real.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { crearEntorno, type Entorno } from "../../pruebas/entorno.ts";
import { crearProfesional } from "../../pruebas/semillas.ts";
import { identificar } from "./identidad.ts";
import { verificadorPollar } from "./identidad-pollar.ts";
import { crearEnrutador } from "./rutas.ts";
import { rutas as rutasReales } from "../modulos.ts";

const AHORA = new Date("2026-12-17T12:00:00.000Z");
const CINCO_MIN = 5 * 60 * 1000;
const URL_POLLAR = "https://server.api.pollar.xyz/v3/tokens/verify";
const CLAVE = "sec_testnet_prueba";
const BILLETERA = `G${"A".repeat(55)}`;
const OTRA_BILLETERA = `G${"B".repeat(55)}`;
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MENSAJE_503 =
  "No pudimos comprobar tu sesión. Inténtalo otra vez en un momento.";

interface DatosToken {
  userId?: string;
  email?: string | null;
  authProvider?: string | null;
  network?: string;
  billetera?: string | null;
  expiresAt?: number;
}

function verificado(datos: DatosToken = {}) {
  const email = "email" in datos ? datos.email : "builder@ejemplo.com";
  const billetera = "billetera" in datos ? datos.billetera : BILLETERA;
  return {
    success: true,
    code: "SERVER_TOKEN_VERIFIED",
    content: {
      userId: datos.userId ?? "usuario-pollar",
      applicationId: "app-prueba",
      expiresAt: datos.expiresAt ?? Math.floor(AHORA.getTime() / 1000) + 3600,
      network: datos.network ?? "testnet",
      wallet:
        billetera == null ? null : { type: "internal", address: billetera },
      profile: { email, firstName: null, lastName: null, avatar: null },
      authProvider: "authProvider" in datos ? datos.authProvider : "google",
    },
  };
}

function json(estado: number, cuerpo: unknown) {
  return new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: { "content-type": "application/json" },
  });
}

/** Una respuesta nueva por llamada: el cuerpo de `Response` se lee una sola vez. */
function siempre(estado: number, cuerpo: unknown) {
  return () => Promise.resolve(json(estado, cuerpo));
}

let entorno: Entorno;
let atender: (solicitud: Request) => Promise<Response>;
const fetchMock = vi.fn<typeof fetch>();

beforeEach(async () => {
  entorno = await crearEntorno({ ahora: AHORA });
  fetchMock.mockReset();
  atender = crearEnrutador(rutasReales, async (solicitud) => ({
    ...entorno.contexto,
    identidad: await identificar(
      entorno.contexto.db,
      solicitud,
      verificadorPollar(entorno.contexto.db, CLAVE, fetchMock),
      entorno.contexto.reloj(),
    ),
  }));
  return () => entorno.cerrar();
});

async function pedir(token: string) {
  const respuesta = await atender(
    new Request("https://app.ejemplo.com/api/yo", {
      headers: { authorization: `Bearer ${token}` },
    }),
  );
  const texto = await respuesta.text();
  return {
    estado: respuesta.status,
    cuerpo: texto ? (JSON.parse(texto) as { error?: { codigo: string; mensaje: string } }) : undefined,
  };
}

function cuentas() {
  return entorno.contexto.db.consultar<{
    pollar_id: string;
    persona_id: string;
    billetera: string | null;
  }>("select pollar_id, persona_id, billetera from cuentas_pollar");
}

async function personas() {
  return entorno.contexto.db.consultar<{ id: string }>(
    "select id from personas",
  );
}

describe("CP-A-01 · el servidor comprueba el token de Pollar", () => {
  it("un token válido de Google crea la persona, guarda la billetera y entra como builder", async () => {
    const token = "token-builder";
    fetchMock.mockImplementation(
      siempre(
        200,
        verificado({
          userId: "pollar-builder",
          email: "Builder@Ejemplo.com",
        }),
      ),
    );

    const cuenta = await verificadorPollar(
      entorno.contexto.db,
      CLAVE,
      fetchMock,
    )(token, entorno.contexto.reloj());
    const { estado, cuerpo } = await pedir(token);

    expect(estado).toBe(200);
    expect(cuerpo).toMatchObject({
      rol: "builder",
      correo: "builder@ejemplo.com",
    });
    expect(cuenta).toMatchObject({
      correo: "builder@ejemplo.com",
      billetera: BILLETERA,
    });
    expect(cuenta?.id).toMatch(UUID);
    expect(cuenta?.id).not.toBe("pollar-builder");
    expect(await cuentas()).toEqual([
      {
        pollar_id: "pollar-builder",
        persona_id: cuenta?.id,
        billetera: BILLETERA,
      },
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(URL_POLLAR);
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({ token });
    const cabeceras = new Headers(init?.headers);
    expect(cabeceras.get("x-pollar-api-key")).toBe(CLAVE);
    expect(cabeceras.get("content-type")).toBe("application/json");
  });

  it("el correo de una profesional activa entra como profesional", async () => {
    const profesional = await crearProfesional(entorno.contexto.db);
    fetchMock.mockImplementation(
      siempre(
        200,
        verificado({
          userId: "pollar-profesional",
          email: profesional.correo.toUpperCase(),
          billetera: OTRA_BILLETERA,
        }),
      ),
    );

    const { estado, cuerpo } = await pedir("token-profesional");

    expect(estado).toBe(200);
    expect(cuerpo).toMatchObject({
      rol: "profesional",
      correo: profesional.correo,
      profesional: { id: profesional.id, estado: "activa" },
    });
    expect(await cuentas()).toEqual([
      {
        pollar_id: "pollar-profesional",
        persona_id: profesional.persona_id,
        billetera: OTRA_BILLETERA,
      },
    ]);
    expect(await personas()).toHaveLength(1);
  });

  it("el correo de administración entra como administración", async () => {
    await entorno.contexto.db.consultar(
      "insert into administradores (correo, agregado_en) values ($1, $2)",
      ["admin@ejemplo.com", AHORA],
    );
    fetchMock.mockImplementation(
      siempre(
        200,
        verificado({
          userId: "pollar-admin",
          email: "ADMIN@ejemplo.com",
        }),
      ),
    );

    const { estado, cuerpo } = await pedir("token-admin");

    expect(estado).toBe(200);
    expect(cuerpo).toMatchObject({
      rol: "administracion",
      correo: "admin@ejemplo.com",
    });
  });

  it.each([
    ["vencido", 401, "SDK_AUTH_TOKEN_EXPIRED"],
    ["inválido", 401, "SDK_AUTH_INVALID_TOKEN"],
    ["de otra aplicación", 403, "SDK_TOKEN_WRONG_APPLICATION"],
  ])("token %s: 401", async (nombre, estadoPollar, codigo) => {
    fetchMock.mockImplementation(
      siempre(estadoPollar, { success: false, code: codigo }),
    );

    const { estado, cuerpo } = await pedir(`token-${nombre}`);

    expect(estado).toBe(401);
    expect(cuerpo?.error?.codigo).toBe("sin_sesion");
    expect(await cuentas()).toEqual([]);
    expect(await personas()).toEqual([]);
  });

  it.each([
    ["GitHub", { authProvider: "github", email: "git@ejemplo.com" }],
    ["sin correo", { email: null }],
    ["correo vacío", { email: "" }],
    ["correo en blanco", { email: "   " }],
  ] as const)("%s: 401", async (nombre, datos) => {
    fetchMock.mockImplementation(
      siempre(200, verificado({ userId: `pollar-${nombre}`, ...datos })),
    );

    const { estado, cuerpo } = await pedir(`token-${nombre}`);

    expect(estado).toBe(401);
    expect(cuerpo?.error?.codigo).toBe("sin_sesion");
    expect(await cuentas()).toEqual([]);
  });

  it.each(["public", "mainnet"])("red %s: 401", async (network) => {
    fetchMock.mockImplementation(siempre(200, verificado({ network })));

    const { estado, cuerpo } = await pedir(`token-${network}`);

    expect(estado).toBe(401);
    expect(cuerpo?.error?.codigo).toBe("sin_sesion");
    expect(await cuentas()).toEqual([]);
  });

  it("si Pollar no responde o responde 5xx: 503", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    const caido = await pedir("token-sin-red");
    expect(caido).toMatchObject({
      estado: 503,
      cuerpo: { error: { codigo: "no_disponible", mensaje: MENSAJE_503 } },
    });

    fetchMock.mockResolvedValueOnce(new Response("caido", { status: 502 }));
    const fallo = await pedir("token-5xx");
    expect(fallo).toMatchObject({
      estado: 503,
      cuerpo: { error: { codigo: "no_disponible", mensaje: MENSAJE_503 } },
    });
    expect(await cuentas()).toEqual([]);
  });

  it("guarda la cuenta hasta expiresAt y como mucho cinco minutos", async () => {
    const token = "token-cache";
    fetchMock.mockImplementation(
      siempre(200, verificado({ userId: "pollar-cache" })),
    );

    expect((await pedir(token)).estado).toBe(200);
    expect((await pedir(token)).estado).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    entorno.avanzar(CINCO_MIN - 1);
    expect((await pedir(token)).estado).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    entorno.avanzar(1);
    expect((await pedir(token)).estado).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("si el token vence antes de cinco minutos, vuelve a preguntar a Pollar", async () => {
    const token = "token-vence";
    const expiresAt = Math.floor(AHORA.getTime() / 1000) + 30;
    fetchMock.mockImplementation(
      siempre(200, verificado({ userId: "pollar-vence", expiresAt })),
    );

    expect((await pedir(token)).estado).toBe(200);
    entorno.avanzar(29_000);
    expect((await pedir(token)).estado).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    entorno.avanzar(1_000);
    expect((await pedir(token)).estado).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("la siguiente comprobación actualiza la billetera si cambió", async () => {
    const token = "token-billetera";
    fetchMock.mockResolvedValueOnce(
      json(200, verificado({ userId: "pollar-billetera", email: "billetera@ejemplo.com" })),
    );
    await pedir(token);
    const [primera] = await cuentas();

    entorno.avanzar(CINCO_MIN);
    fetchMock.mockResolvedValueOnce(
      json(
        200,
        verificado({
          userId: "pollar-billetera",
          email: "billetera@ejemplo.com",
          billetera: OTRA_BILLETERA,
        }),
      ),
    );
    await pedir(token);

    expect(await cuentas()).toEqual([
      {
        pollar_id: "pollar-billetera",
        persona_id: primera.persona_id,
        billetera: OTRA_BILLETERA,
      },
    ]);
    expect(await personas()).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("dos primeras entradas a la vez crean una sola persona", async () => {
    fetchMock.mockImplementation(
      siempre(
        200,
        verificado({
          userId: "pollar-carrera",
          email: "carrera@ejemplo.com",
        }),
      ),
    );

    const [una, otra] = await Promise.all([
      pedir("token-carrera"),
      pedir("token-carrera"),
    ]);

    expect(una.estado).toBe(200);
    expect(otra.estado).toBe(200);
    expect(await personas()).toHaveLength(1);
    expect(await cuentas()).toHaveLength(1);
  });

  it("el token no aparece en ningún registro", async () => {
    const token = "token-opaco-no-registrar-7c2e";
    const espias = (["error", "warn", "log", "info", "debug"] as const).map(
      (metodo) => vi.spyOn(console, metodo).mockImplementation(() => {}),
    );
    try {
      fetchMock.mockResolvedValueOnce(
        json(200, verificado({ userId: "pollar-log", email: "log@ejemplo.com" })),
      );
      const ok = await pedir(token);

      fetchMock.mockResolvedValueOnce(
        json(401, {
          success: false,
          code: "SDK_AUTH_INVALID_TOKEN",
          message: token,
        }),
      );
      const malo = await pedir(`${token}-malo`);

      fetchMock.mockResolvedValueOnce(new Response(token, { status: 500 }));
      const caido = await pedir(`${token}-caido`);

      expect(ok.estado).toBe(200);
      expect(malo.estado).toBe(401);
      expect(caido.estado).toBe(503);
      expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({
        token,
      });
      const escrito = JSON.stringify({
        respuestas: [ok.cuerpo, malo.cuerpo, caido.cuerpo],
        consola: espias.map((espia) => espia.mock.calls),
        filas: await entorno.contexto.db.consultar(
          "select pollar_id, billetera::text as billetera from cuentas_pollar",
        ),
        gente: await entorno.contexto.db.consultar(
          "select id::text as id, correo from personas",
        ),
      });
      expect(escrito).not.toContain(token);
    } finally {
      for (const espia of espias) espia.mockRestore();
    }
  });
});
