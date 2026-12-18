// Contenido de la página principal. Textos del tablero O de `docs/prototipos/`.
// `?no-inline`: cada imagen se descarga aparte y solo cuando hace falta.
import presenta from "../docs/prototipos/imagenes-carita/8be14d14cae5a1a690e5192e242e708c.svg?no-inline";
import miedo from "../docs/prototipos/imagenes-carita/2702a3d1877506665bd839c56c7a70f7.svg?no-inline";
import enojada from "../docs/prototipos/imagenes-carita/199672cbc365d1c7c8e7221e5c54abca.svg?no-inline";
import triste from "../docs/prototipos/imagenes-carita/ae74b9a0b0ea646e981d38b9c1ef0539.svg?no-inline";
import agotada from "../docs/prototipos/imagenes-carita/d3725b5a68a0ed2379b860f4a6d32084.svg?no-inline";
import camina from "../docs/prototipos/imagenes-carita/d8c195666bcd8785afb2636fc973ec35.svg?no-inline";
import guia from "../docs/prototipos/imagenes-carita/965b85cfb9aa3505029a1b4240e89996.svg?no-inline";
import chocan from "../docs/prototipos/imagenes-carita/377544d4235f30e77f2d96034d85657b.svg?no-inline";
import cima from "../docs/prototipos/imagenes-carita/cae215cd6c6f4a3d243beca5475fb11f.svg?no-inline";
import acompanada from "../docs/prototipos/imagenes-carita/243786ac72f531289bf64c2c699775b1.svg?no-inline";
import calma from "../docs/prototipos/imagenes-carita/c6da9ed8196da426dd12f8e98c94005c.svg?no-inline";
import candado from "../docs/prototipos/imagenes-carita/90a2c4af35a803d8466da50255f867c5.svg?no-inline";
import celular from "../docs/prototipos/imagenes-carita/5be88232b59a87512fc3ab171e3c7e8b.svg?no-inline";
import equipo from "../docs/prototipos/imagenes-carita/18b6e51ceca61fdc69f87925eecab0c8.svg?no-inline";
import saluda from "../docs/prototipos/imagenes-carita/fe237e8e0f2b6d3cd310b69da80bcdf4.svg?no-inline";

export interface Imagen {
  src: string;
  alt: string;
  /** Medida original: reserva el espacio para que la página no salte al cargar. */
  width: number;
  height: number;
}

const imagen = (src: string, alt: string, width = 300): Imagen => ({
  src,
  alt,
  width,
  height: 300,
});

export const enlaces = {
  app: "/app",
  modulos: "/app#/modulos",
  ayuda: "/app#/ayuda",
  privacidad: "/app#/privacidad",
  terminos: "/app#/terminos",
};

export const secciones = [
  { texto: "Cómo funciona", href: "#camino" },
  { texto: "Módulos", href: "#modulos" },
  { texto: "Preguntas", href: "#preguntas" },
  { texto: "Para empresas", href: "#empresas" },
];

export const imagenes = {
  portada: imagen(
    presenta,
    "Carita, el personaje de Full Stack Human, presenta su código con confianza",
  ),
  acompanada: imagen(
    acompanada,
    "Carita y su guía caminan de la mano hacia la montaña",
    520,
  ),
  antes: imagen(enojada, "Antes: Carita enojada"),
  despues: imagen(calma, "Después: Carita respira con calma"),
  guia: imagen(guia, "Carita guía con audífonos"),
  candado: imagen(candado, "Carita cuida tu pago con un candado"),
  celular: imagen(celular, "Carita escribe desde su celular"),
  equipo: imagen(equipo, "Un equipo de tres Caritas celebrando", 420),
  saluda: imagen(saluda, "Carita saluda"),
};

export const situaciones = [
  {
    emocion: "Pánico",
    texto: "Un bug en producción y no sabes por dónde empezar.",
    imagen: imagen(miedo, "Carita con miedo, tapándose la boca"),
  },
  {
    emocion: "Enojo",
    texto: "Critican tu código y te lo tomas personal.",
    imagen: imagen(enojada, "Carita enojada, con fuego en la cabeza"),
  },
  {
    emocion: "Tristeza",
    texto: "Recibes feedback y te desanima toda la semana.",
    imagen: imagen(triste, "Carita triste, con lágrimas"),
  },
  {
    emocion: "Agotamiento",
    texto: "Llegas al viernes sin energía para nada más.",
    imagen: imagen(agotada, "Carita agotada, con un café y la batería baja"),
  },
];

export const pasos = [
  {
    etiqueta: "Paso 1. Empiezas",
    titulo: "Haz tu Human Stack Check",
    texto:
      "Son 10 preguntas y toma 1 minuto. Te muestra qué capa conviene entrenar primero.",
    imagen: imagen(camina, "Carita empieza a caminar con su mochila"),
  },
  {
    etiqueta: "Paso 2. Te conocen",
    titulo: "Elige tu módulo",
    texto:
      "Lo da quien lo diseñó. En la primera sesión respondes dos pruebas y arman tu plan.",
    imagen: imagen(guia, "La guía de Carita, con audífonos y su plan"),
  },
  {
    etiqueta: "Paso 3. Entrenas con compañía",
    titulo: "Sesiones individuales en vivo",
    texto: "Por Google Meet, siempre con quien diseñó tu módulo.",
    imagen: imagen(chocan, "Carita y su guía chocan las manos", 320),
  },
  {
    etiqueta: "Paso 4. Llegas a la cima",
    titulo: "Recibe tu certificado verificable",
    texto:
      "Lo obtienes al completar las sesiones de tu módulo. Cualquier empresa puede comprobarlo con un enlace.",
    imagen: imagen(cima, "Carita con capa y la bandera de la cima"),
  },
];

export const capas = [
  {
    nombre: "Runtime",
    dominio: "Autogestión",
    color: "#3CF0B4",
    texto:
      "Organizar tu tiempo, cumplir lo que te propones y terminar lo que empiezas.",
  },
  {
    nombre: "API",
    dominio: "Participación social",
    color: "#22C8EE",
    texto:
      "Expresar tus ideas con claridad, hablar en público y liderar conversaciones.",
  },
  {
    nombre: "Merge",
    dominio: "Cooperación",
    color: "#B8F23A",
    texto: "Trabajar en equipo, comprender a los demás y generar confianza.",
  },
  {
    nombre: "Firewall",
    dominio: "Resiliencia emocional",
    color: "#FF8A63",
    texto:
      "Manejar el estrés y el enojo, y confiar en ti incluso cuando algo sale mal.",
  },
  {
    nombre: "Fork",
    dominio: "Innovación",
    color: "#FFC857",
    texto: "Adaptarte a los cambios, aprender rápido y proponer ideas nuevas.",
  },
];

/** Los tres primeros módulos, según D-37. */
export const modulos = [
  {
    nombre: "Regulación de metas",
    capa: "Runtime",
    texto: "Ponerte metas claras y cumplirlas paso a paso.",
    sesiones: 5,
    minutos: 45,
  },
  {
    nombre: "Habilidad para el trabajo en equipo",
    capa: "Merge",
    texto: "Colaborar, sumar y generar confianza en tu equipo.",
    sesiones: 5,
    minutos: 45,
  },
  {
    nombre: "Manejo del enfado",
    capa: "Firewall",
    texto: "Reconocer tu enojo a tiempo y responder con calma.",
    sesiones: 5,
    minutos: 45,
  },
];

export const preguntas = [
  {
    pregunta: "¿Cuánto dura un módulo?",
    respuesta:
      "Cada módulo indica cuántas sesiones individuales tiene y cuánto dura cada una. Tú eliges las fechas según los horarios disponibles.",
  },
  {
    pregunta: "¿Puedo elegir a mi profesional?",
    respuesta:
      "Eliges el módulo. Te acompaña quien lo diseñó, en todas las sesiones. Verás su información antes de agendar.",
  },
  {
    pregunta: "¿Y si no puedo asistir?",
    respuesta:
      "Puedes cambiar la fecha gratis hasta 24 horas antes. Si faltas por primera vez, puedes reponer la sesión en 48 horas sin pagar de nuevo. Si falta tu profesional, eliges otra fecha sin costo.",
  },
  {
    // El tablero decía que cada sesión se paga por separado: valen D-55 y D-57.
    pregunta: "¿Cómo se protege mi pago?",
    respuesta:
      "Pagas por sesión o el módulo completo. El dinero queda retenido y la parte de cada sesión se libera cuando confirmas que se realizó, o a las 48 horas si no respondes ni reportas un problema.",
  },
  {
    pregunta: "¿Los módulos son terapia?",
    respuesta: "No. Cada módulo entrena una habilidad.",
  },
  {
    pregunta: "¿Quién ve mis respuestas?",
    respuesta:
      "Las pruebas las respondes durante tu primera sesión y las ve tu profesional. La app no guarda tus respuestas ni tus resultados.",
  },
  {
    pregunta: "¿Para qué sirve el certificado?",
    respuesta:
      "Muestra que completaste todas las sesiones de tu módulo. Puedes compartir el enlace y cualquier empresa puede comprobar que es auténtico.",
  },
];
