// Primer ingreso y perfil de la profesional: foto, datos y alta.
import { beforeEach, describe, expect, it } from "vitest";
import { crearEntorno, type Entorno } from "../pruebas/entorno.ts";
import { crearPersona, crearProfesional } from "../pruebas/semillas.ts";
import { archivosApagados, type Archivos } from "./comun/conectores.ts";
import type { Db } from "./comun/db.ts";
import type { Identidad } from "./comun/tipos.ts";
import type { Profesional } from "./comun/tablas.ts";

/** PNG de 1×1. El nombre del archivo no decide el tipo. */
const PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

const FOTO_MALA = "Ese archivo no sirve: no es una imagen o pesa demasiado. Elige otro. Lo demás que escribiste sigue aquí.";
const FOTO_NO_DISPONIBLE = "La foto no está disponible por ahora.";

const DATOS = {
  nombre: "Profesional 1",
  biografia: "Acompaño a builders en sesiones individuales.",
  idiomas: ["Español"],
  foto: { nombre: "foto.jpg", contenido: PNG },
};

let entorno: Entorno;
let db: Db;

beforeEach(async () => {
  entorno = await crearEntorno();
  db = entorno.contexto.db;
});

function identidadDe(profesional: Profesional): Identidad {
  return {
    id: profesional.persona_id!,
    correo: profesional.correo,
    rol: "profesional",
    profesionalId: profesional.id,
  };
}

async function invitada() {
  const profesional = await crearProfesional(db, {
    estado: "invitada",
    nombre: null,
    biografia: null,
    foto: null,
    zona: null,
    sala_meet: null,
    activa_en: null,
  });
  return { profesional, quien: entorno.como(identidadDe(profesional)) };
}

async function fila(id: string) {
  const [actual] = await db.consultar<{
    estado: string;
    nombre: string | null;
    biografia: string | null;
    idiomas: string[];
    foto: string | null;
    sala_meet: string | null;
    activa_en: Date | null;
  }>(
    `select estado, nombre, biografia, idiomas, foto, sala_meet, activa_en
     from profesionales where id = $1`,
    [id],
  );
  return actual;
}

describe("perfil de la profesional", () => {
  it("un archivo que no es imagen con extensión .jpg se rechaza", async () => {
    const { profesional, quien } = await invitada();
    const respuesta = await quien.pedir("PUT", "/api/profesional/perfil", {
      ...DATOS,
      foto: {
        nombre: "foto.jpg",
        contenido: Buffer.from("esto no es una imagen").toString("base64"),
      },
    });

    expect(respuesta.estado).toBe(422);
    expect(respuesta.cuerpo.error.mensaje).toBe(FOTO_MALA);
    expect(await fila(profesional.id)).toMatchObject({
      estado: "invitada",
      nombre: null,
      biografia: null,
      foto: null,
    });
  });

  it("reconoce la foto por su contenido aunque el nombre diga .jpg", async () => {
    const { profesional, quien } = await invitada();
    const respuesta = await quien.pedir("PUT", "/api/profesional/perfil", DATOS);

    expect(respuesta.estado).toBe(200);
    expect(respuesta.cuerpo).toMatchObject({
      estado: "activa",
      nombre: "Profesional 1",
      biografia: DATOS.biografia,
      idiomas: ["Español"],
      fotoEstado: "lista",
    });
    const guardada = await fila(profesional.id);
    expect(guardada.estado).toBe("activa");
    expect(guardada.foto).toBe(`profesionales/${profesional.id}/foto.png`);
    expect(guardada.activa_en).toBeInstanceOf(Date);
    expect(
      entorno.contexto.archivos.guardados.get(guardada.foto!)?.tipo,
    ).toBe("image/png");

    const [mensaje] = await db.consultar<{
      tipo: string;
      datos: { tipo: string; profesional: string };
    }>("select tipo, datos from mensajes_salida");
    expect(mensaje).toEqual({
      tipo: "profesional_activa",
      datos: { tipo: "profesional_activa", profesional: profesional.id },
    });

    const deNuevo = await quien.pedir("PUT", "/api/profesional/perfil", {
      ...DATOS,
      nombre: "Profesional Editada",
    });
    expect(deNuevo.estado).toBe(200);
    const [{ n }] = await db.consultar<{ n: number }>(
      "select count(*)::int as n from mensajes_salida",
    );
    expect(n).toBe(1);
    expect((await fila(profesional.id)).activa_en).toEqual(guardada.activa_en);
  });

  it("no puede editar el perfil de otra", async () => {
    const { profesional, quien } = await invitada();
    const otra = await crearProfesional(db, { nombre: "Profesional 2" });
    const respuesta = await quien.pedir("PUT", "/api/profesional/perfil", {
      ...DATOS,
      profesionalId: otra.id,
    });

    expect(respuesta.estado).toBe(200);
    expect(respuesta.cuerpo.nombre).toBe("Profesional 1");
    expect((await fila(otra.id)).nombre).toBe("Profesional 2");
    expect((await fila(profesional.id)).nombre).toBe("Profesional 1");

    const porRuta = await quien.pedir(
      "PUT",
      `/api/profesional/perfil/${otra.id}`,
      DATOS,
    );
    expect(porRuta.estado).toBe(404);
    expect((await fila(otra.id)).nombre).toBe("Profesional 2");

    const builder = await crearPersona(db);
    const ajena = await entorno
      .como({
        id: builder.id,
        correo: builder.correo ?? "builder@ejemplo.com",
        rol: "builder",
      })
      .pedir("PUT", "/api/profesional/perfil", DATOS);
    expect(ajena.estado).toBe(403);

    const vistaAjena = await entorno
      .como(identidadDe(otra))
      .pedir("GET", "/api/profesional/perfil");
    expect(vistaAjena.estado).toBe(200);
    expect(vistaAjena.cuerpo.nombre).toBe("Profesional 2");
  });

  it("la sala solo acepta direcciones de Meet y la biografía cabe en 400", async () => {
    const { profesional, quien } = await invitada();
    await quien.pedir("PUT", "/api/profesional/perfil", DATOS);

    const salaMala = await quien.pedir("PUT", "/api/profesional/perfil", {
      ...DATOS,
      salaMeet: "https://meet.ejemplo.com/sala-1",
    });
    expect(salaMala.estado).toBe(422);
    expect(salaMala.cuerpo.error.mensaje).toMatch(/meet\.google\.com/);
    expect((await fila(profesional.id)).sala_meet).toBeNull();

    const salaBuena = await quien.pedir("PUT", "/api/profesional/perfil", {
      ...DATOS,
      salaMeet: "https://meet.google.com/abc-defg-hij",
      zona: "America/Lima",
    });
    expect(salaBuena.estado).toBe(200);
    expect(salaBuena.cuerpo.salaMeet).toBe(
      "https://meet.google.com/abc-defg-hij",
    );
    expect(salaBuena.cuerpo.zona).toBe("America/Lima");

    const larga = await quien.pedir("PUT", "/api/profesional/perfil", {
      ...DATOS,
      biografia: "a".repeat(401),
    });
    expect(larga.estado).toBe(422);
    expect((await fila(profesional.id)).biografia).toBe(DATOS.biografia);
  });

  it("sin archivos configurados no dice que la foto se guardó", async () => {
    const { profesional, quien } = await invitada();
    // La vista que pide es la que debe quedar sin almacenamiento.
    (quien.contexto as { archivos: Archivos }).archivos = archivosApagados();

    const respuesta = await quien.pedir("PUT", "/api/profesional/perfil", DATOS);

    expect(respuesta.estado).toBe(503);
    expect(respuesta.cuerpo.error.mensaje).toBe(FOTO_NO_DISPONIBLE);
    expect(respuesta.cuerpo.error.mensaje).not.toMatch(/guard/i);
    expect(await fila(profesional.id)).toMatchObject({
      estado: "invitada",
      nombre: null,
      foto: null,
    });
    const [{ n }] = await db.consultar<{ n: number }>(
      "select count(*)::int as n from mensajes_salida",
    );
    expect(n).toBe(0);
  });
});
