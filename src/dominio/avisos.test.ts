import { describe, expect, it } from "vitest";
import {
  type Aviso,
  armarAviso,
  CATEGORIAS,
  categoriaDe,
  cuandoLlego,
  llegaPorCorreo,
  TIPOS_AVISO,
} from "./avisos";

const LA_PAZ = "America/La_Paz"; // UTC−4
const MADRID = "Europe/Madrid"; // UTC+1 en diciembre

const utc = (texto: string) => new Date(`${texto}:00.000Z`);
/** Jueves 10 de diciembre de 2026, 19:00 en La Paz. */
const INICIA = utc("2026-12-10T23:00");

const ejemplos: Aviso[] = [
  { tipo: "check_incompleto", respondidas: 4, total: 10 },
  {
    tipo: "sesion_pagada",
    sesionId: "S3",
    modulo: "Regulación de metas",
    numero: 3,
    total: 5,
    iniciaEn: INICIA,
  },
  {
    tipo: "sesion_proxima",
    sesionId: "S3",
    numero: 3,
    total: 5,
    iniciaEn: INICIA,
    antes: "24h",
  },
  { tipo: "hora_de_entrar", sesionId: "S3", iniciaEn: INICIA },
  { tipo: "confirmar_sesion", sesionId: "S3", numero: 3, total: 5 },
  {
    tipo: "liberacion_proxima",
    sesionId: "S3",
    iniciaEn: INICIA,
    liberaEn: utc("2026-12-12T23:02"),
  },
  {
    tipo: "certificado_listo",
    moduloId: "regulacion-de-metas",
    modulo: "Regulación de metas",
  },
  {
    tipo: "certificado_anulado",
    certificado: "FSH-2026-000123",
    modulo: "Regulación de metas",
    motivo: "Emitido por error",
  },
  { tipo: "respuesta_reporte", sesionId: "S3", iniciaEn: INICIA },
  { tipo: "sesion_no_realizada", sesionId: "S3" },
  { tipo: "falta_reponible", sesionId: "S3", reponerHasta: INICIA },
  {
    tipo: "nueva_reserva",
    builder: "Builder Ejemplo",
    modulo: "Regulación de metas",
    numero: 3,
    total: 5,
    iniciaEn: INICIA,
  },
  { tipo: "modulo_devuelto", moduloId: "m1", modulo: "Regulación de metas" },
];

describe("Avisos: tipos y textos", () => {
  it("hay un ejemplo de cada tipo y cada uno arma título, texto, botón y destino", () => {
    expect(ejemplos.map((aviso) => aviso.tipo).sort()).toEqual(
      [...TIPOS_AVISO].sort(),
    );
    for (const aviso of ejemplos) {
      const texto = armarAviso(aviso, LA_PAZ);
      expect(texto.titulo).not.toBe("");
      expect(texto.texto).not.toBe("");
      expect(texto.boton).not.toBe("");
      expect(texto.destino).toMatch(/^(#\/|\/profesional)/);
    }
  });

  it("no usa palabras de cripto", () => {
    for (const aviso of ejemplos) {
      const todo = Object.values(armarAviso(aviso, LA_PAZ)).join(" ");
      expect(todo).not.toMatch(/usdc|escrow|wallet|blockchain|billetera/i);
    }
  });

  it("la reserva pagada lleva la fecha y la hora en la zona de quien lo recibe", () => {
    const aviso = ejemplos[1];
    expect(armarAviso(aviso, LA_PAZ)).toMatchObject({
      asunto: "Sesión agendada: jueves 10 de diciembre, 19:00",
      titulo: "Sesión agendada y pagada · jueves 10, 19:00",
      destino: "#/sesion/S3",
    });
    expect(armarAviso(aviso, MADRID)).toMatchObject({
      asunto: "Sesión agendada: viernes 11 de diciembre, 00:00",
      titulo: "Sesión agendada y pagada · viernes 11, 00:00",
    });
  });

  it("los recordatorios dicen la hora local, 24 horas y 1 hora antes", () => {
    const manana = armarAviso(ejemplos[2], LA_PAZ);
    expect(manana.titulo).toBe("Tu sesión es mañana a las 19:00");
    expect(manana.asunto).toBe("Mañana tienes tu sesión 3 de 5");
    expect(manana.texto).toContain("19:00 (tu hora)");

    const enUnaHora = armarAviso(
      { ...ejemplos[2], antes: "1h" } as Aviso,
      MADRID,
    );
    expect(enUnaHora.titulo).toBe("Tu sesión es hoy a las 00:00");
  });

  it("antes de la liberación dice hasta cuándo puede responder", () => {
    const texto = armarAviso(ejemplos[5], LA_PAZ);
    expect(texto.texto).toContain("sábado 12 de diciembre, 19:02");
    expect(texto.titulo).toBe("Falta tu confirmación de la sesión del jueves");
  });

  it("CP-H-14: el aviso de primera falta dice hasta cuándo puede reponer", () => {
    const aviso: Aviso = {
      tipo: "falta_reponible",
      sesionId: "S3",
      reponerHasta: utc("2026-12-12T23:15"),
    };
    const enLaPaz = armarAviso(aviso, LA_PAZ);
    expect(enLaPaz.texto).toContain(
      "elige otro horario antes del sábado 12 de diciembre, 19:15",
    );
    expect(enLaPaz).toMatchObject({
      asunto: "Puedes reponer tu sesión",
      boton: "Reponer mi sesión",
      destino: "#/sesion/S3/reprogramar",
    });
    expect(armarAviso(aviso, MADRID).texto).toContain(
      "antes del domingo 13 de diciembre, 00:15",
    );
  });

  it("un segundo antes de medianoche sigue siendo el mismo día", () => {
    const aviso: Aviso = {
      tipo: "falta_reponible",
      sesionId: "S3",
      reponerHasta: new Date(Date.parse("2026-12-13T03:59:59.000Z")),
    };
    expect(armarAviso(aviso, LA_PAZ).texto).toContain(
      "sábado 12 de diciembre, 23:59",
    );
    const despues: Aviso = {
      ...aviso,
      reponerHasta: new Date(Date.parse("2026-12-13T04:00:00.000Z")),
    };
    expect(armarAviso(despues, LA_PAZ).texto).toContain(
      "domingo 13 de diciembre, 00:00",
    );
  });

  it("cada aviso lleva a su pantalla", () => {
    const destinos = Object.fromEntries(
      ejemplos.map((aviso) => [aviso.tipo, armarAviso(aviso, LA_PAZ).destino]),
    );
    expect(destinos).toEqual({
      check_incompleto: "#/check",
      sesion_pagada: "#/sesion/S3",
      sesion_proxima: "#/sesion/S3",
      hora_de_entrar: "#/sesion/S3",
      confirmar_sesion: "#/sesion/S3/confirmar",
      liberacion_proxima: "#/sesion/S3",
      certificado_listo: "#/credencial/regulacion-de-metas",
      certificado_anulado: "#/ayuda",
      respuesta_reporte: "#/problema/S3",
      sesion_no_realizada: "#/sesion/S3/reprogramar",
      falta_reponible: "#/sesion/S3/reprogramar",
      nueva_reserva: "/profesional",
      modulo_devuelto: "/profesional",
    });
  });
});

describe("Avisos por correo", () => {
  it("cada tipo del builder tiene su categoría", () => {
    for (const tipo of TIPOS_AVISO)
      expect(CATEGORIAS.map((c) => c.id)).toContain(categoriaDe(tipo));
  });

  it("los cambios de fecha y las cancelaciones llegan aunque apague todo", () => {
    const todoApagado = {
      recordatorios: false,
      pagos: false,
      certificados: false,
      modulos: false,
    };
    expect(llegaPorCorreo("sesion_no_realizada", todoApagado)).toBe(true);
    expect(llegaPorCorreo("falta_reponible", todoApagado)).toBe(true);
    expect(llegaPorCorreo("sesion_proxima", todoApagado)).toBe(false);
    expect(llegaPorCorreo("sesion_pagada", todoApagado)).toBe(false);
    expect(llegaPorCorreo("sesion_pagada", {})).toBe(true);
  });

  it("los avisos solo de la app no llegan por correo", () => {
    expect(llegaPorCorreo("hora_de_entrar", {})).toBe(false);
  });

  it("la categoría obligatoria no se puede apagar", () => {
    const obligatorias = CATEGORIAS.filter((c) => c.obligatoria);
    expect(obligatorias.map((c) => c.id)).toEqual(["cambios"]);
  });
});

describe("Cuándo llegó cada aviso", () => {
  // 10 de diciembre, 10:00 en La Paz.
  const ahora = utc("2026-12-10T14:00");
  const antes = (minutos: number) =>
    new Date(ahora.getTime() - minutos * 60_000);

  it("cuenta minutos y horas del mismo día", () => {
    expect(cuandoLlego(antes(0), ahora, LA_PAZ)).toBe("Hace un momento");
    expect(cuandoLlego(antes(1), ahora, LA_PAZ)).toBe("Hace 1 minuto");
    expect(cuandoLlego(antes(59), ahora, LA_PAZ)).toBe("Hace 59 minutos");
    expect(cuandoLlego(antes(60), ahora, LA_PAZ)).toBe("Hace 1 hora");
    expect(cuandoLlego(antes(600), ahora, LA_PAZ)).toBe("Hace 10 horas");
  });

  it("después de medianoche en su zona ya es «Ayer»", () => {
    // 00:00 en La Paz: hoy. Un segundo antes: ayer.
    expect(cuandoLlego(utc("2026-12-10T04:00"), ahora, LA_PAZ)).toBe(
      "Hace 10 horas",
    );
    expect(
      cuandoLlego(
        new Date(Date.parse("2026-12-10T03:59:59.000Z")),
        ahora,
        LA_PAZ,
      ),
    ).toBe("Ayer");
  });

  it("antes de ayer muestra la fecha", () => {
    expect(cuandoLlego(utc("2026-12-01T15:00"), ahora, LA_PAZ)).toBe(
      "1 de diciembre",
    );
  });
});
