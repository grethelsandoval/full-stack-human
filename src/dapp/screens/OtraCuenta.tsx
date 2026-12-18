import { useState } from "react";
import { Boton, BotonEnlace, Carita } from "../../ui";
import type { OtroRol } from "../datos/contexto";
import { Alert } from "../ui";
import "../estilos/acceso.css";

const PANEL = {
  administracion: { href: "/admin", texto: "Ir a administración" },
  profesional: { href: "/profesional", texto: "Ir a tu panel" },
} as const;

/** Entró una cuenta del equipo: se le muestra su panel y cómo cambiar de cuenta. */
export default function OtraCuenta({
  rol,
  correo,
  onSalir,
}: OtroRol & { onSalir: () => Promise<void> }) {
  const [estado, setEstado] = useState<"inicio" | "saliendo" | "fallo">(
    "inicio",
  );
  const panel = PANEL[rol];

  async function salir() {
    setEstado("saliendo");
    try {
      await onSalir();
    } catch {
      setEstado("fallo");
    }
  }

  return (
    <main className="fa-main fa-acceso">
      <div className="fa-acceso-aviso">
        <Carita emocion="saluda" ancho={200} />
        <div className="fa-acceso-texto">
          <h1 className="fa-acceso-titulo">Esta cuenta no es de builder</h1>
          <p className="fa-acceso-lead">
            Entraste con <strong>{correo}</strong>, que tiene su propio panel.
            Para usar la app como builder, entra con otra cuenta de Google.
          </p>
          {estado === "fallo" && (
            <Alert tone="error">
              No pudimos cerrar la sesión. Inténtalo otra vez.
            </Alert>
          )}
          <BotonEnlace href={panel.href}>{panel.texto}</BotonEnlace>
          <Boton
            variante="secundario"
            onClick={() => void salir()}
            ocupado={estado === "saliendo"}
          >
            Usar otra cuenta
          </Boton>
        </div>
      </div>
    </main>
  );
}
