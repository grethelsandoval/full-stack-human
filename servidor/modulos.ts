import type { Ruta } from "./comun/rutas.ts";
import type { Trabajo } from "./comun/tipos.ts";
import { rutasDeTrabajos } from "./trabajos.ts";
import * as acceso from "./acceso.rutas.ts";
import * as avisos from "./avisos.rutas.ts";
import * as casos from "./casos.rutas.ts";
import * as certificados from "./certificados.rutas.ts";
import * as cobros from "./cobros.rutas.ts";
import * as confirmacion from "./confirmacion.rutas.ts";
import * as datosPersonales from "./datos-personales.rutas.ts";
import * as disponibilidad from "./disponibilidad.rutas.ts";
import * as empresas from "./empresas.rutas.ts";
import * as fichaBuilder from "./ficha-builder.rutas.ts";
import * as fondosPrueba from "./fondos-prueba.rutas.ts";
import * as historial from "./historial.rutas.ts";
import * as metricas from "./metricas.rutas.ts";
import * as modulosProfesional from "./modulos-profesional.rutas.ts";
import * as modulosRevision from "./modulos-revision.rutas.ts";
import * as pacientesEnlace from "./pacientes-enlace.rutas.ts";
import * as pagos from "./pagos.rutas.ts";
import * as paseCheck from "./pase-check.rutas.ts";
import * as pasePacientes from "./pase-pacientes.rutas.ts";
import * as pendientes from "./pendientes.rutas.ts";
import * as perfilProfesional from "./perfil-profesional.rutas.ts";
import * as precios from "./precios.rutas.ts";
import * as profesionales from "./profesionales.rutas.ts";
import * as reservas from "./reservas.rutas.ts";
import * as sesionesProfesional from "./sesiones-profesional.rutas.ts";

/** Cada módulo aporta aquí sus rutas y sus tareas programadas. */
const modulos = [
  acceso,
  avisos,
  casos,
  certificados,
  cobros,
  confirmacion,
  datosPersonales,
  disponibilidad,
  empresas,
  fichaBuilder,
  fondosPrueba,
  historial,
  metricas,
  modulosProfesional,
  modulosRevision,
  pacientesEnlace,
  pagos,
  paseCheck,
  pasePacientes,
  pendientes,
  perfilProfesional,
  precios,
  profesionales,
  reservas,
  sesionesProfesional,
];

export const trabajos: Trabajo[] = modulos.flatMap((m) => m.trabajos);
export const rutas: Ruta[] = [
  ...modulos.flatMap((m) => m.rutas),
  ...rutasDeTrabajos(trabajos),
];
