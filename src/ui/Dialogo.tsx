import {
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
} from "react";
import { X } from "lucide-react";

const ENFOCABLES =
  'a[href], button:not(:disabled), input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

/**
 * Ventana sobre la pantalla. Está abierta mientras esté dibujada:
 * `{abierto && <Dialogo titulo="…" onCerrar={…}>…</Dialogo>}`.
 */
export function Dialogo({
  titulo,
  onCerrar,
  children,
}: {
  titulo: string;
  onCerrar: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const tituloRef = useRef<HTMLHeadingElement>(null);
  const tituloId = useId();

  useEffect(() => {
    const dialogo = ref.current;
    const anterior = document.activeElement;
    const desplazamiento = document.body.style.overflow;
    dialogo?.showModal();
    tituloRef.current?.focus();
    document.body.style.overflow = "hidden";
    return () => {
      dialogo?.close();
      document.body.style.overflow = desplazamiento;
      if (anterior instanceof HTMLElement) anterior.focus();
    };
  }, []);

  function alPulsar(evento: KeyboardEvent<HTMLDialogElement>) {
    if (evento.key === "Escape" && !evento.nativeEvent.isComposing) {
      evento.preventDefault();
      evento.stopPropagation();
      onCerrar();
      return;
    }
    if (evento.key !== "Tab") return;
    const controles =
      evento.currentTarget.querySelectorAll<HTMLElement>(ENFOCABLES);
    const primero = controles[0];
    const ultimo = controles[controles.length - 1];
    const actual = document.activeElement;
    if (evento.shiftKey) {
      if (actual === primero || actual === tituloRef.current) {
        evento.preventDefault();
        ultimo.focus();
      }
    } else if (actual === ultimo) {
      evento.preventDefault();
      primero.focus();
    }
  }

  return (
    <dialog
      ref={ref}
      className="ui-dialogo"
      aria-labelledby={tituloId}
      onKeyDown={alPulsar}
      // El botón «atrás» del celular no pasa por el teclado.
      onCancel={(evento) => {
        if (evento.target !== evento.currentTarget) return;
        evento.preventDefault();
        onCerrar();
      }}
    >
      <button
        type="button"
        className="ui-dialogo-cerrar"
        aria-label="Cerrar"
        onClick={onCerrar}
      >
        <X size={22} aria-hidden="true" />
      </button>
      <h2 id={tituloId} ref={tituloRef} tabIndex={-1}>
        {titulo}
      </h2>
      {children}
    </dialog>
  );
}
