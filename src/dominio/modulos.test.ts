import { describe, expect, it } from "vitest";
import { LAYER_ORDER } from "../dapp/catalog";
import {
  CambioNoPermitido,
  CAPAS,
  type Contenido,
  devolver,
  editar,
  enviar,
  type EstadoVersion,
  nuevaVersion,
  publicar,
  validar,
  type Version,
  versionDelBuilder,
  versionDelCatalogo,
} from "./modulos";

const COMPLETO: Contenido = {
  nombre: "Módulo de ejemplo",
  sesiones: 5,
  minutos: 45,
  capa: "merge",
  descripcion: "Descripción corta de ejemplo.",
  pautas: "Sesión 1. Autodiagnóstico",
};

const version = (
  numero: number,
  estado: EstadoVersion,
  cambios: Partial<Contenido> = {},
) => ({ id: `v${numero}`, numero, estado, ...COMPLETO, ...cambios });

describe("CP-M-08: crear un módulo", () => {
  it("con todos sus datos queda en revisión, y los alumnos lo ven al publicarse", () => {
    const enviada = enviar(version(1, "borrador"));
    expect(enviada).toEqual(version(1, "en_revision"));
    expect(versionDelCatalogo([enviada])).toBeNull();

    const publicada = publicar(enviada);
    expect(versionDelCatalogo([publicada])).toEqual(version(1, "publicada"));
  });

  it("guarda la capa que ella eligió, una de las cinco de la app", () => {
    expect([...CAPAS].sort()).toEqual([...LAYER_ORDER].sort());
    for (const capa of CAPAS)
      expect(publicar(enviar(version(1, "borrador", { capa }))).capa).toBe(
        capa,
      );
  });
});

describe("CP-M-09: módulo con datos no válidos", () => {
  it("completo no tiene errores", () => {
    expect(validar(COMPLETO)).toEqual({});
    expect(validar({ ...COMPLETO, sesiones: 1, minutos: 1 })).toEqual({});
  });

  it("vacío señala todos los campos", () => {
    const vacio: Contenido = {
      nombre: "",
      sesiones: null,
      minutos: null,
      capa: null,
      descripcion: "",
      pautas: "",
    };
    expect(validar(vacio)).toEqual({
      nombre: "Escribe el nombre.",
      sesiones: "Escribe 1 o más.",
      minutos: "Escribe 1 o más.",
      capa: "Elige una capa.",
      descripcion: "Escribe la descripción corta.",
      pautas: "Escribe las pautas.",
    });
  });

  it.each<[keyof Contenido, unknown]>([
    ["nombre", "   "],
    ["sesiones", 0],
    ["sesiones", -1],
    ["sesiones", 1.5],
    ["sesiones", NaN],
    ["minutos", 0],
    ["minutos", 30.5],
    ["minutos", Infinity],
    ["capa", "otra"],
    ["descripcion", " \n "],
    ["pautas", "\t"],
  ])("«%s» con %j señala solo ese campo y no se envía", (campo, valor) => {
    const borrador = { ...version(1, "borrador"), [campo]: valor } as Version;
    expect(Object.keys(validar(borrador))).toEqual([campo]);
    expect(() => enviar(borrador)).toThrow(CambioNoPermitido);
  });

  it("la descripción llega hasta 160 caracteres", () => {
    const con = (largo: number) =>
      validar({ ...COMPLETO, descripcion: "a".repeat(largo) });
    expect(con(160)).toEqual({});
    expect(con(161)).toEqual({ descripcion: "Usa 160 caracteres o menos." });
  });
});

describe("Estados de una versión", () => {
  it("devuelta conserva el comentario, se corrige y se envía otra vez", () => {
    const devuelta = devolver(version(1, "en_revision"), " Falta la sesión 2 ");
    expect(devuelta).toMatchObject({
      estado: "devuelta",
      comentario: "Falta la sesión 2",
    });
    const corregida = editar(devuelta, { pautas: "Sesión 1 y sesión 2" });
    expect(enviar(corregida)).toMatchObject({
      estado: "en_revision",
      pautas: "Sesión 1 y sesión 2",
    });
  });

  it("devolver exige un comentario", () => {
    expect(() => devolver(version(1, "en_revision"), "  ")).toThrow(
      CambioNoPermitido,
    );
  });

  const ACCIONES = {
    enviar,
    publicar,
    devolver: (v: Version) => devolver(v, "Corrige esto"),
    editar: (v: Version) => editar(v, { nombre: "Otro" }),
  };
  it.each<[EstadoVersion, (keyof typeof ACCIONES)[]]>([
    ["borrador", ["enviar", "editar"]],
    ["en_revision", ["publicar", "devolver"]],
    ["devuelta", ["enviar", "editar"]],
    ["publicada", []],
  ])("«%s» solo permite: %j", (estado, permitidas) => {
    const original = Object.freeze(version(1, estado));
    for (const nombre of Object.keys(ACCIONES) as (keyof typeof ACCIONES)[]) {
      const hacer = () => ACCIONES[nombre](original);
      if (permitidas.includes(nombre)) expect(hacer).not.toThrow();
      else expect(hacer, nombre).toThrow(CambioNoPermitido);
    }
    expect(original).toEqual(version(1, estado));
  });
});

describe("CP-M-10: crear una versión nueva del módulo", () => {
  it("copia la publicada con el número siguiente y la anterior sigue en el catálogo", () => {
    const v1 = Object.freeze(version(1, "publicada"));
    const borrador = nuevaVersion([v1]);
    expect(borrador).toEqual({ numero: 2, estado: "borrador", ...COMPLETO });

    const v2 = enviar({ id: "v2", ...editar(borrador, { sesiones: 8 }) });
    expect(v2).toMatchObject({ estado: "en_revision", sesiones: 8 });
    expect(v1).toEqual(version(1, "publicada"));
    expect(versionDelCatalogo([v1, v2])).toBe(v1);
  });

  it("parte de la última publicada, sin importar el orden", () => {
    const versiones = [
      version(2, "publicada", { minutos: 60 }),
      version(1, "publicada"),
    ];
    expect(nuevaVersion(versiones)).toMatchObject({ numero: 3, minutos: 60 });
  });

  it.each<EstadoVersion>(["borrador", "en_revision", "devuelta"])(
    "no abre otra si ya hay una «%s»",
    (estado) => {
      expect(() =>
        nuevaVersion([version(1, "publicada"), version(2, estado)]),
      ).toThrow(CambioNoPermitido);
    },
  );

  it("sin una versión publicada no hay qué copiar", () => {
    expect(() => nuevaVersion([])).toThrow(CambioNoPermitido);
  });
});

describe("CP-D-08: solo la última versión del módulo", () => {
  it("el catálogo ofrece la última publicada", () => {
    const versiones = [
      version(1, "publicada"),
      version(10, "publicada"),
      version(9, "publicada"),
      version(11, "en_revision"),
    ];
    expect(versionDelCatalogo(versiones)?.id).toBe("v10");
  });

  it("sin publicadas no ofrece ninguna", () => {
    expect(versionDelCatalogo([])).toBeNull();
    expect(
      versionDelCatalogo([version(1, "devuelta"), version(2, "borrador")]),
    ).toBeNull();
  });
});

describe("CP-M-11: los alumnos inscritos conservan su versión", () => {
  it("quien empezó con v1 sigue en v1 al publicarse v2", () => {
    const inscripcion = { versionId: "v1" };
    const v1 = version(1, "publicada");
    const v2 = version(2, "en_revision", { sesiones: 8, minutos: 60 });
    expect(versionDelCatalogo([v1, v2])).toBe(v1);

    const versiones = [v1, publicar(v2)];
    expect(versionDelCatalogo(versiones)?.id).toBe("v2");
    expect(versionDelBuilder(inscripcion, versiones)).toBe(v1);
    expect(versionDelBuilder(inscripcion, versiones)).toMatchObject({
      sesiones: 5,
      minutos: 45,
    });
  });

  it("si falta su versión, falla en vez de darle otra", () => {
    expect(() =>
      versionDelBuilder({ versionId: "v1" }, [version(2, "publicada")]),
    ).toThrow();
  });
});
