/**
 * Horas, horarios que se pueden reservar y evento de calendario.
 * Todo se guarda en UTC; la zona entra como argumento, igual que la hora actual.
 */

const SEGUNDO_MS = 1000;
const MINUTO_MS = 60 * SEGUNDO_MS;
const DIA_MS = 24 * 60 * MINUTO_MS;
/** La profesional abre su calendario por casillas de una hora. */
const CASILLA_MS = 60 * MINUTO_MS;

export interface Intervalo {
  iniciaEn: Date;
  minutos: number;
}

export interface HoraLocal {
  /** «2026-10-06» */
  dia: string;
  /** «19:00» */
  hora: string;
  /** 1 es lunes y 7, domingo. */
  diaSemana: number;
}

/* ---------- zonas ---------- */

// Crear un formato es lento y se usa uno por casilla.
const formatos = new Map<string, Intl.DateTimeFormat>();

function formatoDe(zona: string) {
  let formato = formatos.get(zona);
  if (!formato) {
    formato = new Intl.DateTimeFormat("en-US", {
      timeZone: zona,
      calendar: "gregory",
      numberingSystem: "latn",
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    formatos.set(zona, formato);
  }
  return formato;
}

/** La hora local escrita como si fuera UTC. Sirve para hacer cuentas. */
function relojDe(fecha: Date, zona: string) {
  const partes = Object.fromEntries(
    formatoDe(zona)
      .formatToParts(fecha)
      .map(({ type, value }) => [type, Number(value)]),
  );
  return Date.UTC(
    partes.year,
    partes.month - 1,
    partes.day,
    partes.hour,
    partes.minute,
    partes.second,
  );
}

const diaDe = (reloj: number) => new Date(reloj).toISOString().slice(0, 10);

export function enZona(fecha: Date, zona: string): HoraLocal {
  const reloj = relojDe(fecha, zona);
  return {
    dia: diaDe(reloj),
    hora: new Date(reloj).toISOString().slice(11, 16),
    diaSemana: new Date(reloj).getUTCDay() || 7,
  };
}

/**
 * El momento en que es ese día y esa hora en una zona. En un cambio de hora, si
 * se repite toma la primera vez, y si no existe pasa a la hora siguiente.
 */
export function desdeZona(dia: string, hora: string, zona: string): Date {
  const reloj = Date.parse(`${dia}T${hora}:00.000Z`);
  const [antes, despues] = [reloj - DIA_MS, reloj + DIA_MS].map(
    (momento) => reloj - (relojDe(new Date(momento), zona) - momento),
  );
  const opciones = [Math.min(antes, despues), Math.max(antes, despues)];
  const exacta = opciones.find(
    (momento) => relojDe(new Date(momento), zona) === reloj,
  );
  return new Date(exacta ?? antes);
}

/** La semana que contiene la fecha, de lunes a domingo. `hasta` no se incluye. */
export function semana(fecha: Date, zona: string) {
  const { dia, diaSemana } = enZona(fecha, zona);
  const lunes = Date.parse(dia) - (diaSemana - 1) * DIA_MS;
  const inicioDelDia = (n: number) =>
    desdeZona(diaDe(lunes + n * DIA_MS), "00:00", zona);
  return {
    dias: Array.from({ length: 7 }, (_, n) => diaDe(lunes + n * DIA_MS)),
    desde: inicioDelDia(0),
    hasta: inicioDelDia(7),
  };
}

/* ---------- horarios ---------- */

const finDe = ({ iniciaEn, minutos }: Intervalo) =>
  iniciaEn.getTime() + minutos * MINUTO_MS;

/** Terminar justo cuando empieza la otra no es cruce. */
export function seCruzan(a: Intervalo, b: Intervalo) {
  return a.iniciaEn.getTime() < finDe(b) && b.iniciaEn.getTime() < finDe(a);
}

/**
 * Los horarios que un builder puede elegir, en orden: desde mañana y de lunes a
 * viernes en la zona de la profesional, con todas sus casillas abiertas.
 */
export function reservables({
  casillas,
  sesiones,
  ahora,
  zonaProfesional,
  minutos,
}: {
  /** Inicio de cada casilla abierta. */
  casillas: readonly Date[];
  /** Las que ocupan tiempo: de la profesional y del propio builder. */
  sesiones: readonly Intervalo[];
  ahora: Date;
  zonaProfesional: string;
  /** Duración de la sesión que se quiere reservar. */
  minutos: number;
}): Date[] {
  const hoy = enZona(ahora, zonaProfesional).dia;
  const abiertas = new Set(casillas.map((casilla) => casilla.getTime()));
  const cabe = (inicio: number) => {
    const fin = inicio + minutos * MINUTO_MS;
    for (let hora = inicio; hora < fin; hora += CASILLA_MS)
      if (!abiertas.has(hora)) return false;
    return true;
  };
  return [...abiertas]
    .sort((a, b) => a - b)
    .filter((inicio) => {
      const iniciaEn = new Date(inicio);
      const { dia, diaSemana } = enZona(iniciaEn, zonaProfesional);
      return (
        dia > hoy &&
        diaSemana <= 5 &&
        cabe(inicio) &&
        !sesiones.some((sesion) => seCruzan(sesion, { iniciaEn, minutos }))
      );
    })
    .map((inicio) => new Date(inicio));
}

/** Los más próximos al horario que ganó otra persona, del más cercano al más lejano. */
export function cercanos(horario: Date, libres: readonly Date[], cantidad = 3) {
  const distancia = (fecha: Date) =>
    Math.abs(fecha.getTime() - horario.getTime());
  return libres
    .filter((fecha) => distancia(fecha) > 0)
    .sort((a, b) => distancia(a) - distancia(b) || a.getTime() - b.getTime())
    .slice(0, cantidad);
}

/* ---------- evento de calendario ---------- */

/** Neutro: otras personas pueden ver su calendario. */
const TITULO = "Sesión en Full Stack Human";

/** Texto de un `.ics` (RFC 5545, sección 3.3.11). */
export function escaparTexto(texto: string) {
  return texto.replace(/[\\,;]/g, "\\$&").replace(/\r\n|\r|\n/g, "\\n");
}

/** Corta las líneas de más de 75 bytes, como pide el formato, sin partir letras. */
function plegar(linea: string) {
  const bytes = new TextEncoder();
  const partes = [""];
  let largo = 0;
  for (const letra of linea) {
    const suma = bytes.encode(letra).length;
    if (largo + suma > 75) {
      partes.push(" ");
      largo = 1;
    }
    partes[partes.length - 1] += letra;
    largo += suma;
  }
  return partes.join("\r\n");
}

/** «2026-10-06T23:00:00Z» */
const iso = (momento: number) =>
  new Date(momento).toISOString().replace(/\.\d{3}Z$/, "Z");
/** «20261006T230000Z» */
const compacta = (momento: number) => iso(momento).replace(/[-:]/g, "");

function direccion(base: string, datos: Record<string, string>) {
  const consulta = Object.entries(datos)
    .map(([clave, valor]) => `${clave}=${encodeURIComponent(valor)}`)
    .join("&");
  return `${base}?${consulta}`;
}

/**
 * Archivo `.ics` y enlaces para agregar una sesión a otro calendario. No dice el
 * módulo ni con quién es, y lleva a la app, no a la sala.
 */
export function evento(
  sesion: Intervalo & {
    id: string;
    /** Dirección de la sesión en la app. */
    enlace: string;
    ahora: Date;
  },
) {
  const inicio = sesion.iniciaEn.getTime();
  const fin = finDe(sesion);
  const descripcion = `Cuando sea la hora, entra desde la app:\n${sesion.enlace}`;
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Full Stack Human//App//ES",
    "BEGIN:VEVENT",
    `UID:${escaparTexto(sesion.id)}@fullstackhuman`,
    `DTSTAMP:${compacta(sesion.ahora.getTime())}`,
    `DTSTART:${compacta(inicio)}`,
    `DTEND:${compacta(fin)}`,
    `SUMMARY:${escaparTexto(TITULO)}`,
    `DESCRIPTION:${escaparTexto(descripcion)}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ]
    .map((linea) => `${plegar(linea)}\r\n`)
    .join("");
  return {
    ics,
    google: direccion("https://calendar.google.com/calendar/render", {
      action: "TEMPLATE",
      text: TITULO,
      dates: `${compacta(inicio)}/${compacta(fin)}`,
      details: descripcion,
    }),
    outlook: direccion("https://outlook.live.com/calendar/0/action/compose", {
      rru: "addevent",
      subject: TITULO,
      startdt: iso(inicio),
      enddt: iso(fin),
      body: descripcion,
    }),
  };
}
