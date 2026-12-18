import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "../../servidor/comun/db.ts";
import {
  crearEntorno,
  profesional,
  type Entorno,
} from "../pruebas/entorno.ts";

const AHORA = "2026-12-17T15:00:00.000Z";
const ELLA = "00000000-0000-4000-8000-0000000000a1";
const OTRA = "00000000-0000-4000-8000-0000000000a2";
const SUYO = "00000000-0000-4000-8000-0000000000b1";
const AJENO = "00000000-0000-4000-8000-0000000000b2";
const INVENTADO = "00000000-0000-4000-8000-0000000000b9";
const NOTA_ELLA = "00000000-0000-4000-8000-0000000000c1";
const NOTA_OTRA = "00000000-0000-4000-8000-0000000000c2";
const SESION_ELLA = "00000000-0000-4000-8000-0000000000d1";
const SESION_OTRA = "00000000-0000-4000-8000-0000000000d2";
const TEXTO_ELLA = "Trabajamos el objetivo de la semana.";
const TEXTO_OTRA = "Nota que solo ve la otra profesional.";
const TEXTO_AJENO = "Nota de un alumno que no reservó con ella.";

const pedidos = vi.hoisted(
  () => [] as { profesionalId: string; codigos: string[] }[],
);

vi.mock("./salida.ts", async (original) => {
  const real = await original<typeof import("./salida.ts")>();
  return {
    ...real,
    pedirNombres: async (
      ...args: [unknown, string, readonly string[]]
    ) => {
      const profesionalId = args[1];
      const codigos = args[2];
      pedidos.push({ profesionalId, codigos: [...codigos] });
      return codigos.map((codigo) => ({
        codigo,
        nombre: codigo === SUYO ? "Builder Ejemplo" : "Builder Ejemplo 4",
      }));
    },
  };
});

let entorno: Entorno;
let db: Db;

beforeEach(async () => {
  pedidos.length = 0;
  entorno = await crearEntorno({
    ahora: AHORA,
    identidad: profesional(ELLA, "profesional1@ejemplo.com"),
  });
  db = entorno.contexto.db;
  return () => entorno.cerrar();
});

const ella = () => entorno.como(profesional(ELLA, "profesional1@ejemplo.com"));
const otra = () => entorno.como(profesional(OTRA, "profesional2@ejemplo.com"));

async function alta(id: string, correo: string) {
  await db.consultar(
    `insert into profesionales (id, correo, estado) values ($1, $2, 'activa')`,
    [id, correo],
  );
}

async function asignar(codigo: string, profesionalId: string, desde: string) {
  await db.consultar(
    `insert into asignaciones (codigo, profesional_id, desde) values ($1, $2, $3)`,
    [codigo, profesionalId, new Date(desde)],
  );
}

async function guardarCheck(codigo: string) {
  await db.consultar(
    `insert into checks (codigo, version, respuestas, resultado, completado_en)
     values ($1, 'hsc-v1', $2, $3, $4)`,
    [
      codigo,
      [1, 1, 1, 1, 1, 1, 1, 1, 2, 1],
      { runtime: 8, api: 8, merge: 8, firewall: 3, fork: 8 },
      new Date("2026-12-02T12:00:00Z"),
    ],
  );
}

async function guardarPruebas(codigo: string) {
  await db.consultar(
    `insert into pruebas (codigo, prueba, estado, completada_en) values
       ($1, 'bessi', 'completado', $2),
       ($1, 'bigfive', 'completado', $3)`,
    [
      codigo,
      new Date("2026-12-03T12:00:00Z"),
      new Date("2026-12-04T12:00:00Z"),
    ],
  );
}

async function guardarNota(
  id: string,
  codigo: string,
  profesionalId: string,
  sesionId: string,
  texto: string,
  en: string,
) {
  await db.consultar(
    `insert into notas (id, codigo, profesional_id, sesion_id, creada_en)
     values ($1, $2, $3, $4, $5)`,
    [id, codigo, profesionalId, sesionId, new Date(en)],
  );
  await db.consultar(
    `insert into versiones_nota (nota_id, numero, texto, creada_en)
     values ($1, 1, $2, $3)`,
    [id, texto, new Date(en)],
  );
}

describe("carpeta del sitio de pacientes", () => {
  it("CP-Q-03 · Solo sus alumnos", async () => {
    await alta(ELLA, "profesional1@ejemplo.com");
    await alta(OTRA, "profesional2@ejemplo.com");
    await asignar(AJENO, OTRA, "2026-12-01T12:00:00Z");
    await guardarCheck(AJENO);
    await guardarNota(
      NOTA_OTRA,
      AJENO,
      OTRA,
      SESION_OTRA,
      TEXTO_AJENO,
      "2026-12-05T12:00:00Z",
    );

    const ajena = await ella().pedir("GET", `/api/carpeta/${AJENO}`);
    const inventada = await ella().pedir("GET", `/api/carpeta/${INVENTADO}`);
    const basura = await ella().pedir("GET", "/api/carpeta/codigo-inventado");

    expect(ajena.estado).toBe(404);
    expect(ajena.cuerpo).toEqual(inventada.cuerpo);
    expect(ajena.cuerpo).toEqual(basura.cuerpo);
    expect(JSON.stringify(ajena.cuerpo)).not.toContain(TEXTO_AJENO);
    const salidas = await db.consultar<{ n: number }>(
      "select count(*)::int as n from mensajes_salida",
    );
    expect(salidas[0].n).toBe(0);
    expect(pedidos).toEqual([]);
  });

  it("CP-Q-17 · Un alumno con dos psicólogas", async () => {
    await alta(ELLA, "profesional1@ejemplo.com");
    await alta(OTRA, "profesional2@ejemplo.com");
    await asignar(SUYO, ELLA, "2026-12-01T12:00:00Z");
    await asignar(SUYO, OTRA, "2026-12-06T12:00:00Z");
    await guardarCheck(SUYO);
    await guardarPruebas(SUYO);
    await guardarNota(
      NOTA_ELLA,
      SUYO,
      ELLA,
      SESION_ELLA,
      TEXTO_ELLA,
      "2026-12-10T12:00:00Z",
    );
    await guardarNota(
      NOTA_OTRA,
      SUYO,
      OTRA,
      SESION_OTRA,
      TEXTO_OTRA,
      "2026-12-11T12:00:00Z",
    );

    const deElla = await ella().pedir("GET", `/api/carpeta/${SUYO}`);
    const deOtra = await otra().pedir("GET", `/api/carpeta/${SUYO}`);

    expect(deElla.estado).toBe(200);
    expect(deOtra.estado).toBe(200);
    expect(deElla.cuerpo.nombre).toBe("Builder Ejemplo");
    expect(deOtra.cuerpo.nombre).toBe("Builder Ejemplo");
    expect(deElla.cuerpo.compartida).toBe(true);
    expect(deOtra.cuerpo.compartida).toBe(true);
    expect(deElla.cuerpo.check).toEqual(deOtra.cuerpo.check);
    expect(deElla.cuerpo.check).toEqual({
      estado: "completado",
      completadoEn: "2026-12-02T12:00:00.000Z",
      resultado: { runtime: 8, api: 8, merge: 8, firewall: 3, fork: 8 },
    });
    expect(deElla.cuerpo.pruebas).toEqual(deOtra.cuerpo.pruebas);
    expect(deElla.cuerpo.pruebas).toEqual([
      {
        prueba: "bessi",
        estado: "completado",
        completadaEn: "2026-12-03T12:00:00.000Z",
      },
      {
        prueba: "bigfive",
        estado: "completado",
        completadaEn: "2026-12-04T12:00:00.000Z",
      },
    ]);
    expect(deElla.cuerpo.notas.map((nota: { texto: string }) => nota.texto)).toEqual([
      TEXTO_ELLA,
    ]);
    expect(deOtra.cuerpo.notas.map((nota: { texto: string }) => nota.texto)).toEqual([
      TEXTO_OTRA,
    ]);
    expect(JSON.stringify(deElla.cuerpo)).not.toContain(TEXTO_OTRA);
    expect(JSON.stringify(deOtra.cuerpo)).not.toContain(TEXTO_ELLA);
    expect(pedidos).toEqual([
      { profesionalId: ELLA, codigos: [SUYO] },
      { profesionalId: OTRA, codigos: [SUYO] },
    ]);

    const salidas = await db.consultar<{
      datos: { profesional_id: string; codigo: string; accion: string };
    }>("select datos from mensajes_salida where tipo = 'acceso' order by id");
    expect(salidas.map((fila) => fila.datos.profesional_id).sort()).toEqual(
      [ELLA, OTRA].sort(),
    );
    expect(
      salidas.every(
        (fila) =>
          fila.datos.codigo === SUYO && fila.datos.accion === "abrir_carpeta",
      ),
    ).toBe(true);
    expect(JSON.stringify(salidas)).not.toContain(TEXTO_ELLA);
    expect(JSON.stringify(salidas)).not.toContain(TEXTO_OTRA);
  });

  it("la lista solo nombra a quienes reservaron con ella", async () => {
    await alta(ELLA, "profesional1@ejemplo.com");
    await alta(OTRA, "profesional2@ejemplo.com");
    await asignar(SUYO, ELLA, "2026-12-01T12:00:00Z");
    await asignar(AJENO, OTRA, "2026-12-02T12:00:00Z");
    await db.consultar(
      `insert into pruebas (codigo, prueba, estado) values ($1, 'bessi', 'pendiente')`,
      [SUYO],
    );

    const lista = await ella().pedir("GET", "/api/builders");

    expect(lista.estado).toBe(200);
    expect(lista.cuerpo.builders).toEqual([
      {
        codigo: SUYO,
        nombre: "Builder Ejemplo",
        pruebas: "pendientes",
      },
    ]);
    expect(JSON.stringify(lista.cuerpo)).not.toContain(AJENO);
    expect(JSON.stringify(lista.cuerpo)).not.toContain("Builder Ejemplo 4");
  });

  it("si falla el registro de acceso, la carpeta no se entrega", async () => {
    await alta(ELLA, "profesional1@ejemplo.com");
    await asignar(SUYO, ELLA, "2026-12-01T12:00:00Z");
    await guardarNota(
      NOTA_ELLA,
      SUYO,
      ELLA,
      SESION_ELLA,
      TEXTO_ELLA,
      "2026-12-10T12:00:00Z",
    );

    const bien = await ella().pedir("GET", `/api/carpeta/${SUYO}`);
    expect(bien.estado).toBe(200);
    expect(bien.cuerpo.notas.map((nota: { texto: string }) => nota.texto)).toEqual([
      TEXTO_ELLA,
    ]);

    await db.consultar(`
      create function falla_registro_acceso() returns trigger
      language plpgsql as $$
      begin
        raise exception 'no se pudo registrar el acceso';
      end $$
    `);
    await db.consultar(`
      create trigger falla_registro_acceso
      before insert on mensajes_salida
      for each row execute function falla_registro_acceso()
    `);

    const mal = await ella().pedir("GET", `/api/carpeta/${SUYO}`);
    expect(mal.estado).toBe(500);
    expect(JSON.stringify(mal.cuerpo)).not.toContain(TEXTO_ELLA);
    expect(mal.cuerpo).not.toHaveProperty("notas");
    expect(mal.cuerpo).not.toHaveProperty("check");
    const salidas = await db.consultar<{ n: number }>(
      "select count(*)::int as n from mensajes_salida",
    );
    expect(salidas[0].n).toBe(1);
  });
});
