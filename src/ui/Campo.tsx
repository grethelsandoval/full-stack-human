import { type ReactNode, useId } from "react";

export interface PropsDeControl {
  id: string;
  "aria-invalid"?: true;
  "aria-describedby"?: string;
}

/**
 * Etiqueta, ayuda y error unidos a un control:
 * `<Campo etiqueta="Nombre" error={error}>{(control) => <input {...control} />}</Campo>`.
 */
export function Campo({
  etiqueta,
  ayuda,
  error,
  children,
}: {
  etiqueta: ReactNode;
  ayuda?: ReactNode;
  error?: ReactNode;
  children: (control: PropsDeControl) => ReactNode;
}) {
  const id = useId();
  const idAyuda = `${id}-ayuda`;
  const idError = `${id}-error`;
  const descritoPor = [ayuda && idAyuda, error && idError].filter(Boolean);
  return (
    <div className="ui-campo">
      <label htmlFor={id}>{etiqueta}</label>
      {children({
        id,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": descritoPor.join(" ") || undefined,
      })}
      {ayuda && (
        <p id={idAyuda} className="ui-campo-ayuda">
          {ayuda}
        </p>
      )}
      {error && (
        <p id={idError} className="ui-campo-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
