// Contacto de empresas: llega a administración, sin correo (P9, CP-O-01).
import { beforeEach, describe, expect, it } from "vitest";
import { crearEntorno, type Entorno } from "../pruebas/entorno.ts";
import type { Identidad } from "./comun/tipos.ts";

const AHORA = "2026-12-17T12:00:00.000Z";
const HORA_MS = 60 * 60 * 1000;
const IP = "203.0.113.10";
const OTRA_IP = "203.0.113.11";
const AGENTE = "AgenteEjemplo/1.0";

const ADMIN: Identidad = {
  id: "00000000-0000-4000-8000-0000000000a1",
  correo: "admin@ejemplo.com",
  rol: "administracion",
};
const BUILDER: Identidad = {
  id: "00000000-0000-4000-8000-0000000000b1",
  correo: "builder@ejemplo.com",
  rol: "builder",
};
const PROFESIONAL: Identidad = {
  id: "00000000-0000-4000-8000-0000000000c1",
  correo: "profesional1@ejemplo.com",
  rol: "profesional",
  profesionalId: "00000000-0000-4000-8000-0000000000d1",
};

const SOLICITUD = {
  nombre: "Ana Ejemplo",
  organizacion: "Empresa Ejemplo",
  correo: "Ana@Ejemplo.com",
  tamano: "11 a 50",
  necesidad: "Queremos acompañar a nuestro equipo de desarrollo.",
  sitio: "",
};

let entorno: Entorno;

beforeEach(async () => {
  entorno = await crearEntorno({ ahora: AHORA });
  return () => entorno.cerrar();
});

function enviar(
  cuerpo: Record<string, unknown> = SOLICITUD,
  ip = IP,
  extra: Record<string, string> = {},
) {
  return entorno.pedir("POST", "/api/empresas", cuerpo, {
    "x-forwarded-for": ip,
    "user-agent": AGENTE,
    ...extra,
  });
}

async function guardado() {
  const empresas = await entorno.contexto.db.consultar("select * from empresas");
  const cupo = await entorno.contexto.db.consultar(
    "select * from empresas_cupo",
  );
  return JSON.stringify({ empresas, cupo });
}

describe("CP-O-01 · Contacto de empresas", () => {
  it("el equipo lo recibe y la persona ve una confirmación", async () => {
    const { estado, cuerpo } = await enviar();

    expect(estado).toBe(200);
    expect(cuerpo).toEqual({
      confirmacion:
        "Gracias, Ana Ejemplo. Te escribiremos a ana@ejemplo.com.",
    });
    expect(cuerpo.confirmacion).not.toMatch(
      /plazo|d[ií]as|horas|semana|pronto/i,
    );
    expect(entorno.contexto.correo.enviados).toEqual([]);

    const admin = entorno.como(ADMIN);
    const lista = await admin.pedir("GET", "/api/admin/empresas");
    expect(lista.estado).toBe(200);
    expect(lista.cuerpo).toEqual([
      {
        id: expect.any(String),
        nombre: "Ana Ejemplo",
        organizacion: "Empresa Ejemplo",
        correo: "ana@ejemplo.com",
        tamano: "11 a 50",
        necesidad: "Queremos acompañar a nuestro equipo de desarrollo.",
        creadoEn: AHORA,
      },
    ]);

    const texto = await guardado();
    expect(texto).not.toContain(IP);
    expect(texto).not.toContain(AGENTE);
  });

  it("solo administración puede leer los mensajes y marcarlos", async () => {
    const enviado = await enviar();
    const id = (
      await entorno.como(ADMIN).pedir("GET", "/api/admin/empresas")
    ).cuerpo[0].id as string;
    const marcar = `/api/admin/empresas/${id}/respondido`;

    expect(enviado.estado).toBe(200);
    expect((await entorno.pedir("GET", "/api/admin/empresas")).estado).toBe(
      401,
    );
    expect(
      (await entorno.como(BUILDER).pedir("GET", "/api/admin/empresas")).estado,
    ).toBe(403);
    expect(
      (await entorno.como(PROFESIONAL).pedir("GET", "/api/admin/empresas"))
        .estado,
    ).toBe(403);
    expect((await entorno.pedir("POST", marcar)).estado).toBe(401);
    expect((await entorno.como(BUILDER).pedir("POST", marcar)).estado).toBe(
      403,
    );
    expect(
      (await entorno.como(PROFESIONAL).pedir("POST", marcar)).estado,
    ).toBe(403);

    const marcado = await entorno.como(ADMIN).pedir("POST", marcar);
    expect(marcado.estado).toBe(200);
    expect(marcado.cuerpo.respondidoEn).toEqual(expect.any(String));
    expect(
      (await entorno.como(ADMIN).pedir("GET", "/api/admin/empresas")).cuerpo,
    ).toEqual([]);
    expect(entorno.contexto.correo.enviados).toEqual([]);

    const [fila] = await entorno.contexto.db.consultar<{
      respondido_por: string;
      respondido_en: Date;
    }>("select respondido_por, respondido_en from empresas where id = $1", [
      id,
    ]);
    expect(fila.respondido_por).toBe(ADMIN.id);

    const otraVez = await entorno.como(ADMIN).pedir("POST", marcar);
    expect(otraVez.estado).toBe(200);
    const [sigue] = await entorno.contexto.db.consultar<{
      respondido_en: Date;
    }>("select respondido_en from empresas where id = $1", [id]);
    expect(sigue.respondido_en).toEqual(fila.respondido_en);
  });

  it("valida en el servidor y no guarda lo que no sirve", async () => {
    const correo = await enviar({ ...SOLICITUD, correo: "no-es-correo" });
    expect(correo.estado).toBe(422);
    expect(correo.cuerpo.error).toEqual({
      codigo: "no_valido",
      mensaje: "Escribe un correo válido, como nombre@empresa.com.",
    });

    const largo = await enviar({
      ...SOLICITUD,
      nombre: "A".repeat(121),
    });
    expect(largo.estado).toBe(422);

    const necesidad = await enviar({
      ...SOLICITUD,
      necesidad: "a".repeat(601),
    });
    expect(necesidad.estado).toBe(422);

    const tamano = await enviar({ ...SOLICITUD, tamano: "mil" });
    expect(tamano.estado).toBe(422);

    expect(await entorno.contexto.db.consultar("select * from empresas")).toEqual(
      [],
    );

    const justo = await enviar({
      ...SOLICITUD,
      nombre: ` ${"A".repeat(120)} `,
      necesidad: "a".repeat(600),
    });
    expect(justo.estado).toBe(200);
  });

  it("el campo trampa no deja mensaje", async () => {
    const { estado, cuerpo } = await enviar({
      ...SOLICITUD,
      sitio: "https://spam.ejemplo",
    });
    expect(estado).toBe(422);
    expect(cuerpo.error.codigo).toBe("no_valido");
    expect(cuerpo.error.mensaje).not.toMatch(/robot|trampa|sitio/i);
    expect(await entorno.contexto.db.consultar("select * from empresas")).toEqual(
      [],
    );
  });

  it("acepta cinco envíos por conexión y hora, y ni uno más", async () => {
    for (let i = 0; i < 5; i++) {
      expect((await enviar()).estado).toBe(200);
    }
    const deMas = await enviar();
    expect(deMas.estado).toBe(429);
    expect(deMas.cuerpo.error.codigo).toBe("demasiados_envios");

    expect((await enviar(SOLICITUD, OTRA_IP)).estado).toBe(200);

    entorno.avanzar(HORA_MS - 1000);
    expect((await enviar()).estado).toBe(429);
    entorno.avanzar(1000);
    expect((await enviar()).estado).toBe(200);

    const texto = await guardado();
    expect(texto).not.toContain(IP);
    expect(texto).not.toContain(OTRA_IP);
  });

  it("un dato mal escrito no gasta el cupo de la hora", async () => {
    for (let i = 0; i < 6; i++) {
      expect(
        (await enviar({ ...SOLICITUD, correo: "mal" })).estado,
      ).toBe(422);
    }
    expect((await enviar()).estado).toBe(200);
  });
});
