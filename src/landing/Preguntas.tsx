import { useState } from "react";
import { imagenes, preguntas } from "../data";
import { Figura } from "./Secciones";

export default function Preguntas() {
  const [abierta, setAbierta] = useState<number | null>(0);
  return (
    <section className="faq" id="preguntas">
      <div>
        <Figura imagen={imagenes.celular} />
        <h2 className="h2 m">Preguntas frecuentes</h2>
      </div>
      <div className="qs">
        {preguntas.map(({ pregunta, respuesta }, i) => {
          const visible = abierta === i;
          return (
            <div key={pregunta} className="q">
              <h3>
                <button
                  type="button"
                  aria-expanded={visible}
                  aria-controls={`respuesta-${i}`}
                  onClick={() => setAbierta(visible ? null : i)}
                >
                  {pregunta}
                  <span className="sg" aria-hidden="true">
                    {visible ? "−" : "+"}
                  </span>
                </button>
              </h3>
              <p id={`respuesta-${i}`} hidden={!visible}>
                {respuesta}
              </p>
            </div>
          );
        })}
      </div>
    </section>
  );
}
