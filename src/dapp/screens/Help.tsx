import { useState } from "react";
import { BotonEnlace, Carita } from "../../ui";
import { enlaceWhatsapp, mensajeWhatsapp } from "../contacto";
import "../estilos/ayuda.css";

export interface TemaAyuda {
  titulo: string;
  respuesta: string;
  acceso: string;
  href: string;
  /** Texto que se agrega al mensaje de WhatsApp. */
  consulta: string;
}

/**
 * Ayuda (tablero K3): un tema, su respuesta y el acceso a la pantalla
 * que lo resuelve. WhatsApp solo si hay número.
 */
export default function Help({
  nombre,
  whatsapp,
  temas,
  onIr,
}: {
  nombre: string;
  whatsapp: string;
  temas: readonly TemaAyuda[];
  onIr: (href: string) => void;
}) {
  const [activo, setActivo] = useState(0);
  const tema = temas[activo] ?? temas[0];
  const enlace = tema
    ? enlaceWhatsapp(whatsapp, mensajeWhatsapp(nombre, tema.consulta))
    : null;

  return (
    <main className="fa-main fa-with-tabs fa-ayuda">
      <div className="fa-page">
        <header className="fa-ayuda-intro">
          <Carita emocion="escribe" ancho={130} />
          <div>
            <h1 className="fa-h1">Ayuda</h1>
            <h2 className="fa-h2">¿En qué te ayudamos?</h2>
            <p className="fa-ayuda-bajada">
              Elige un tema. Te mostramos la respuesta y, si la necesitas,
              escribimos el mensaje por ti.
            </p>
          </div>
        </header>

        <div className="fa-ayuda-cuerpo">
          <div className="fa-ayuda-temas" role="group" aria-label="Temas de ayuda">
            {temas.map((item, indice) => (
              <button
                key={item.titulo}
                type="button"
                className="fa-ayuda-tema"
                aria-pressed={indice === activo}
                aria-controls="fa-ayuda-respuesta"
                onClick={() => setActivo(indice)}
              >
                {item.titulo}
              </button>
            ))}
          </div>

          {tema && (
            <section
              id="fa-ayuda-respuesta"
              className="fa-ayuda-respuesta"
              aria-live="polite"
            >
              <h3 className="fa-h3">{tema.titulo}</h3>
              <p>{tema.respuesta}</p>
              <BotonEnlace
                variante="secundario"
                href={tema.href}
                onClick={(evento) => {
                  evento.preventDefault();
                  onIr(tema.href);
                }}
              >
                {tema.acceso}
              </BotonEnlace>
              {enlace && (
                <BotonEnlace
                  variante="ayuda"
                  href={enlace}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Escríbenos por WhatsApp
                </BotonEnlace>
              )}
            </section>
          )}
        </div>

        <p className="fa-ayuda-emergencia">
          Este canal no atiende emergencias. Si tú u otra persona está en
          peligro, llama al número de emergencias de tu país.
        </p>
      </div>
    </main>
  );
}
