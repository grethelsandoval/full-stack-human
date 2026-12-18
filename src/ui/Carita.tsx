// Con extensión: en Windows, «./carita» y «./Carita» son el mismo nombre.
import { CARITAS, type Emocion } from "./carita.ts";

const ANCHO_MINIMO = 120;

export function Carita({
  emocion,
  ancho = 220,
  alt,
  decorativa = false,
  className = "",
}: {
  emocion: Emocion;
  /** En píxeles. Mínimo 120, salvo si es decorativa. */
  ancho?: number;
  /** Para contar qué hace en esta pantalla. Si falta, se usa el de la imagen. */
  alt?: string;
  /** Solo un adorno: el lector de pantalla la ignora. */
  decorativa?: boolean;
  className?: string;
}) {
  const imagen: { alt: string; proporcion?: number } = CARITAS[emocion];
  const width = decorativa ? ancho : Math.max(ANCHO_MINIMO, ancho);
  return (
    <img
      className={`ui-carita ${className}`}
      src={`/carita/${emocion}.svg`}
      alt={decorativa ? "" : (alt ?? imagen.alt)}
      width={width}
      height={Math.round(width / (imagen.proporcion ?? 1))}
    />
  );
}
