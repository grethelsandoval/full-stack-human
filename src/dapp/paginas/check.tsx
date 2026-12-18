import { useDatos } from "../datos/contexto";
import {
  CheckInProgress,
  CheckIntro,
  CheckQuestions,
  CheckResultView,
  CheckUnavailable,
} from "../screens/Check";
import { type PropsPagina, useDestinos } from "./navegacion";

export default function PaginaCheck({
  route,
  navigate,
}: PropsPagina<"check" | "check-preguntas" | "check-resultado">) {
  const { check } = useDatos();
  const { aInicio, aModulo, aModulos } = useDestinos(navigate);
  const empezar = () => navigate({ name: "check-preguntas" });
  /** Sale del check sin terminarlo: el panel no vuelve a pedirlo en esta visita. */
  const salir = (destino: () => void) => async () => {
    if (!check.resultado) await check.posponer();
    destino();
  };

  if (route.name === "check-resultado" && check.resultado) {
    return (
      <CheckResultView
        result={check.resultado}
        onOpenModule={aModulo}
        onCatalog={aModulos}
      />
    );
  }

  if (!check.disponible) {
    return (
      <CheckUnavailable onPanel={salir(aInicio)} onModules={salir(aModulos)} />
    );
  }

  if (route.name === "check-preguntas") {
    return (
      <CheckQuestions
        key={check.cuenta}
        wallet={check.cuenta}
        initial={check.borrador}
        onExit={() => navigate({ name: "check" })}
        onSkip={salir(aInicio)}
        onProgress={check.guardarBorrador}
        onComplete={async (resultado) => {
          try {
            await check.guardar(resultado);
          } catch {
            return; // la página pasa a «no disponible»
          }
          navigate({ name: "check-resultado" });
        }}
      />
    );
  }

  if (check.borrador && check.borrador.responses.length > 0) {
    return (
      <CheckInProgress
        answered={check.borrador.responses.length}
        onContinue={empezar}
        onRestart={async () => {
          await check.descartarBorrador();
          empezar();
        }}
      />
    );
  }

  return <CheckIntro onStart={empezar} onSkip={salir(aInicio)} />;
}
