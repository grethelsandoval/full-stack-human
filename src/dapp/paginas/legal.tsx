import { useContext, useState } from "react";
import { ContextoDatos } from "../datos/contexto";
import {
  cargarPrimerAcceso,
  VERSION_TERMINOS,
} from "../datos/cuenta";
import type { CopiaDeDatos } from "../datos/perfil";
import Legal from "../screens/Legal";
import { useWallet } from "../useWallet";
import type { PropsPagina } from "./navegacion";

const MESES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

/** «2026-12-17» → «17 de diciembre de 2026». null si no es una fecha. */
function fechaDeVersion(version: string) {
  const coincidencia = /^(\d{4})-(\d{2})-(\d{2})$/.exec(version);
  if (!coincidencia) return null;
  const mes = MESES[Number(coincidencia[2]) - 1];
  if (!mes) return null;
  return `${Number(coincidencia[3])} de ${mes} de ${coincidencia[1]}`;
}

function guardarCopia(copia: CopiaDeDatos) {
  const archivo = new Blob([JSON.stringify(copia, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(archivo);
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = "mis-datos-fsh.json";
  enlace.hidden = true;
  document.body.append(enlace);
  enlace.click();
  enlace.remove();
  URL.revokeObjectURL(url);
}

export default function PaginaLegal({
  route,
  navigate,
}: PropsPagina<"privacidad" | "terminos">) {
  const datos = useContext(ContextoDatos);
  const { address } = useWallet();
  const [copiaLista, setCopiaLista] = useState(false);
  const [errorCopia, setErrorCopia] = useState<string | null>(null);

  const nombre = datos?.cuenta.nombre ?? null;
  const guardado = address ? cargarPrimerAcceso(address) : null;
  const debeAceptar = Boolean(
    nombre && guardado && guardado.terminos.version !== VERSION_TERMINOS,
  );

  async function aceptar() {
    if (!datos || !nombre || !guardado) return;
    const profesion = datos.perfil.sobreTi.profesion.trim();
    await datos.cuenta.completarPrimerAcceso({
      nombre,
      profesion: profesion || guardado.profesion,
      edad: datos.perfil.sobreTi.edad ?? guardado.edad,
      versionTerminos: VERSION_TERMINOS,
    });
    navigate({ name: "inicio" });
  }

  async function copiar() {
    if (!datos) return;
    setErrorCopia(null);
    try {
      guardarCopia(await datos.perfil.descargar());
      setCopiaLista(true);
    } catch {
      setCopiaLista(false);
      setErrorCopia("No pudimos preparar tus datos. Inténtalo de nuevo.");
    }
  }

  return (
    <Legal
      documento={route.name}
      vigenteDesde={fechaDeVersion(VERSION_TERMINOS)}
      debeAceptar={debeAceptar}
      conCuenta={Boolean(nombre)}
      copiaLista={copiaLista}
      errorCopia={errorCopia}
      onDocumento={(documento) => navigate({ name: documento })}
      onVolver={() => navigate(nombre ? { name: "datos" } : { name: "inicio" })}
      onAceptar={aceptar}
      onCopia={datos ? copiar : null}
    />
  );
}
