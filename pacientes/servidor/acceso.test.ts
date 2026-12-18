import {
  SignJWT,
  createLocalJWKSet,
  exportJWK,
  exportSPKI,
  generateKeyPair,
  type JWTPayload,
} from "jose";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { VARIABLE_PUBLICA, emitirPase } from "../../compartido/pase.ts";
import { crearEntorno, type Entorno } from "../pruebas/entorno.ts";
import { activarVerificador } from "./acceso.ts";
import type { Verificador } from "../../servidor/comun/identidad.ts";

const EMISOR = "https://pacientes.ejemplo.com/auth/v1";
const AHORA = new Date("2026-12-17T12:00:00Z");
const SECRETO = "respuesta-secreta-de-prueba";
const NOTA = "nota-secreta-de-prueba";
const SIN_ACCESO = "Esta cuenta no tiene acceso";
const SESION_CERRADA = "Tu sesión se cerró";

const segundos = (fecha: Date) => Math.floor(fecha.getTime() / 1000);

let verificador: Verificador;
let firmar: (datos?: JWTPayload & { aal?: string }) => Promise<string>;
let clavePrivada: CryptoKey;

beforeAll(async () => {
  const { privateKey, publicKey } = await generateKeyPair("ES256", {
    extractable: true,
  });
  const publica = {
    ...(await exportJWK(publicKey)),
    kid: "clave-pacientes",
    alg: "ES256",
  };
  verificador = {
    claves: createLocalJWKSet({ keys: [publica] }),
    emisor: EMISOR,
    audiencia: "authenticated",
  };
  firmar = (datos = {}) =>
    new SignJWT({
      email: "profesional1@ejemplo.com",
      aal: "aal2",
      app_metadata: { provider: "google", providers: ["google"] },
      user_metadata: { email_verified: true },
      ...datos,
    })
      .setProtectedHeader({ alg: "ES256", kid: "clave-pacientes" })
      .setSubject(datos.sub ?? crypto.randomUUID())
      .setIssuer(EMISOR)
      .setAudience("authenticated")
      .setIssuedAt(segundos(AHORA) - 60)
      .setExpirationTime(segundos(new Date(AHORA.getTime() + 3600_000)))
      .sign(privateKey);
  clavePrivada = privateKey;
  vi.stubEnv(VARIABLE_PUBLICA, await exportSPKI(publicKey));
  activarVerificador(verificador);
});

afterAll(() => {
  activarVerificador(null);
  vi.unstubAllEnvs();
});

let entorno: Entorno;

beforeEach(async () => {
  entorno = await crearEntorno({ ahora: AHORA });
  return () => entorno.cerrar();
});

function tokenDe(cuenta: { id: string; correo: string }, aal = "aal2") {
  return firmar({ sub: cuenta.id, email: cuenta.correo, aal });
}

async function profesional(opciones: {
  estado?: "activa" | "baja";
  cuenta?: { id: string; correo: string } | null;
  conAlumno?: boolean;
}) {
  const id = crypto.randomUUID();
  const codigo = crypto.randomUUID();
  const cuenta = opciones.cuenta === undefined ? null : opciones.cuenta;
  await entorno.contexto.db.consultar(
    `insert into profesionales (id, cuenta_id, correo, estado, actualizada_en)
     values ($1, $2, $3, $4, $5)`,
    [
      id,
      cuenta?.id ?? null,
      cuenta?.correo ?? null,
      opciones.estado ?? "activa",
      AHORA,
    ],
  );
  if (opciones.conAlumno !== false) {
    await entorno.contexto.db.consultar(
      `insert into asignaciones (codigo, profesional_id, desde)
       values ($1, $2, $3)`,
      [codigo, id, AHORA],
    );
    await entorno.contexto.db.consultar(
      `insert into checks (codigo, version, respuestas, resultado, completado_en)
       values ($1, 'v1', $2, '{"capa":"runtime"}', $3)`,
      [codigo, { secreto: SECRETO }, AHORA],
    );
    const notaId = crypto.randomUUID();
    await entorno.contexto.db.consultar(
      `insert into notas (id, codigo, profesional_id, sesion_id, creada_en)
       values ($1, $2, $3, $4, $5)`,
      [notaId, codigo, id, crypto.randomUUID(), AHORA],
    );
    await entorno.contexto.db.consultar(
      `insert into versiones_nota (nota_id, numero, texto, creada_en)
       values ($1, 1, $2, $3)`,
      [notaId, NOTA, AHORA],
    );
  }
  return { id, codigo };
}

function pedir(camino: string, token?: string, cuerpo?: unknown) {
  return entorno.pedir(
    cuerpo === undefined ? "GET" : "POST",
    camino,
    cuerpo,
    token ? { authorization: `Bearer ${token}` } : undefined,
  );
}

function sinDatos(cuerpo: unknown) {
  const texto = JSON.stringify(cuerpo);
  expect(texto).not.toContain(SECRETO);
  expect(texto).not.toContain(NOTA);
  expect(cuerpo).not.toHaveProperty("alumnos");
}

describe("CP-Q-01 · entrar al sitio de pacientes", () => {
  it("con Google y el segundo paso ve a sus alumnos; sin el segundo paso no entra", async () => {
    const cuenta = {
      id: crypto.randomUUID(),
      correo: "profesional1@ejemplo.com",
    };
    const propia = await profesional({ cuenta, conAlumno: true });
    const ajena = crypto.randomUUID();
    await entorno.contexto.db.consultar(
      `insert into asignaciones (codigo, profesional_id, desde)
       values ($1, $2, $3)`,
      [ajena, crypto.randomUUID(), AHORA],
    );

    const entra = await pedir("/api/alumnos", await tokenDe(cuenta, "aal2"));
    expect(entra.estado).toBe(200);
    expect(entra.cuerpo.alumnos).toEqual([propia.codigo]);
    expect(JSON.stringify(entra.cuerpo)).not.toContain(SECRETO);
    expect(JSON.stringify(entra.cuerpo)).not.toContain(NOTA);
    expect(JSON.stringify(entra.cuerpo)).not.toContain(ajena);

    const sinSegundo = await pedir(
      "/api/alumnos",
      await tokenDe(cuenta, "aal1"),
    );
    expect(sinSegundo.estado).toBe(403);
    sinDatos(sinSegundo.cuerpo);
  });
});

describe("CP-Q-02 · quién no puede entrar", () => {
  it("un alumno, administración o alguien no registrado no entra y no ve datos", async () => {
    const cuenta = {
      id: crypto.randomUUID(),
      correo: "profesional1@ejemplo.com",
    };
    const propia = await profesional({ cuenta, conAlumno: true });
    const ajenos = [
      "alumno@ejemplo.com",
      "admin@ejemplo.com",
      "nadie@ejemplo.com",
    ];
    for (const correo of ajenos) {
      const respuesta = await pedir(
        "/api/alumnos",
        await tokenDe({ id: crypto.randomUUID(), correo }, "aal2"),
      );
      expect(respuesta.estado, correo).toBe(403);
      expect(respuesta.cuerpo.error.mensaje, correo).toBe(SIN_ACCESO);
      sinDatos(respuesta.cuerpo);
      expect(JSON.stringify(respuesta.cuerpo), correo).not.toContain(
        propia.codigo,
      );
      expect(JSON.stringify(respuesta.cuerpo), correo).not.toContain(correo);
    }
  });
});

describe("CP-Q-04 · pierde el acceso al darla de baja", () => {
  it("un token con aal1 no recibe datos y la baja corta la siguiente petición", async () => {
    const cuenta = {
      id: crypto.randomUUID(),
      correo: "profesional1@ejemplo.com",
    };
    const propia = await profesional({ cuenta, conAlumno: true });

    const aal1 = await pedir("/api/alumnos", await tokenDe(cuenta, "aal1"));
    expect(aal1.estado).toBe(403);
    sinDatos(aal1.cuerpo);

    expect(
      (await pedir("/api/alumnos", await tokenDe(cuenta, "aal2"))).estado,
    ).toBe(200);

    await entorno.contexto.db.consultar(
      `update profesionales
       set estado = 'baja', cuenta_id = null
       where id = $1`,
      [propia.id],
    );
    const baja = await pedir("/api/alumnos", await tokenDe(cuenta, "aal2"));
    expect(baja.estado).toBe(403);
    expect(baja.cuerpo.error.mensaje).toBe(SESION_CERRADA);
    sinDatos(baja.cuerpo);
    expect(JSON.stringify(baja.cuerpo)).not.toContain(propia.codigo);
  });
});

describe("vincular la cuenta con el pase", () => {
  async function paseDe(profesionalId: string, emitido = AHORA.getTime()) {
    return emitirPase(
      { codigo: profesionalId, uso: "vincular" },
      clavePrivada,
      emitido,
    );
  }

  async function cuentaDe(id: string) {
    const [fila] = await entorno.contexto.db.consultar<{
      cuenta_id: string | null;
      correo: string | null;
      actualizada_en: Date;
    }>(
      "select cuenta_id, correo, actualizada_en from profesionales where id = $1",
      [id],
    );
    return fila;
  }

  it("con pase válido, aal2 y profesional activa sin cuenta queda vinculada y entra", async () => {
    const cuenta = {
      id: crypto.randomUUID(),
      correo: "profesional1@ejemplo.com",
    };
    const propia = await profesional({ cuenta: null, conAlumno: true });
    const respuesta = await pedir("/api/vincular", await tokenDe(cuenta), {
      pase: await paseDe(propia.id),
    });
    expect(respuesta.estado).toBe(200);
    expect(respuesta.cuerpo.alumnos).toEqual([propia.codigo]);
    expect(await cuentaDe(propia.id)).toMatchObject({
      cuenta_id: cuenta.id,
      correo: cuenta.correo,
    });

    const despues = await pedir("/api/alumnos", await tokenDe(cuenta));
    expect(despues.estado).toBe(200);
    expect(despues.cuerpo.alumnos).toEqual([propia.codigo]);
  });

  it("con aal1 responde 403 y no vincula", async () => {
    const cuenta = {
      id: crypto.randomUUID(),
      correo: "profesional1@ejemplo.com",
    };
    const propia = await profesional({ cuenta: null, conAlumno: true });
    const respuesta = await pedir(
      "/api/vincular",
      await tokenDe(cuenta, "aal1"),
      { pase: await paseDe(propia.id) },
    );
    expect(respuesta.estado).toBe(403);
    sinDatos(respuesta.cuerpo);
    expect(await cuentaDe(propia.id)).toMatchObject({
      cuenta_id: null,
      correo: null,
    });
  });

  it("un pase vencido, de otro uso o de una profesional de baja no vincula", async () => {
    const cuenta = {
      id: crypto.randomUUID(),
      correo: "profesional1@ejemplo.com",
    };
    const vencida = await profesional({ cuenta: null, conAlumno: false });
    const otroUso = await profesional({ cuenta: null, conAlumno: false });
    const deBaja = await profesional({
      estado: "baja",
      cuenta: null,
      conAlumno: false,
    });
    const token = await tokenDe(cuenta);
    const paseCheck = await emitirPase(
      { codigo: otroUso.id, uso: "check" },
      clavePrivada,
      AHORA.getTime(),
    );

    const vencido = await pedir("/api/vincular", token, {
      pase: await paseDe(vencida.id, AHORA.getTime() - 11 * 60_000),
    });
    const uso = await pedir("/api/vincular", token, { pase: paseCheck });
    const baja = await pedir("/api/vincular", token, {
      pase: await paseDe(deBaja.id),
    });

    for (const respuesta of [vencido, uso, baja]) {
      expect(respuesta.estado).toBeGreaterThanOrEqual(400);
      sinDatos(respuesta.cuerpo);
    }
    for (const id of [vencida.id, otroUso.id, deBaja.id]) {
      expect(await cuentaDe(id)).toMatchObject({
        cuenta_id: null,
        correo: null,
      });
    }
  });

  it("si ya está vinculada a otra cuenta, no la cambia", async () => {
    const original = {
      id: crypto.randomUUID(),
      correo: "original@ejemplo.com",
    };
    const intrusa = {
      id: crypto.randomUUID(),
      correo: "intrusa@ejemplo.com",
    };
    const propia = await profesional({ cuenta: original, conAlumno: false });
    const antes = await cuentaDe(propia.id);
    const respuesta = await pedir("/api/vincular", await tokenDe(intrusa), {
      pase: await paseDe(propia.id),
    });
    expect(respuesta.estado).toBe(403);
    expect(respuesta.cuerpo.error.mensaje).toBe(SIN_ACCESO);
    expect(await cuentaDe(propia.id)).toEqual(antes);
  });

  it("si la cuenta ya pertenece a otra profesional, no vincula", async () => {
    const cuenta = {
      id: crypto.randomUUID(),
      correo: "profesional1@ejemplo.com",
    };
    await profesional({ cuenta, conAlumno: false });
    const libre = await profesional({ cuenta: null, conAlumno: false });
    const respuesta = await pedir("/api/vincular", await tokenDe(cuenta), {
      pase: await paseDe(libre.id),
    });
    expect(respuesta.estado).toBe(403);
    expect(respuesta.cuerpo.error.mensaje).toBe(SIN_ACCESO);
    expect(await cuentaDe(libre.id)).toMatchObject({
      cuenta_id: null,
      correo: null,
    });
  });

  it("si ya está vinculada a esa misma cuenta, responde bien sin cambiar nada", async () => {
    const cuenta = {
      id: crypto.randomUUID(),
      correo: "profesional1@ejemplo.com",
    };
    const propia = await profesional({ cuenta, conAlumno: true });
    const antes = await cuentaDe(propia.id);
    const respuesta = await pedir("/api/vincular", await tokenDe(cuenta), {
      pase: await paseDe(propia.id),
    });
    expect(respuesta.estado).toBe(200);
    expect(respuesta.cuerpo.alumnos).toEqual([propia.codigo]);
    expect(await cuentaDe(propia.id)).toEqual(antes);
  });

  it("dos peticiones a la vez con cuentas distintas vinculan solo una", async () => {
    const una = { id: crypto.randomUUID(), correo: "una@ejemplo.com" };
    const otra = { id: crypto.randomUUID(), correo: "otra@ejemplo.com" };
    const propia = await profesional({ cuenta: null, conAlumno: false });
    const pase = await paseDe(propia.id);
    const [primera, segunda] = await Promise.all([
      pedir("/api/vincular", await tokenDe(una), { pase }),
      pedir("/api/vincular", await tokenDe(otra), { pase }),
    ]);
    const respuestas = [primera, segunda];
    expect(respuestas.filter((r) => r.estado === 200)).toHaveLength(1);
    expect(respuestas.filter((r) => r.estado === 403)).toHaveLength(1);
    const fila = await cuentaDe(propia.id);
    expect([una.id, otra.id]).toContain(fila.cuenta_id);
    expect([una.correo, otra.correo]).toContain(fila.correo);
    const ganadora = fila.cuenta_id === una.id ? una : otra;
    expect(fila.correo).toBe(ganadora.correo);
  });
});
