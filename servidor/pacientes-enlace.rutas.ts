import { validarMensaje } from "../compartido/contrato.ts";
import { ENCABEZADO_ID } from "../compartido/firma.ts";
import { listarAccesos } from "./accesos-pacientes.ts";
import { noValido, sinSesion } from "./comun/errores.ts";
import { ruta, type Ruta } from "./comun/rutas.ts";
import type { Contexto, Trabajo } from "./comun/tipos.ts";
import {
  comprobarFirmaDePacientes,
  entregarAPacientes,
  recibirDePacientes,
  RUTA_ENTRADA,
} from "./pacientes-enlace.ts";

function esLista(cuerpo: unknown) {
  return (
    typeof cuerpo === "object" &&
    cuerpo !== null &&
    !Array.isArray(cuerpo) &&
    (cuerpo as { tipo?: unknown }).tipo === "lista_accesos"
  );
}

/** El registro se lee con el mensaje firmado. No hay ruta para cambiarlo. */
async function responderLista(
  contexto: Contexto,
  peticion: { cabeceras: Headers; cuerpo: unknown },
) {
  const id = peticion.cabeceras.get(ENCABEZADO_ID);
  if (!id) throw sinSesion();
  const validado = validarMensaje("a_app", peticion.cuerpo);
  if (!validado.ok || validado.mensaje.tipo !== "lista_accesos") throw noValido();
  return listarAccesos(contexto.db, id, contexto.reloj(), validado.mensaje);
}

export const rutas: Ruta[] = [
  ruta(
    "POST",
    RUTA_ENTRADA,
    "sistema",
    (contexto, peticion) =>
      esLista(peticion.cuerpo)
        ? responderLista(contexto, peticion)
        : recibirDePacientes(contexto, peticion),
    (contexto, peticion) =>
      comprobarFirmaDePacientes(contexto.reloj(), peticion),
  ),
];

export const trabajos: Trabajo[] = [
  { nombre: "entregar-a-pacientes", ejecutar: entregarAPacientes },
];
