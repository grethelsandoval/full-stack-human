/**
 * Imágenes de Carita, por emoción. Cada una está en `public/carita/<emoción>.svg`.
 * Para usarlas: `<Carita emocion="saluda" />`.
 */
interface ImagenDeCarita {
  alt: string;
  /** Ancho ÷ alto. Si falta, la imagen es cuadrada. */
  proporcion?: number;
}

export const CARITAS = {
  certificado: { alt: "Carita feliz con su diploma" },
  "celebra-en-equipo": {
    alt: "Un equipo de tres Caritas celebrando",
    proporcion: 420 / 300,
  },
  enojada: { alt: "Carita enojada, con fuego en la cabeza" },
  acompanada: {
    alt: "Carita y su guía caminan de la mano hacia la montaña",
    proporcion: 520 / 300,
  },
  preocupada: { alt: "Carita preocupada, tapándose la boca" },
  "sin-conexion": { alt: "Carita con un cable desconectado" },
  "choca-las-manos": {
    alt: "Carita y su guía chocan las manos",
    proporcion: 320 / 300,
  },
  concentrada: { alt: "Carita concentrada con su laptop" },
  feliz: { alt: "Carita feliz con los brazos arriba" },
  espera: { alt: "Carita espera con un reloj" },
  escribe: { alt: "Carita escribe desde su celular" },
  carino: { alt: "Carita abraza un corazón" },
  avisa: { alt: "Carita avisa con una campana" },
  busca: { alt: "Carita busca con una lupa" },
  idea: { alt: "Carita señala una idea" },
  cuida: { alt: "Carita cuida con un candado" },
  guia: { alt: "Carita guía con audífonos" },
  calendario: { alt: "Carita muestra su calendario con la sesión marcada" },
  triste: { alt: "Carita triste, con lágrimas" },
  calma: { alt: "Carita en calma" },
  cima: { alt: "Carita con capa y la bandera de la cima" },
  agotada: { alt: "Carita agotada, con un café y la batería baja" },
  camina: { alt: "Carita empieza a caminar con su mochila" },
  saluda: { alt: "Carita saluda" },
} satisfies Record<string, ImagenDeCarita>;

export type Emocion = keyof typeof CARITAS;
