import { moduleProgress } from "../bookings";
import { useDatos } from "../datos/contexto";
import {
  ClaimCredential,
  CredentialList,
  CredentialLocked,
  CredentialView,
} from "../screens/Credential";
import { ModuloNoEncontrado } from "./comun";
import { type PropsPagina, useDestinos } from "./navegacion";

export default function PaginaCertificados({
  route,
  navigate,
}: PropsPagina<"credenciales" | "credencial" | "reclamar">) {
  const { catalogo, certificados, perfil, sesiones } = useDatos();
  const { aInicio, aModulo, aModulos } = useDestinos(navigate);
  const { emitidos } = certificados;
  const avanceDe = (id: string) => {
    const modulo = catalogo.buscar(id);
    const { released, total } = moduleProgress(sesiones.reservas, id, modulo);
    return { hechas: Math.min(released, total), total };
  };
  const emitidoDe = (id: string) =>
    emitidos.find((certificado) => certificado.moduloId === id) ?? null;

  if (route.name === "credenciales") {
    const empezados = new Set([
      ...sesiones.reservas.map((reserva) => reserva.moduleId),
      ...emitidos.map((certificado) => certificado.moduloId),
    ]);
    return (
      <CredentialList
        filas={catalogo.modulos
          .filter((modulo) => empezados.has(modulo.id))
          .map((modulo) => ({
            module: modulo,
            avance: avanceDe(modulo.id),
            certificado: emitidoDe(modulo.id),
          }))}
        onOpen={(modulo) => navigate({ name: "credencial", id: modulo.id })}
        onCatalog={aModulos}
      />
    );
  }

  const modulo = catalogo.buscar(route.id);
  if (!modulo) return <ModuloNoEncontrado onVolver={aInicio} />;

  // Un certificado creado se ve siempre, con el nombre que tenía al crearlo.
  const emitido = emitidoDe(modulo.id);
  if (emitido) {
    return (
      <CredentialView
        module={modulo}
        certificado={emitido}
        onExplore={aModulos}
      />
    );
  }

  const avance = avanceDe(modulo.id);
  if (avance.hechas < avance.total) {
    return (
      <CredentialLocked
        module={modulo}
        avance={avance}
        onModule={() => aModulo(modulo)}
      />
    );
  }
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
