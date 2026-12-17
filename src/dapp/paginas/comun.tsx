import { Alert, TopBar } from "../ui";

export function NoEncontrado({
  texto,
  onVolver,
}: {
  texto: string;
  onVolver: () => void;
}) {
  return (
    <main className="fa-main">
      <TopBar onBack={onVolver} />
      <div className="fa-page">
        <Alert tone="error">{texto}</Alert>
      </div>
    </main>
  );
}

export function ModuloNoEncontrado({ onVolver }: { onVolver: () => void }) {
  return <NoEncontrado texto="Módulo no encontrado." onVolver={onVolver} />;
}

export function SesionNoEncontrada({ onVolver }: { onVolver: () => void }) {
  return (
    <NoEncontrado
      texto="Sesión no encontrada en este navegador."
      onVolver={onVolver}
    />
  );
}

/** Página mínima de una ruta que todavía no tiene pantalla. */
export function Pronto({
  titulo,
  onVolver,
}: {
  titulo: string;
  onVolver: () => void;
}) {
  return (
    <main className="fa-main">
      <TopBar onBack={onVolver} />
      <div className="fa-page">
        <h1 className="fa-h1">{titulo}</h1>
        <p className="fa-muted fa-mt-12">Disponible pronto.</p>
      </div>
    </main>
  );
}
