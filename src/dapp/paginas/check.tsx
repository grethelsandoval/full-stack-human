import { useDatos } from "../datos/contexto";
import { CheckIntro, CheckQuestions, CheckResultView } from "../screens/Check";
import { type PropsPagina, useDestinos } from "./navegacion";

export default function PaginaCheck({
  route,
  navigate,
}: PropsPagina<"check" | "check-preguntas" | "check-resultado">) {
  const { check } = useDatos();
  const { aInicio, aModulo, aModulos } = useDestinos(navigate);
  const empezar = () => navigate({ name: "check-preguntas" });

  if (route.name === "check-preguntas") {
    return (
      <CheckQuestions
        wallet={check.cuenta}
        onExit={() => navigate({ name: "check" })}
        onComplete={async (resultado) => {
          await check.guardar(resultado);
          navigate({ name: "check-resultado" });
        }}
      />
    );
  }
  if (route.name === "check-resultado") {
    return check.resultado ? (
      <CheckResultView
        result={check.resultado}
        onOpenModule={aModulo}
        onCatalog={aModulos}
      />
    ) : (
      <CheckIntro onStart={empezar} />
    );
  }
  return (
    <CheckIntro
      onStart={empezar}
      onSkip={async () => {
        if (!check.resultado) await check.posponer();
        aInicio();
      }}
    />
  );
}
