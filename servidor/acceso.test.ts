// Ingreso y roles: el token dice quién es; la base, qué puede hacer.
import {
  createLocalJWKSet,
  exportJWK,
  generateKeyPair,
  SignJWT,
  type JWTPayload,
} from "jose";
import { errors } from "jose";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { crearEntorno, type Entorno } from "../pruebas/entorno.ts";
import { crearPersona, crearProfesional } from "../pruebas/semillas.ts";
import {
  identificar,
  rolDe,
  verificarToken,
  type Verificador,
} from "./comun/identidad.ts";
import { crearEnrutador, ruta, type Ruta } from "./comun/rutas.ts";
import type { Rol } from "./comun/tipos.ts";
import { rutas as rutasReales } from "./modulos.ts";

const EMISOR = "https://proyecto.ejemplo.com/auth/v1";
const AHORA = new Date("2026-12-17T12:00:00Z");
const segundos = (fecha: Date) => Math.floor(fecha.getTime() / 1000);

type Firmar = (
  datos?: JWTPayload,
  opciones?: { vence?: Date },
) => Promise<string>;

let verificador: Verificador;
let firmar: Firmar;
let firmarConOtraClave: Firmar;

async function firmante(kid: string) {
  const { privateKey, publicKey } = await generateKeyPair("ES256");
  const publica = { ...(await exportJWK(publicKey)), kid, alg: "ES256" };
  const firma: Firmar = (datos = {}, { vence } = {}) =>
    new SignJWT({
      email: "builder@ejemplo.com",
      app_metadata: { provider: "google", providers: ["google"] },
      user_metadata: { email_verified: true },
      ...datos,
    })
      .setProtectedHeader({ alg: "ES256", kid })
      .setSubject((datos.sub as string) ?? crypto.randomUUID())
      .setIssuer((datos.iss as string) ?? EMISOR)
      .setAudience("authenticated")
      .setIssuedAt(segundos(AHORA) - 60)
      .setExpirationTime(
        segundos(vence ?? new Date(AHORA.getTime() + 3600_000)),
      )
      .sign(privateKey);
  return { publica, firma };
}

beforeAll(async () => {
  const propia = await firmante("clave-1");
  const ajena = await firmante("clave-1");
  verificador = {
    claves: createLocalJWKSet({ keys: [propia.publica] }),
    emisor: EMISOR,
    audiencia: "authenticated",
  };
  firmar = propia.firma;
  firmarConOtraClave = ajena.firma;
});

// Solo para estas pruebas: una ruta de cada panel.
const rutasDePrueba: Ruta[] = [
  ruta("GET", "/api/prueba/panel", "profesional", ({ identidad }) => ({
    profesionalId: identidad.profesionalId,
  })),
  ruta("GET", "/api/prueba/admin", "administracion", () => ({ ok: true })),
];

let entorno: Entorno;
let atender: (solicitud: Request) => Promise<Response>;

beforeEach(async () => {
  entorno = await crearEntorno({ ahora: AHORA });
  atender = crearEnrutador(
    [...rutasReales, ...rutasDePrueba],
    async (solicitud) => ({
      ...entorno.contexto,
      identidad: await identificar(
        entorno.contexto.db,
        solicitud,
        (token, ahora) => verificarToken(token, verificador, ahora),
        entorno.contexto.reloj(),
      ),
    }),
  );
  return () => entorno.cerrar();
});

async function pedir(
  metodo: string,
  camino: string,
  token?: string,
  cuerpo?: unknown,
) {
  const respuesta = await atender(
    new Request(`https://app.ejemplo.com${camino}`, {
      method: metodo,
      headers: {
        "content-type": "application/json",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    }),
  );
  const texto = await respuesta.text();
  return {
    estado: respuesta.status,
    cuerpo: texto ? JSON.parse(texto) : undefined,
  };
}

const agregarAdmin = (correo: string) =>
  entorno.contexto.db.consultar(
    "insert into administradores (correo, agregado_en) values ($1, $2)",
    [correo, AHORA],
  );

describe("CP-M-02 · la profesional entra con Google", () => {
  it("llega a su panel, no al del alumno, aunque escriba el correo con mayúsculas", async () => {
    const profesional = await crearProfesional(entorno.contexto.db, {
      correo: "profesional.uno@ejemplo.com",
      persona_id: null,
      estado: "invitada",
    });
    const token = await firmar({ email: "Profesional.Uno@Ejemplo.com" });

    const { cuerpo } = await pedir("GET", "/api/yo", token);
    expect(cuerpo).toMatchObject({
      rol: "profesional",
      correo: "profesional.uno@ejemplo.com",
      profesional: { id: profesional.id, estado: "invitada" },
    });
    expect(await pedir("GET", "/api/prueba/panel", token)).toEqual({
      estado: 200,
      cuerpo: { profesionalId: profesional.id },
    });
  });

  it("su cuenta queda vinculada; otra cuenta con el mismo correo no entra al panel", async () => {
    const profesional = await crearProfesional(entorno.contexto.db, {
      correo: "profesional.dos@ejemplo.com",
      persona_id: null,
      estado: "invitada",
    });
    const id = crypto.randomUUID();
    await pedir(
      "GET",
      "/api/yo",
      await firmar({ sub: id, email: "profesional.dos@ejemplo.com" }),
    );
    const [fila] = await entorno.contexto.db.consultar<{
      persona_id: string;
      estado: string;
    }>("select persona_id, estado from profesionales where id = $1", [
      profesional.id,
    ]);
    // Solo se vincula: pasa a activa al completar sus datos.
    expect(fila).toEqual({ persona_id: id, estado: "invitada" });

    const otra = await firmar({ email: "profesional.dos@ejemplo.com" });
    expect((await pedir("GET", "/api/prueba/panel", otra)).estado).toBe(403);
  });

  it("dos peticiones a la vez en su primera entrada la reconocen las dos", async () => {
    await crearProfesional(entorno.contexto.db, {
      correo: "profesional.cuatro@ejemplo.com",
      persona_id: null,
      estado: "invitada",
    });
    const cuenta = {
      id: crypto.randomUUID(),
      correo: "profesional.cuatro@ejemplo.com",
    };
    const roles = await Promise.all([
      rolDe(entorno.contexto.db, cuenta),
      rolDe(entorno.contexto.db, cuenta),
    ]);
    expect(roles.map((r) => r.rol)).toEqual(["profesional", "profesional"]);
  });
});

describe("CP-M-04 · cada rol ve solo lo suyo", () => {
  it("un correo que no es de una profesional entra como alumno y no abre el panel", async () => {
    const token = await firmar({ email: "builder@ejemplo.com" });
    expect((await pedir("GET", "/api/yo", token)).cuerpo).toMatchObject({
      rol: "builder",
      profesional: null,
    });
    const panel = await pedir("GET", "/api/prueba/panel", token);
    expect(panel.estado).toBe(403);
    expect(JSON.stringify(panel.cuerpo)).not.toContain("profesionalId");
  });
});

describe("CP-N-02 · entrar como administración", () => {
  it("un correo de administración llega a su panel", async () => {
    await agregarAdmin("admin@ejemplo.com");
    const token = await firmar({ email: "ADMIN@ejemplo.com" });
    expect((await pedir("GET", "/api/yo", token)).cuerpo).toMatchObject({
      rol: "administracion",
    });
    expect((await pedir("GET", "/api/prueba/admin", token)).estado).toBe(200);
  });

  it("no hay ruta para crear administración", () => {
    const deAdmin = rutasReales.filter((r) => /administrador/.test(r.patron));
    expect(deAdmin.filter((r) => r.metodo !== "GET")).toEqual([]);
  });
});

describe("CP-N-03 · quién no puede entrar", () => {
  it("un alumno o una profesional no abren el panel de administración", async () => {
    await crearProfesional(entorno.contexto.db, {
      correo: "profesional.tres@ejemplo.com",
      persona_id: null,
    });
    for (const correo of [
      "builder@ejemplo.com",
      "profesional.tres@ejemplo.com",
    ]) {
      const respuesta = await pedir(
        "GET",
        "/api/prueba/admin",
        await firmar({ email: correo }),
      );
      expect(respuesta.estado).toBe(403);
      expect(respuesta.cuerpo).toEqual({
        error: { codigo: "sin_permiso", mensaje: expect.any(String) },
      });
    }
  });

  it("en todas las rutas registradas, solo pasa el rol declarado", async () => {
    await agregarAdmin("admin@ejemplo.com");
    await crearProfesional(entorno.contexto.db, {
      correo: "profesional@ejemplo.com",
      persona_id: null,
    });
    const tokens: Record<Rol, string> = {
      builder: await firmar({ email: "builder@ejemplo.com" }),
      profesional: await firmar({ email: "profesional@ejemplo.com" }),
      administracion: await firmar({ email: "admin@ejemplo.com" }),
    };
    // Las mismas rutas, con un manejador que solo dice que pasó.
    const espias = rutasReales.map((r) => ({ ...r, manejador: () => "pasó" }));
    const espiar = crearEnrutador(espias, async (solicitud) => ({
      ...entorno.contexto,
      identidad: await identificar(
        entorno.contexto.db,
        solicitud,
        (token, ahora) => verificarToken(token, verificador, ahora),
        AHORA,
      ),
    }));
    const probar = async (r: Ruta, token?: string) =>
      (
        await espiar(
          new Request(
            `https://app.ejemplo.com${r.patron.replace(/:[^/]+/g, crypto.randomUUID())}`,
            {
              method: r.metodo,
              headers: token ? { authorization: `Bearer ${token}` } : {},
            },
          ),
        )
      ).status;

    expect(rutasReales.length).toBeGreaterThan(0);
    for (const r of rutasReales) {
      const nombre = `${r.metodo} ${r.patron}`;
      if (r.acceso === "publica") continue;
      expect(await probar(r), nombre).toBe(401);
      for (const rol of Object.keys(tokens) as Rol[]) {
        const esperado =
          r.acceso !== "sistema" && r.acceso.includes(rol)
            ? 200
            : r.acceso === "sistema"
              ? 401
              : 403;
        expect(await probar(r, tokens[rol]), `${nombre} como ${rol}`).toBe(
          esperado,
        );
      }
    }
  });
});

describe("tokens que no valen", () => {
  it.each([
    ["vencido", () => firmar({}, { vence: new Date(AHORA.getTime() - 1000) })],
    ["con otra firma", () => firmarConOtraClave()],
    [
      "de otro emisor",
      () => firmar({ iss: "https://otro.ejemplo.com/auth/v1" }),
    ],
    [
      "sin correo verificado",
      () => firmar({ user_metadata: { email_verified: false } }),
    ],
    [
      "de una cuenta de correo que después vinculó Google",
      () =>
        firmar({
          app_metadata: { provider: "email", providers: ["email", "google"] },
        }),
    ],
    [
      "sin Google",
      () =>
        firmar({ app_metadata: { provider: "email", providers: ["email"] } }),
    ],
    ["sin correo", () => firmar({ email: undefined })],
    ["que no es un token", async () => "no-es-un-token"],
  ])("token %s: 401", async (_, crear) => {
    const { estado, cuerpo } = await pedir("GET", "/api/yo", await crear());
    expect(estado).toBe(401);
    expect(cuerpo.error.codigo).toBe("sin_sesion");
  });

  it("vence justo a su hora", async () => {
    const token = await firmar({}, { vence: new Date(AHORA.getTime() + 1000) });
    expect((await pedir("GET", "/api/yo", token)).estado).toBe(200);
    entorno.avanzar(1000);
    expect((await pedir("GET", "/api/yo", token)).estado).toBe(401);
  });

  it("si no se pueden leer las claves públicas: 503, no 401", async () => {
    const token = await firmar();
    for (const fallo of [
      new errors.JWKSTimeout(),
      new errors.JOSEError(
        "Expected 200 OK from the JSON Web Key Set HTTP response",
      ),
    ]) {
      const sinClaves = {
        ...verificador,
        claves: async () => {
          throw fallo;
        },
      };
      await expect(
        verificarToken(token, sinClaves, AHORA),
      ).rejects.toMatchObject({
        codigo: "no_disponible",
        estado: 503,
      });
    }
  });

  it("sin token: 401", async () => {
    expect((await pedir("GET", "/api/yo")).estado).toBe(401);
  });
});

describe("baja durante la sesión", () => {
  it("la siguiente petición al panel responde 403", async () => {
    const profesional = await crearProfesional(entorno.contexto.db, {
      correo: "profesional.baja@ejemplo.com",
      persona_id: null,
    });
    const token = await firmar({ email: "profesional.baja@ejemplo.com" });
    expect((await pedir("GET", "/api/prueba/panel", token)).estado).toBe(200);

    await entorno.contexto.db.consultar(
      "update profesionales set estado = 'baja', baja_en = $2 where id = $1",
      [profesional.id, AHORA],
    );
    expect((await pedir("GET", "/api/prueba/panel", token)).estado).toBe(403);
  });
});

describe("primer acceso del builder", () => {
  const datos = {
    nombre: "Builder Ejemplo",
    profesion: "Diseñadora",
    edad: 30,
    versionTerminos: "2026-12-17",
  };

  it("guarda los datos y la hora de los términos una sola vez", async () => {
    const token = await firmar();
    expect((await pedir("GET", "/api/yo", token)).cuerpo).toMatchObject({
      rol: "builder",
      primerAccesoPendiente: true,
      nombre: null,
    });
    const guardado = await pedir("POST", "/api/yo/primer-acceso", token, datos);
    expect(guardado).toEqual({
      estado: 200,
      cuerpo: expect.objectContaining({
        nombre: "Builder Ejemplo",
        profesion: "Diseñadora",
        edad: 30,
        terminosVersion: "2026-12-17",
        primerAccesoPendiente: false,
      }),
    });
    const [{ terminos_en }] = await entorno.contexto.db.consultar<{
      terminos_en: Date;
    }>("select terminos_en from personas");
    expect(terminos_en).toEqual(AHORA);

    const otraVez = await pedir("POST", "/api/yo/primer-acceso", token, datos);
    expect(otraVez.estado).toBe(409);
  });

  it("aceptar términos nuevos conserva el nombre, la profesión y la edad", async () => {
    const token = await firmar();
    await pedir("POST", "/api/yo/primer-acceso", token, datos);
    const nueva = await pedir("POST", "/api/yo/primer-acceso", token, {
      nombre: "Builder Ejemplo",
      profesion: null,
      edad: null,
      versionTerminos: "2027-01-01",
    });
    expect(nueva).toEqual({
      estado: 200,
      cuerpo: expect.objectContaining({
        nombre: "Builder Ejemplo",
        profesion: "Diseñadora",
        edad: 30,
        terminosVersion: "2027-01-01",
      }),
    });

    const vieja = await pedir("POST", "/api/yo/primer-acceso", token, datos);
    expect(vieja.estado).toBe(409);
    expect(
      (await pedir("GET", "/api/yo", token)).cuerpo.terminosVersion,
    ).toBe("2027-01-01");
  });

  it.each([
    [{ nombre: "J" }],
    [{ nombre: "12" }],
    [{ edad: 13 }],
    [{ edad: 101 }],
    [{ edad: 30.5 }],
    [{ edad: "30" }],
    [{ versionTerminos: "" }],
    [{ profesion: 7 }],
  ])("rechaza %j", async (cambio) => {
    const { estado, cuerpo } = await pedir(
      "POST",
      "/api/yo/primer-acceso",
      await firmar(),
      { ...datos, ...cambio },
    );
    expect(estado).toBe(422);
    expect(cuerpo.error.codigo).toBe("no_valido");
  });

  it("si el correo ya está en otra cuenta, responde 409 sin tocarla", async () => {
    await crearPersona(entorno.contexto.db, {
      correo: "builder@ejemplo.com",
      nombre: "Builder Ejemplo",
    });
    const { estado, cuerpo } = await pedir(
      "POST",
      "/api/yo/primer-acceso",
      await firmar({ email: "builder@ejemplo.com" }),
      datos,
    );
    expect(estado).toBe(409);
    expect(cuerpo.error.codigo).toBe("conflicto");
  });

  it("profesión y edad son opcionales", async () => {
    const { estado, cuerpo } = await pedir(
      "POST",
      "/api/yo/primer-acceso",
      await firmar(),
      { nombre: "Builder Ejemplo", versionTerminos: "2026-12-17" },
    );
    expect(estado).toBe(200);
    expect(cuerpo).toMatchObject({ profesion: null, edad: null });
  });
});
