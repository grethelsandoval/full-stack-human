export function Filtros<Valor extends string>({
  etiqueta,
  opciones,
  valor,
  onCambiar,
}: {
  /** Qué se filtra. La lee el lector de pantalla. */
  etiqueta: string;
  opciones: readonly { valor: Valor; texto: string }[];
  valor: Valor;
  onCambiar: (valor: Valor) => void;
}) {
  return (
    <div className="ui-filtros" role="group" aria-label={etiqueta}>
      {opciones.map((opcion) => (
        <button
          key={opcion.valor}
          type="button"
          aria-pressed={opcion.valor === valor}
          onClick={() => onCambiar(opcion.valor)}
        >
          {opcion.texto}
        </button>
      ))}
    </div>
  );
}
