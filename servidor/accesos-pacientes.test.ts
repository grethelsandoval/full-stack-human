import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { firmarPeticion } from "../compartido/firma.ts";
import { crearEntorno as crearEntornoPacientes } from "../pacientes/pruebas/entorno.ts";
import { crearEntorno, type Entorno } from "../pruebas/entorno.ts";
import {
  crearInscripcion,
  crearModuloPublicado,
  crearPersona,
  crearProfesional,
  crearSesion,
} from "../pruebas/semillas.ts";
import type { Db } from "./comun/db.ts";
import { rutas as rutasEnlace } from "./pacientes-enlace.rutas.ts";
import { rutas } from "./modulos.ts";

const AHORA = "2026-12-17T12:00:00.000Z";
const ABRIO = "2026-12-17T15:00:00.000Z";
const CAMBIO = "2026-12-17T18:00:00.000Z";
const CLAVE_PACIENTES = "clave-de-prueba-pacientes-a-app-0003";
const NOTA = "Texto clinico de ejemplo que no se guarda";
const POR_PAGINA = 20;

const CODIGO = "00000000-0000-4000-8000-0000000000b1";
const OTRO = "00000000-0000-4000-8000-0000000000b2";

beforeAll(() => {
  vi.stubEnv("FSH_FIRMA_APP_A_PACIENTES", "clave-de-prueba-app-a-pacientes-0001");
  vi.stubEnv("FSH_FIRMA_PACIENTES_A_APP", CLAVE_PACIENTES);
});
afterAll(() => {
  vi.unstubAllEnvs();
});

async function codigoDeError(promesa: Promise<unknown>) {
  try {
    await promesa;
  } catch (error) {
    return (error as { code?: string }).code;
  }
  throw new Error("Se esperaba que la base lo rechazara.");
}

async function post(app: Entorno, cuerpo: unknown, id: string = crypto.randomUUID()) {
  const texto = JSON.stringify(cuerpo);
  const encabezados = await firmarPeticion(
    { metodo: "POST", ruta: "/api/entrada", cuerpo: texto, id },
    CLAVE_PACIENTES,
    app.contexto.reloj().getTime(),
  );
  return app.pedir("POST", "/api/entrada", texto, encabezados);
}

async function carpeta(
  db: Db,
  profesionalId: string,
  codigo: string,
  nombre: string,
  cuando: Date,
) {
  const persona = await crearPersona(db, { codigo_paciente: codigo, nombre });
  const version = await crearModuloPublicado(db, profesionalId);
  const inscripcion = await crearInscripcion(db, persona.id, version.id);
  await crearSesion(db, inscripcion, profesionalId, { inicia_en: cuando });
  return persona;
}

describe("registro de accesos", () => {
  it("CP-Q-14 · Registro de accesos. Dado una psicóloga que abre o cambia una carpeta, cuando se revisa el registro, entonces dice quién fue, cuándo y qué carpeta, sin contenido clínico. Se guarda fuera de la base de pacientes", async () => {
    const app = await crearEntorno({ ahora: AHORA });
    const pacientes = await crearEntornoPacientes({ ahora: AHORA, rutas: [] });
    const profesional = await crearProfesional(app.contexto.db, {
      nombre: "Profesional 1",
    });
    await carpeta(
      app.contexto.db,
      profesional.id,
      CODIGO,
      "Builder Uno",
      new Date("2026-12-21T14:00:00.000Z"),
    );

    expect(
      (
        await post(app, {
          tipo: "acceso",
          profesional: profesional.id,
          codigo: CODIGO,
          accion: "cambiar",
          fecha: CAMBIO,
          nota: NOTA,
        })
      ).estado,
    ).toBe(422);
    expect((await post(app, {
      tipo: "acceso",
      profesional: profesional.id,
      codigo: CODIGO,
      accion: "abrir",
      fecha: ABRIO,
    })).estado).toBe(204);
    expect((await post(app, {
      tipo: "acceso",
      profesional: profesional.id,
      codigo: CODIGO,
      accion: "cambiar",
      fecha: CAMBIO,
    })).estado).toBe(204);

    const lista = await post(app, {
      tipo: "lista_accesos",
      profesional: profesional.id,
      desde: "",
      hasta: "",
      pagina: 1,
    });
    expect(lista.estado).toBe(200);
    expect(lista.cuerpo.accesos).toEqual([
      {
        quien: "Profesional 1",
        codigo: CODIGO,
        accion: "cambiar",
        fecha: CAMBIO,
      },
      {
        quien: "Profesional 1",
        codigo: CODIGO,
        accion: "abrir",
        fecha: ABRIO,
      },
    ]);
    for (const fila of lista.cuerpo.accesos) {
      expect(Object.keys(fila).sort()).toEqual(["accion", "codigo", "fecha", "quien"]);
      expect(JSON.stringify(fila)).not.toContain(NOTA);
    }

    const columnas = await app.contexto.db.consultar<{ columna: string }>(
      `select column_name as columna from information_schema.columns
        where table_schema = 'public' and table_name = 'accesos_pacientes'`,
    );
    expect(columnas.map((c) => c.columna).sort()).toEqual([
      "accion",
      "codigo_paciente",
      "en",
      "id",
      "profesional_id",
    ]);
    const guardado = JSON.stringify(
      await app.contexto.db.consultar("select * from accesos_pacientes"),
    );
    expect(guardado).not.toContain(NOTA);
    expect(guardado).not.toContain("nota");

    const tablasPacientes = await pacientes.contexto.db.consultar<{ tabla: string }>(
      `select table_name as tabla from information_schema.tables
        where table_schema = 'public' and table_type = 'BASE TABLE'`,
    );
    expect(tablasPacientes.map((t) => t.tabla)).not.toContain("accesos_pacientes");
    const textoPacientes = JSON.stringify(
      await pacientes.contexto.db.consultar(
        `select table_name as tabla, column_name as columna
           from information_schema.columns where table_schema = 'public'`,
      ),
    );
    expect(textoPacientes).not.toContain("accesos_pacientes");

    const [{ id }] = await app.contexto.db.consultar<{ id: string }>(
      "select id from accesos_pacientes limit 1",
    );
    expect(
      await codigoDeError(
        app.contexto.db.consultar(
          "update accesos_pacientes set accion = 'abrir' where id = $1",
          [id],
        ),
      ),
    ).toBe("P0001");
    expect(
      await codigoDeError(
        app.contexto.db.consultar("delete from accesos_pacientes where id = $1", [id]),
      ),
    ).toBe("P0001");
    expect(
      await codigoDeError(app.contexto.db.consultar("truncate accesos_pacientes")),
    ).toBe("P0001");

    await app.cerrar();
    await pacientes.cerrar();
  });

  it("cada profesional ve los accesos a las carpetas de sus builders, por fecha y de a una página", async () => {
    const app = await crearEntorno({ ahora: AHORA });
    const una = await crearProfesional(app.contexto.db, { nombre: "Profesional 1" });
    const otra = await crearProfesional(app.contexto.db, { nombre: "Profesional 2" });
    await carpeta(
      app.contexto.db,
      una.id,
      CODIGO,
      "Builder Uno",
      new Date("2026-12-21T14:00:00.000Z"),
    );
    await carpeta(
      app.contexto.db,
      otra.id,
      OTRO,
      "Builder Dos",
      new Date("2026-12-22T14:00:00.000Z"),
    );

    await post(app, {
      tipo: "acceso",
      profesional: una.id,
      codigo: CODIGO,
      accion: "abrir",
      fecha: "2026-12-16T23:59:59.999Z",
    });
    await post(app, {
      tipo: "acceso",
      profesional: una.id,
      codigo: CODIGO,
      accion: "cambiar",
      fecha: "2026-12-17T00:00:00.000Z",
    });
    await post(app, {
      tipo: "acceso",
      profesional: una.id,
      codigo: OTRO,
      accion: "abrir",
      fecha: "2026-12-17T12:00:00.000Z",
    });
    await post(app, {
      tipo: "acceso",
      profesional: otra.id,
      codigo: OTRO,
      accion: "cambiar",
      fecha: "2026-12-17T12:30:00.000Z",
    });

    const dia = await post(app, {
      tipo: "lista_accesos",
      profesional: una.id,
      desde: "2026-12-17T00:00:00.000Z",
      hasta: "2026-12-17T23:59:59.999Z",
      pagina: 1,
    });
    expect(dia.estado).toBe(200);
    expect(dia.cuerpo.accesos).toEqual([
      {
        quien: "Profesional 1",
        codigo: CODIGO,
        accion: "cambiar",
        fecha: "2026-12-17T00:00:00.000Z",
      },
    ]);
    expect(JSON.stringify(dia.cuerpo)).not.toContain(OTRO);

    const cruce = await post(app, {
      tipo: "lista_accesos",
      profesional: una.id,
      desde: "2026-12-18T00:00:00.000Z",
      hasta: "2026-12-17T00:00:00.000Z",
      pagina: 1,
    });
    expect(cruce.estado).toBe(422);

    for (let i = 0; i < POR_PAGINA + 1; i++) {
      await app.contexto.db.consultar(
        `insert into accesos_pacientes (profesional_id, codigo_paciente, accion, en)
         values ($1, $2, 'abrir', $3)`,
        [una.id, CODIGO, new Date(Date.parse("2026-12-01T00:00:00.000Z") + i * 1000)],
      );
    }
    const primera = await post(app, {
      tipo: "lista_accesos",
      profesional: una.id,
      desde: "2026-12-01T00:00:00.000Z",
      hasta: "2026-12-01T23:59:59.999Z",
      pagina: 1,
    });
    const segunda = await post(app, {
      tipo: "lista_accesos",
      profesional: una.id,
      desde: "2026-12-01T00:00:00.000Z",
      hasta: "2026-12-01T23:59:59.999Z",
      pagina: 2,
    });
    expect(primera.cuerpo.pagina).toBe(1);
    expect(primera.cuerpo.paginas).toBe(2);
    expect(primera.cuerpo.accesos).toHaveLength(POR_PAGINA);
    expect(segunda.cuerpo.accesos).toHaveLength(1);
    expect(primera.cuerpo.accesos.map((f: { fecha: string }) => f.fecha)).not.toContain(
      segunda.cuerpo.accesos[0].fecha,
    );
    const repetida = await post(
      app,
      {
        tipo: "lista_accesos",
        profesional: una.id,
        desde: "",
        hasta: "",
        pagina: 1,
      },
      "misma-peticion",
    );
    expect(repetida.estado).toBe(200);
    const otraVez = await post(
      app,
      {
        tipo: "lista_accesos",
        profesional: una.id,
        desde: "",
        hasta: "",
        pagina: 1,
      },
      "misma-peticion",
    );
    expect(otraVez.estado).toBe(401);

    await app.cerrar();
  });

  it("la app no ofrece ninguna ruta para editar o borrar el registro", async () => {
    expect(rutasEnlace.map((r) => `${r.metodo} ${r.patron}`)).toEqual(["POST /api/entrada"]);
    const deAccesos = rutas.filter((r) => r.patron.includes("acceso"));
    expect(deAccesos.some((r) => r.metodo === "PUT" || r.metodo === "PATCH" || r.metodo === "DELETE")).toBe(false);

    const app = await crearEntorno({ ahora: AHORA });
    for (const metodo of ["PUT", "PATCH", "DELETE"] as const) {
      expect((await app.pedir(metodo, "/api/accesos")).estado).toBe(404);
      expect((await app.pedir(metodo, "/api/entrada")).estado).toBe(404);
      expect((await app.pedir(metodo, `/api/accesos/${CODIGO}`)).estado).toBe(404);
    }
    await app.cerrar();
  });
});
