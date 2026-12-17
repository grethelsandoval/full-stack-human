import type { HTMLAttributes } from "react";

export function Tarjeta({
  destacada = false,
  suave = false,
  className = "",
  ...resto
}: HTMLAttributes<HTMLElement> & {
  /** La tarjeta principal de la pantalla: borde más marcado. */
  destacada?: boolean;
  /** Fondo crema claro, para lo secundario. */
  suave?: boolean;
}) {
  return (
    <section
      {...resto}
      className={`ui-tarjeta ${destacada ? "ui-tarjeta--destacada" : ""} ${suave ? "ui-tarjeta--suave" : ""} ${className}`}
    />
  );
}
