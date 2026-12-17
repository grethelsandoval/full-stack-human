/**
 * Sitio privado de pacientes. Cada prueba lleva el ID de su caso en qa/casos/.
 * Las pantallas están como `it.todo`; su prueba se escribe al empezar cada una.
 * El sitio y su base de datos van aparte de la app.
 */
import { describe, it } from "vitest";

describe("Pacientes 1. Acceso", () => {
  it.todo("CP-Q-01: entrar al sitio de pacientes");
  it.todo("CP-Q-02: quién no puede entrar");
  it.todo("CP-Q-03: solo sus alumnos");
  it.todo("CP-Q-04: pierde el acceso al darla de baja");
});

describe("Pacientes 2. Pruebas psicológicas", () => {
  it.todo("CP-Q-06: enlace vencido o ya usado");
  it.todo("CP-Q-08: el alumno recibe la devolución en sesión");
});

describe("Pacientes 3. Carpeta del paciente", () => {
  it.todo("CP-Q-09: carpeta del paciente");
  it.todo("CP-Q-10: escribir una nota");
  it.todo("CP-Q-11: corregir una nota");
  it.todo("CP-Q-17: un alumno con dos psicólogas");
});

describe("Pacientes 4. Protección de los datos", () => {
  // CP-Q-12 se prueba en pacientes/servidor/comun/esquema.test.ts.
  // CP-Q-13 se prueba en compartido/contrato.test.ts.
  it.todo("CP-Q-14: registro de accesos");
  it.todo("CP-Q-15: el sitio de pacientes no responde");
});
