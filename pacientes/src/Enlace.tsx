import type { MouseEvent, ReactNode } from "react";
import type { Navegar } from "./rutas";

/** Enlace interno: funciona como enlace normal y cambia de página sin recargar. */
export function Enlace({
  a,
  navegar,
  children,
  actual = false,
  className,
}: {
  a: string;
  navegar: Navegar;
  children: ReactNode;
  actual?: boolean;
  className?: string;
}) {
  const alPulsar = (evento: MouseEvent<HTMLAnchorElement>) => {
    if (evento.metaKey || evento.ctrlKey || evento.shiftKey || evento.altKey) {
      return;
    }
    evento.preventDefault();
    navegar(a);
  };
  return (
    <a
      href={a}
      onClick={alPulsar}
      aria-current={actual ? "page" : undefined}
      className={className}
    >
      {children}
    </a>
  );
}
