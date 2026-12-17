import { moduleProgress } from "../bookings";
import { useDatos } from "../datos/contexto";
import {
  ClaimCredential,
  CredentialList,
  CredentialView,
} from "../screens/Credential";
import { ModuloNoEncontrado, NoEncontrado } from "./comun";
import { type PropsPagina, useDestinos } from "./navegacion";

export default function PaginaCertificados({
  route,
  navigate,
}: PropsPagina<"credenciales" | "credencial" | "reclamar">) {
  const { catalogo, certificados, perfil, sesiones } = useDatos();
  const { aInicio, aModulo, aModulos } = useDestinos(navigate);
  const { emitidos } = certificados;
  const avanceDe = (id: string) => moduleProgress(sesiones.reservas, id);

  if (route.name === "credenciales") {
    return (
      <CredentialList
        items={emitidos.flatMap((claim) => {
          const module = catalogo.buscar(claim.moduleId);
          return module ? [{ claim, module }] : [];
        })}
        pending={catalogo.modulos.filter(
          (modulo) =>
            avanceDe(modulo.id).completed &&
            !emitidos.some((claim) => claim.moduleId === modulo.id),
        )}
        onOpen={(modulo) => navigate({ name: "credencial", id: modulo.id })}
        onCatalog={aModulos}
      />
    );
  }

  const modulo = catalogo.buscar(route.id);
  if (!modulo) return <ModuloNoEncontrado onVolver={aInicio} />;
  const avance = avanceDe(modulo.id);
  if (!avance.completed || !avance.lastReleased) {
    return (
      <NoEncontrado
        texto="Completa las sesiones del módulo para reclamar tu credencial."
        onVolver={() => aModulo(modulo)}
      />
    );
  }
  const emitido = emitidos.find((claim) => claim.moduleId === modulo.id);
  if (!emitido) {
    return (
      <ClaimCredential
        module={modulo}
        onClaim={async () => {
          await certificados.emitir(modulo.id, perfil.nombre);
          navigate({ name: "credencial", id: modulo.id });
        }}
      />
    );
  }
  return (
    <CredentialView
      module={modulo}
      claim={emitido}
      lastSession={avance.lastReleased}
      onExplore={aModulos}
    />
  );
}
