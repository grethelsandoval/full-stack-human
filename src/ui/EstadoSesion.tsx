const ESTADOS = {
  disponible: ["○", "Disponible"],
  programada: ["●", "Programada"],
  iniciada: ["▶", "Iniciada"],
  confirmada: ["✓", "Confirmada"],
  "no-realizada": ["✕", "No realizada"],
  "sin-confirmar": ["✕", "Sin confirmar"],
} as const;

export type EstadoDeSesion = keyof typeof ESTADOS;

/** Los colores están en `ui.css`. El estado siempre lleva símbolo y texto. */
export function EstadoSesion({ estado }: { estado: EstadoDeSesion }) {
  const [simbolo, texto] = ESTADOS[estado];
  return (
    <span className={`ui-estado ui-estado--${estado}`}>
      <span aria-hidden="true">{simbolo}</span>
      <span>{texto}</span>
    </span>
  );
}
