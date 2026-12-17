import { describe, expect, it } from "vitest";
import {
  cercanos,
  desdeZona,
  enZona,
  escaparTexto,
  evento,
  reservables,
  semana,
  seCruzan,
} from "./horarios";

const LA_PAZ = "America/La_Paz"; // UTC−4 todo el año
const MEXICO = "America/Mexico_City"; // UTC−6 todo el año
const MADRID = "Europe/Madrid"; // cambia de hora el 25/10/2026 a la 01:00 UTC
const TOKIO = "Asia/Tokyo"; // UTC+9
const SANTIAGO = "America/Santiago"; // cambia de hora a medianoche

const utc = (texto: string) => new Date(`${texto}:00.000Z`);
const sesion = (inicia: string, minutos = 45) => ({
  iniciaEn: utc(inicia),
  minutos,
});

describe("CP-F-04 y CP-M-18: cada quien ve la hora en su zona", () => {
  it("la misma sesión tiene la hora de cada país", () => {
    const inicia = utc("2026-10-06T23:00");
    expect(enZona(inicia, LA_PAZ)).toEqual({
      dia: "2026-10-06",
      hora: "19:00",
      diaSemana: 2,
    });
    expect(enZona(inicia, MEXICO).hora).toBe("17:00");
  });

  it("puede ser otro día en la otra zona", () => {
    const inicia = utc("2026-10-09T23:30");
    expect(enZona(inicia, LA_PAZ)).toMatchObject({
      dia: "2026-10-09",
      diaSemana: 5,
    });
    expect(enZona(inicia, TOKIO)).toEqual({
      dia: "2026-10-10",
      hora: "08:30",
      diaSemana: 6,
    });
  });

  it("medianoche es 00:00 y el domingo es el día 7", () => {
    expect(enZona(utc("2026-10-11T04:00"), LA_PAZ)).toEqual({
      dia: "2026-10-11",
      hora: "00:00",
      diaSemana: 7,
    });
  });

  it("sigue el cambio de hora: un segundo antes y al llegar", () => {
    expect(enZona(new Date("2026-10-25T00:59:59Z"), MADRID).hora).toBe("02:59");
    expect(enZona(new Date("2026-10-25T01:00:00Z"), MADRID).hora).toBe("02:00");
  });
});

describe("desdeZona", () => {
  it.each([
    ["2026-10-06", "19:00", LA_PAZ, "2026-10-06T23:00"],
    ["2026-10-10", "08:30", TOKIO, "2026-10-09T23:30"],
    ["2026-10-23", "10:00", MADRID, "2026-10-23T08:00"],
    ["2026-10-26", "10:00", MADRID, "2026-10-26T09:00"],
    // Se repite: se toma la primera vez.
    ["2026-10-25", "02:30", MADRID, "2026-10-25T00:30"],
    // No existe: pasa a la hora siguiente, las 03:30.
    ["2026-03-29", "02:30", MADRID, "2026-03-29T01:30"],
  ])("%s %s en %s", (dia, hora, zona, esperado) => {
    expect(desdeZona(dia, hora, zona)).toEqual(utc(esperado));
  });
});

describe("semana", () => {
  it.each(["2026-10-05T04:00", "2026-10-08T15:00", "2026-10-12T03:59"])(
    "va de lunes a domingo en la zona pedida: %s",
    (momento) => {
      expect(semana(utc(momento), LA_PAZ)).toEqual({
        dias: [
          "2026-10-05",
          "2026-10-06",
          "2026-10-07",
          "2026-10-08",
          "2026-10-09",
          "2026-10-10",
          "2026-10-11",
        ],
        desde: utc("2026-10-05T04:00"),
        hasta: utc("2026-10-12T04:00"),
      });
    },
  );

  it("CP-M-18: con cambio de hora dura una hora más y no pierde días", () => {
    const { dias, desde, hasta } = semana(utc("2026-10-22T12:00"), MADRID);
    expect([dias[0], dias[6]]).toEqual(["2026-10-19", "2026-10-25"]);
    expect(desde).toEqual(utc("2026-10-18T22:00"));
    expect(hasta).toEqual(utc("2026-10-25T23:00"));
  });

  it("cruza el fin de año", () => {
    const { dias } = semana(utc("2027-01-01T15:00"), LA_PAZ);
    expect([dias[0], dias[6]]).toEqual(["2026-12-28", "2027-01-03"]);
  });

  it("si la medianoche no existe, el día empieza a la 01:00", () => {
    // En Santiago, el domingo 6/9/2026 pasa de 00:00 a 01:00.
    const inicio = desdeZona("2026-09-06", "00:00", SANTIAGO);
    expect(enZona(inicio, SANTIAGO)).toMatchObject({
      dia: "2026-09-06",
      hora: "01:00",
    });
  });
});

describe("seCruzan", () => {
  const diez = sesion("2026-10-06T10:00", 60);

  it("60 minutos a las 10:00 se cruza con las 10:45 y no con las 11:00", () => {
    expect(seCruzan(diez, sesion("2026-10-06T10:45"))).toBe(true);
    expect(seCruzan(diez, sesion("2026-10-06T11:00"))).toBe(false);
    expect(seCruzan(sesion("2026-10-06T11:00"), diez)).toBe(false);
  });

  it("un segundo antes del final sí es cruce", () => {
    const casi = { iniciaEn: new Date("2026-10-06T10:59:59Z"), minutos: 45 };
    expect(seCruzan(diez, casi)).toBe(true);
    expect(seCruzan(casi, diez)).toBe(true);
  });

  it("también si una contiene a la otra o son iguales", () => {
    expect(seCruzan(diez, sesion("2026-10-06T10:15", 15))).toBe(true);
    expect(seCruzan(sesion("2026-10-06T10:15", 15), diez)).toBe(true);
    expect(seCruzan(diez, diez)).toBe(true);
  });
});

describe("CP-F-06, CP-F-09 y CP-F-10: horarios que se pueden reservar", () => {
  const ahora = utc("2026-10-01T15:00"); // jueves, 11:00 en La Paz
  const pedir = (cambios: Partial<Parameters<typeof reservables>[0]>) =>
    reservables({
      casillas: [],
      sesiones: [],
      ahora,
      zonaProfesional: LA_PAZ,
      minutos: 45,
      ...cambios,
    });

  it("CP-F-06: desde mañana, aunque hoy queden horas", () => {
    const casillas = [
      utc("2026-09-30T14:00"),
      utc("2026-10-01T14:00"),
      utc("2026-10-02T03:59"), // hoy 23:59
      utc("2026-10-02T04:00"), // mañana 00:00
      utc("2026-10-02T14:00"),
    ];
    expect(pedir({ casillas })).toEqual(casillas.slice(3));
  });

  it("CP-F-06: de lunes a viernes, según el día de la profesional", () => {
    const viernes = utc("2026-10-10T01:00"); // viernes 21:00 en La Paz
    const casillas = [
      viernes,
      utc("2026-10-10T14:00"), // sábado
      utc("2026-10-12T03:00"), // domingo 23:00, ya lunes en UTC
      utc("2026-10-12T14:00"), // lunes
    ];
    expect(pedir({ casillas })).toEqual([viernes, casillas[3]]);
  });

  it("CP-F-10: solo las casillas abiertas, en orden y sin repetir", () => {
    const temprano = utc("2026-10-06T13:00");
    const tarde = utc("2026-10-06T23:00");
    expect(pedir({})).toEqual([]);
    const libres = pedir({ casillas: [tarde, temprano, new Date(tarde)] });
    expect(libres).toEqual([temprano, tarde]);
    expect(libres.map((fecha) => enZona(fecha, MEXICO).hora)).toEqual([
      "07:00",
      "17:00",
    ]);
  });

  it("CP-F-09: no a la misma hora que otra sesión; el mismo día a otra hora, sí", () => {
    const casillas = [
      utc("2026-10-06T22:00"),
      utc("2026-10-06T23:00"),
      utc("2026-10-07T00:00"),
    ];
    const sesiones = [sesion("2026-10-06T23:00", 60)];
    expect(pedir({ casillas, sesiones })).toEqual([casillas[0], casillas[2]]);
  });

  it("una sesión larga necesita abiertas todas las casillas que ocupa", () => {
    const casillas = [
      utc("2026-10-06T14:00"),
      utc("2026-10-06T15:00"),
      utc("2026-10-06T17:00"),
    ];
    expect(pedir({ casillas, minutos: 60 })).toEqual(casillas);
    expect(pedir({ casillas, minutos: 61 })).toEqual([casillas[0]]);
  });
});

describe("cercanos", () => {
  const perdido = utc("2026-10-06T23:00");
  const a = utc("2026-10-06T21:00");
  const b = utc("2026-10-07T00:00");
  const c = utc("2026-10-07T01:00");
  const lejos = utc("2026-10-09T23:00");

  it("da los 3 más próximos, sin el que se perdió", () => {
    // `a` y `c` están a 2 h: primero el que ocurre antes.
    expect(cercanos(perdido, [lejos, c, perdido, b, a], 3)).toEqual([b, a, c]);
  });

  it("si hay menos, da los que haya", () => {
    expect(cercanos(perdido, [lejos], 3)).toEqual([lejos]);
    expect(cercanos(perdido, [], 3)).toEqual([]);
  });
});

describe("evento", () => {
  const datos = {
    id: "sesion-1",
    iniciaEn: utc("2026-10-06T23:30"),
    minutos: 60,
    enlace: "https://app.ejemplo.com/app#/sesion/1",
    ahora: utc("2026-10-01T15:00"),
  };
  const desplegar = (ics: string) => ics.replace(/\r\n /g, "");

  it("el .ics empieza y termina a la hora UTC correcta", () => {
    const { ics } = evento(datos);
    expect(ics).toContain("\r\nDTSTART:20261006T233000Z\r\n");
    expect(ics).toContain("\r\nDTEND:20261007T003000Z\r\n");
    expect(ics).toContain("\r\nDTSTAMP:20261001T150000Z\r\n");
    expect(ics).toMatch(/^BEGIN:VCALENDAR\r\n[\s\S]*\r\nEND:VCALENDAR\r\n$/);
  });

  it("título neutro y enlace a la app, nunca a la sala", () => {
    const conSala = {
      ...datos,
      modulo: "Manejo del enfado",
      sala: "https://meet.google.com/abc",
    };
    const { ics, google, outlook } = evento(conSala);
    expect(ics).toContain("SUMMARY:Sesión en Full Stack Human\r\n");
    expect(desplegar(ics)).toContain(datos.enlace);
    for (const texto of [desplegar(ics), google, outlook])
      expect(decodeURIComponent(texto)).not.toMatch(/meet\.google|enfado/);
  });

  it("Google y Outlook reciben la misma hora, título y enlace", () => {
    const google = new URL(evento(datos).google);
    expect(google.hostname).toBe("calendar.google.com");
    expect(google.searchParams.get("action")).toBe("TEMPLATE");
    expect(google.searchParams.get("dates")).toBe(
      "20261006T233000Z/20261007T003000Z",
    );
    expect(google.searchParams.get("text")).toBe("Sesión en Full Stack Human");
    expect(google.searchParams.get("details")).toContain(datos.enlace);

    const { outlook } = evento(datos);
    const { hostname, searchParams } = new URL(outlook);
    expect(hostname).toBe("outlook.live.com");
    expect(searchParams.get("startdt")).toBe("2026-10-06T23:30:00Z");
    expect(searchParams.get("enddt")).toBe("2026-10-07T00:30:00Z");
    expect(searchParams.get("subject")).toBe("Sesión en Full Stack Human");
    expect(searchParams.get("body")).toContain(datos.enlace);
    // Outlook muestra los «+» tal cual: los espacios van como %20.
    expect(outlook).not.toContain("+");
  });

  it("escapa comas, punto y coma, barras y saltos de línea", () => {
    expect(escaparTexto("a, b; c\\d\ne\r\nf")).toBe("a\\, b\\; c\\\\d\\ne\\nf");
    // La descripción tiene una coma y un salto de línea.
    const descripcion = desplegar(evento(datos).ics)
      .split("\r\n")
      .find((linea) => linea.startsWith("DESCRIPTION:"))!;
    expect(descripcion).toContain("\\n");
    expect(descripcion).not.toMatch(/(^|[^\\])[,;]/);
  });

  it("ninguna línea pasa de 75 bytes, sin cortar letras", () => {
    const enlace = `https://app.ejemplo.com/${"ñ".repeat(120)}`;
    const { ics } = evento({ ...datos, enlace });
    for (const linea of ics.split("\r\n"))
      expect(new TextEncoder().encode(linea).length).toBeLessThanOrEqual(75);
    expect(desplegar(ics)).toContain(enlace);
  });
});
