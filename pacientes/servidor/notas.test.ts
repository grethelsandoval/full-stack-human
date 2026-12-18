import { afterEach, describe, expect, it, vi } from "vitest";
import { crearEntorno, profesional, type Entorno } from "../pruebas/entorno.ts";
import { SEMILLAS, sembrar } from "../pruebas/semillas.ts";
import { leerCheck } from "./check.ts";

const P1 = profesional(SEMILLAS.profesionalId, "profesional1@ejemplo.com");
const P2 = profesional(SEMILLAS.otraProfesionalId, "profesional2@ejemplo.com");
const TEXTO = "Primera nota de prueba.";
const SECRETO = "Texto que no debe salir del cuaderno.";

async function soloProfesionales(): Promise<Entorno> {
  const entorno = await crearEntorno({ identidad: P1 });
  await entorno.contexto.db.consultar(
    `insert into profesionales (id, correo, estado) values
       ($1, 'profesional1@ejemplo.com', 'activa'),
       ($2, 'profesional2@ejemplo.com', 'activa')`,
    [SEMILLAS.profesionalId, SEMILLAS.otraProfesionalId],
  );
  await entorno.contexto.db.consultar(
    `insert into asignaciones (codigo, profesional_id, desde)
     values ($1, $2, '2026-12-01T12:00:00Z'),
            ($1, $3, '2026-12-01T12:00:00Z')`,
    [SEMILLAS.codigo, SEMILLAS.profesionalId, SEMILLAS.otraProfesionalId],
  );
  return entorno;
}

async function conDosProfesionales(): Promise<Entorno> {
  const entorno = await crearEntorno({ identidad: P1 });
  await sembrar(entorno.contexto.db);
  await entorno.contexto.db.consultar(
    `insert into asignaciones (codigo, profesional_id, desde)
     values ($1, $2, '2026-12-01T12:00:00Z')`,
    [SEMILLAS.codigo, SEMILLAS.otraProfesionalId],
  );
  await entorno.contexto.db.consultar(
    `insert into pruebas (codigo, prueba, estado) values ($1, 'bigfive', 'pendiente')`,
    [SEMILLAS.codigo],
  );
  return entorno;
}

describe("notas de la profesional", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("CP-Q-17 · Un alumno con dos psicólogas", async () => {
    const entorno = await conDosProfesionales();
    const suyas = await entorno.pedir(
      "GET",
      `/api/carpetas/${SEMILLAS.codigo}/notas`,
    );
    const ajenas = await entorno
      .como(P2)
      .pedir("GET", `/api/carpetas/${SEMILLAS.codigo}/notas`);
    const porId = await entorno
      .como(P2)
      .pedir("GET", `/api/notas/${SEMILLAS.notaId}`);
    const correccion = await entorno.como(P2).pedir(
      "POST",
      `/api/notas/${SEMILLAS.notaId}`,
      { texto: "No es su nota.", numero: 1 },
    );

    expect(suyas.estado).toBe(200);
    expect(suyas.cuerpo.notas).toEqual([
      expect.objectContaining({
        id: SEMILLAS.notaId,
        sesion_id: SEMILLAS.sesionId,
        autora: "profesional1@ejemplo.com",
        texto: TEXTO,
        anterior: null,
        numero: 1,
        creada_en: "2026-12-17T12:00:00.000Z",
        corregida_en: null,
      }),
    ]);
    expect(ajenas.estado).toBe(200);
    expect(ajenas.cuerpo.notas).toEqual([]);
    expect(JSON.stringify(ajenas.cuerpo)).not.toContain(TEXTO);
    expect(porId.estado).toBe(404);
    expect(porId.cuerpo.error.codigo).toBe("no_encontrado");
    expect(JSON.stringify(porId.cuerpo)).not.toContain(TEXTO);
    expect(correccion.estado).toBe(404);
    expect(JSON.stringify(correccion.cuerpo)).not.toContain("No es su nota.");
    expect(JSON.stringify(correccion.cuerpo)).not.toContain(TEXTO);

    const versiones = await entorno.contexto.db.consultar<{ texto: string }>(
      "select texto from versiones_nota where nota_id = $1",
      [SEMILLAS.notaId],
    );
    expect(versiones.map((fila) => fila.texto)).toEqual([TEXTO]);

    // El check y las pruebas son del alumno: las dos los ven, y abrir las
    // notas no los esconde ni los borra.
    const check = await leerCheck(entorno.contexto, SEMILLAS.codigo);
    const otraVez = await leerCheck(entorno.como(P2).contexto, SEMILLAS.codigo);
    expect(check).not.toBeNull();
    expect(otraVez).toEqual(check);
    const pruebas = await entorno.contexto.db.consultar<{ prueba: string }>(
      "select prueba from pruebas where codigo = $1 order by prueba",
      [SEMILLAS.codigo],
    );
    expect(pruebas.map((fila) => fila.prueba)).toEqual(["bessi", "bigfive"]);
  });

  it("escribir y corregir registran el acceso sin el contenido", async () => {
    const entorno = await soloProfesionales();
    const líneas: string[] = [];
    vi.spyOn(console, "log").mockImplementation((...args) => {
      líneas.push(args.map(String).join(" "));
    });
    vi.spyOn(console, "error").mockImplementation((...args) => {
      líneas.push(args.map(String).join(" "));
    });
    vi.spyOn(console, "info").mockImplementation((...args) => {
      líneas.push(args.map(String).join(" "));
    });
    vi.spyOn(console, "warn").mockImplementation((...args) => {
      líneas.push(args.map(String).join(" "));
    });

    const creada = await entorno.pedir(
      "POST",
      `/api/carpetas/${SEMILLAS.codigo}/notas`,
      { sesion_id: SEMILLAS.sesionId, texto: SECRETO },
    );
    expect(creada.estado).toBe(200);
    entorno.avanzar(60_000);
    const corregida = await entorno.pedir(
      "POST",
      `/api/notas/${creada.cuerpo.nota.id}`,
      { texto: `${SECRETO} corregido`, numero: 1 },
    );
    expect(corregida.estado).toBe(200);

    const accesos = await entorno.contexto.db.consultar<{
      tipo: string;
      datos: { accion: string };
    }>("select tipo, datos from mensajes_salida order by id");
    expect(accesos).toEqual([
      {
        tipo: "acceso",
        datos: {
          profesional_id: SEMILLAS.profesionalId,
          codigo: SEMILLAS.codigo,
          accion: "escribir_nota",
          en: "2026-12-17T12:00:00.000Z",
        },
      },
      {
        tipo: "acceso",
        datos: {
          profesional_id: SEMILLAS.profesionalId,
          codigo: SEMILLAS.codigo,
          accion: "corregir_nota",
          en: "2026-12-17T12:01:00.000Z",
        },
      },
    ]);
    const volcado = JSON.stringify(accesos) + líneas.join("\n");
    expect(volcado).not.toContain(SECRETO);
  });

  it("si la nota cambió, no guarda y el error no lleva el texto", async () => {
    const entorno = await soloProfesionales();
    const creada = await entorno.pedir(
      "POST",
      `/api/carpetas/${SEMILLAS.codigo}/notas`,
      { sesion_id: SEMILLAS.sesionId, texto: "Versión uno." },
    );
    const id = creada.cuerpo.nota.id as string;
    expect(
      (
        await entorno.pedir("POST", `/api/notas/${id}`, {
          texto: "Versión dos.",
          numero: 1,
        })
      ).estado,
    ).toBe(200);
    expect(
      (
        await entorno.pedir("POST", `/api/notas/${id}`, {
          texto: "Versión tres.",
          numero: 2,
        })
      ).estado,
    ).toBe(200);

    const tarde = await entorno.pedir("POST", `/api/notas/${id}`, {
      texto: SECRETO,
      numero: 1,
    });
    expect(tarde.estado).toBe(409);
    expect(tarde.cuerpo.error.codigo).toBe("conflicto");
    expect(tarde.cuerpo.error.mensaje).toBe(
      "Esto cambió mientras lo veías. Actualiza e inténtalo otra vez.",
    );
    expect(JSON.stringify(tarde.cuerpo)).not.toContain(SECRETO);

    const lista = await entorno.pedir(
      "GET",
      `/api/carpetas/${SEMILLAS.codigo}/notas`,
    );
    expect(lista.cuerpo.notas[0]).toEqual(
      expect.objectContaining({
        texto: "Versión tres.",
        anterior: "Versión dos.",
        numero: 3,
      }),
    );
    expect(JSON.stringify(lista.cuerpo)).not.toContain("Versión uno.");
    expect(JSON.stringify(lista.cuerpo)).not.toContain(SECRETO);

    const guardadas = await entorno.contexto.db.consultar<{ texto: string }>(
      "select texto from versiones_nota where nota_id = $1 order by numero",
      [id],
    );
    expect(guardadas.map((fila) => fila.texto)).toEqual([
      "Versión uno.",
      "Versión dos.",
      "Versión tres.",
    ]);
  });
});
