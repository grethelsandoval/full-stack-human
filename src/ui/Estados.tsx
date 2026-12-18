import type { ReactNode } from "react";
import { Boton } from "./Boton";
import { Carita } from "./Carita.tsx";
import type { Emocion } from "./carita.ts";

/** Todavía no hay nada que mostrar: lo dice y ofrece el siguiente paso. */
export function Vacio({
  titulo,
  emocion = "calma",
  accion,
  children,
}: {
  titulo: string;
  emocion?: Emocion;
  accion?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="ui-vacio">
      <Carita emocion={emocion} />
      <div className="ui-vacio-texto">
        <h2>{titulo}</h2>
        {children && <p>{children}</p>}
        {accion}
      </div>
    </div>
  );
}

export function Cargando({ texto = "Cargando…" }: { texto?: string }) {
  return (
    <p className="ui-cargando" role="status">
      <span className="ui-giro" aria-hidden="true" />
      {texto}
    </p>
  );
}

export function ErrorConReintento({
  mensaje,
  onReintentar,
  reintentando = false,
}: {
  mensaje: ReactNode;
  onReintentar: () => void;
  reintentando?: boolean;
}) {
  return (
    <div className="ui-vacio">
      <Carita emocion="sin-conexion" />
      <div className="ui-vacio-texto">
        <p role="alert">{mensaje}</p>
        <Boton ocupado={reintentando} onClick={onReintentar}>
          Reintentar
        </Boton>
      </div>
    </div>
  );
}
