import type { ReactNode } from "react";
import { CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";

export type TonoAviso = "info" | "ok" | "atencion" | "error";

const ICONOS = {
  info: Info,
  ok: CircleCheck,
  atencion: TriangleAlert,
  error: CircleAlert,
};

export function Aviso({
  tono = "info",
  accion,
  children,
}: {
  tono?: TonoAviso;
  /** Un botón o enlace, a la derecha. */
  accion?: ReactNode;
  children: ReactNode;
}) {
  const Icono = ICONOS[tono];
  return (
    <div
      className={`ui-aviso ui-aviso--${tono}`}
      role={tono === "error" ? "alert" : "status"}
    >
      <Icono size={20} aria-hidden="true" />
      <div className="ui-aviso-texto">{children}</div>
      {accion}
    </div>
  );
}
