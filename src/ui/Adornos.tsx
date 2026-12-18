function Nube({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 120 50">
      <path
        d="M20 44 Q4 44 6 32 Q8 22 22 24 Q26 8 46 10 Q60 0 74 12 Q92 8 96 24 Q114 24 112 36 Q110 44 98 44Z"
        fill="#fff"
        stroke="var(--ui-borde)"
        strokeWidth="1.5"
      />
    </svg>
  );
}

/**
 * Fondo de la pantalla: franja de capas, montañas y nubes o símbolos de código.
 * Va como primer hijo de un elemento con la clase `ui-marco`.
 *
 * Solo se mueven dos cosas, el máximo por pantalla: el camino punteado y una
 * nube o un símbolo. Con «reducir movimiento» no se mueve nada.
 */
export function Adornos({ tipo = "nubes" }: { tipo?: "nubes" | "simbolos" }) {
  return (
    <div className="ui-adornos" aria-hidden="true">
      <div className="ui-franja" />
      {tipo === "nubes" ? (
        <>
          <Nube className="ui-nube ui-nube--viaja" />
          <Nube className="ui-nube" />
        </>
      ) : (
        <>
          <span className="ui-simbolo ui-simbolo--sube">&lt;/&gt;</span>
          <span className="ui-simbolo">{"{ }"}</span>
          <span className="ui-simbolo">( )</span>
        </>
      )}
      <svg
        className="ui-montanas"
        viewBox="0 0 1000 120"
        preserveAspectRatio="none"
      >
        <path
          d="M0 120 L0 74 L110 40 L220 70 L350 24 L490 66 L610 36 L750 70 L870 42 L1000 64 L1000 120Z"
          fill="#f4e9d4"
        />
        <path
          d="M0 120 L0 96 L150 72 L300 94 L470 66 L640 96 L800 74 L1000 92 L1000 120Z"
          fill="#efe2c8"
        />
        <path
          className="ui-camino"
          d="M10 114 Q240 88 480 102 T990 86"
          fill="none"
          stroke="#c9b48a"
          strokeWidth="2.5"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </div>
  );
}
