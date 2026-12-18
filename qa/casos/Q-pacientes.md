# Q · Sitio de pacientes

Sitio privado para las psicólogas, con su propia base de datos. Qué significa cada estado: [README](README.md).

## CP-Q-01 · Entrar al sitio de pacientes

- Estado: automático
- Resultado hoy: pasa
- Prueba: `pacientes/servidor/acceso.test.ts`
- Prioridad: alta
- Sección del recorrido: Pacientes 1. Acceso
- Relacionado: CP-M-02
- Origen: propuesto para completar el sitio, 17/12/2026

**Dado** una psicóloga activa,
**cuando** entra con Google y pasa el segundo paso de verificación,
**entonces** ve la lista de sus alumnos. Sin el segundo paso no entra.

## CP-Q-02 · Quién no puede entrar

- Estado: automático
- Resultado hoy: pasa
- Prueba: `pacientes/servidor/acceso.test.ts`
- Prioridad: alta
- Sección del recorrido: Pacientes 1. Acceso
- Relacionado: CP-N-03, CP-N-22
- Origen: propuesto para completar el sitio, 17/12/2026

**Dado** un alumno, un administrador o una persona no registrada,
**cuando** abre la dirección del sitio,
**entonces** no entra y no ve ningún dato.

## CP-Q-03 · Solo sus alumnos

- Estado: automático
- Resultado hoy: pasa
- Prueba: `pacientes/servidor/carpeta.test.ts`
- Prioridad: alta
- Sección del recorrido: Pacientes 1. Acceso
- Relacionado: CP-M-35
- Origen: propuesto para completar el sitio, 17/12/2026

**Dado** un alumno que nunca reservó con ella,
**cuando** la psicóloga abre a mano la dirección de su carpeta,
**entonces** no ve ningún dato, ni siquiera que existe.

## CP-Q-04 · Pierde el acceso al darla de baja

- Estado: automático
- Resultado hoy: pasa
- Prueba: `pacientes/servidor/acceso.test.ts`
- Prioridad: alta
- Sección del recorrido: Pacientes 1. Acceso
- Relacionado: CP-N-06
- Origen: propuesto para completar el sitio, 17/12/2026

**Dado** una psicóloga con el sitio abierto,
**cuando** el administrador la da de baja,
**entonces** su sesión se cierra y ya no puede volver a entrar.

## CP-Q-05 · Responder el BESSI y el Big Five

- Estado: bloqueado
- Motivo: Falta la licencia comercial del BESSI, que está en gestión, y elegir la prueba Big Five
- Prioridad: alta
- Sección del recorrido: Pacientes 2. Pruebas psicológicas
- Relacionado: R-D-07, D-40
- Origen: pedido del equipo, 17/12/2026

**Dado** un alumno en su primera sesión,
**cuando** abre el enlace personal que le envía su psicóloga y responde,
**entonces** sus respuestas quedan en su carpeta del sitio de pacientes.

## CP-Q-06 · Enlace vencido o ya usado

- Estado: automático
- Resultado hoy: pasa. Un enlace vencido o ya usado no abre la prueba
- Prueba: `pacientes/servidor/enlaces.test.ts`
- Prioridad: alta
- Sección del recorrido: Pacientes 2. Pruebas psicológicas
- Relacionado: CP-Q-05
- Origen: propuesto para completar el sitio, 17/12/2026

**Dado** un enlace de prueba vencido o ya respondido,
**cuando** alguien lo abre,
**entonces** no muestra preguntas ni respuestas. Si venció, indica pedir uno nuevo a la psicóloga; si ya se respondió, indica que la psicóloga dará la devolución en las sesiones.

Cada prueba se responde una sola vez (aprobado el 17/12/2026). Con las dos pruebas completas no se crea otro enlace. Si falta una, el enlace pide solo esa.

## CP-Q-07 · Ver los resultados

- Estado: bloqueado
- Motivo: Falta la licencia comercial del BESSI, que está en gestión, y definir cómo se calculan los puntajes
- Prioridad: alta
- Sección del recorrido: Pacientes 2. Pruebas psicológicas
- Relacionado: CP-Q-05
- Origen: pedido del equipo, 17/12/2026

**Dado** un alumno que terminó las pruebas,
**cuando** su psicóloga abre su carpeta,
**entonces** ve sus respuestas, sus puntajes y su informe.

## CP-Q-08 · El alumno recibe la devolución en sesión

- Estado: automático
- Resultado hoy: pasa
- Prueba: `paginas/perfil.test.tsx`
- Prioridad: alta
- Sección del recorrido: Pacientes 2. Pruebas psicológicas
- Relacionado: CP-M-36, R-K-06
- Origen: decisión del equipo, 17/12/2026

**Dado** un alumno que terminó las pruebas,
**cuando** abre su perfil en la app,
**entonces** ve solo «Completado» y la fecha, y que su psicóloga le dará la devolución en las sesiones.

## CP-Q-09 · Carpeta del paciente

- Estado: automático
- Resultado hoy: pasa
- Prueba: `pacientes/src/paginas/carpeta.test.tsx`
- Prioridad: alta
- Sección del recorrido: Pacientes 3. Carpeta del paciente
- Relacionado: CP-B-07, CP-Q-07
- Origen: pedido del equipo, 17/12/2026

**Dado** una psicóloga con un alumno,
**cuando** abre su carpeta,
**entonces** ve en un solo lugar su Human Stack Check, sus pruebas y sus notas, de la más nueva a la más antigua.

## CP-Q-10 · Escribir una nota

- Estado: automático
- Resultado hoy: pasa
- Prueba: `pacientes/src/paginas/notas.test.tsx`
- Prioridad: alta
- Sección del recorrido: Pacientes 3. Carpeta del paciente
- Relacionado: CP-Q-09
- Origen: decisión del equipo, 17/12/2026

**Dado** la carpeta de un alumno,
**cuando** la psicóloga escribe una nota y la guarda,
**entonces** queda con su autora, la fecha y la sesión a la que corresponde.

## CP-Q-11 · Corregir una nota

- Estado: automático
- Resultado hoy: pasa
- Prueba: `pacientes/src/paginas/notas.test.tsx`
- Prioridad: alta
- Sección del recorrido: Pacientes 3. Carpeta del paciente
- Relacionado: CP-Q-10
- Origen: propuesto para completar el sitio, 17/12/2026

**Dado** una nota ya guardada,
**cuando** su autora la corrige,
**entonces** se ve la versión nueva y se conserva la anterior. Otra psicóloga no puede modificarla.

## CP-Q-12 · Solo información del paciente

- Estado: automático
- Resultado hoy: pasa
- Prueba: `pacientes/servidor/comun/esquema.test.ts`
- Prioridad: alta
- Sección del recorrido: Pacientes 4. Protección de los datos
- Relacionado: CP-M-36, D-35
- Origen: pedido del equipo, 17/12/2026

**Dado** la base de datos del sitio,
**cuando** se revisa qué guarda,
**entonces** contiene solo el código del alumno, sus respuestas, puntajes, informes y notas. No hay pagos, precios, agenda ni certificados.

## CP-Q-13 · Qué sabe la app de las pruebas

- Estado: automático
- Resultado hoy: pasa el contrato entre los dos sitios; el envío se prueba al construir la sincronización
- Prueba: `compartido/contrato.test.ts`
- Prioridad: alta
- Sección del recorrido: Pacientes 4. Protección de los datos
- Relacionado: CP-M-36, R-M-06
- Origen: propuesto para completar el sitio, 17/12/2026

**Dado** un alumno con pruebas y notas en su carpeta,
**cuando** la app consulta su estado,
**entonces** recibe solo «pendiente» o «completado» y la fecha, nunca el contenido.

## CP-Q-14 · Registro de accesos

- Estado: automático
- Resultado hoy: pasa. El registro dice quién, cuándo y qué carpeta, sin el contenido clínico
- Prueba: `servidor/accesos-pacientes.test.ts`
- Prioridad: alta
- Sección del recorrido: Pacientes 4. Protección de los datos
- Relacionado: R-P-05
- Origen: propuesto para completar el sitio, 17/12/2026

**Dado** una psicóloga que abre o cambia una carpeta,
**cuando** se revisa el registro,
**entonces** dice quién fue, cuándo y qué carpeta, sin contenido clínico. Se guarda fuera de la base de pacientes.

## CP-Q-15 · El sitio de pacientes no responde

- Estado: automático
- Resultado hoy: pasa. Con el guardado del check caído se avisa y siguen el panel, los módulos y las sesiones
- Prueba: `paginas/check.test.tsx`, `src/cliente/check.test.ts`
- Prioridad: media
- Sección del recorrido: Pacientes 4. Protección de los datos
- Relacionado: CP-B-07
- Origen: propuesto para completar el sitio, 17/12/2026

**Dado** que el sitio de pacientes no funciona,
**cuando** el alumno usa la app,
**entonces** puede entrar a su sesión y pagar con normalidad, y la app avisa que el check no está disponible por ahora.

## CP-Q-16 · Conservar y eliminar la carpeta

- Estado: bloqueado
- Motivo: Falta definir con asesoría legal cuánto tiempo se conservan las carpetas
- Prioridad: alta
- Sección del recorrido: Pacientes 4. Protección de los datos
- Relacionado: CP-K-01, Q-21
- Origen: propuesto para completar el sitio, 17/12/2026

**Dado** un alumno que pide eliminar sus datos,
**cuando** el equipo atiende el pedido,
**entonces** se aplica el plazo de conservación definido y él recibe una respuesta.

## CP-Q-17 · Un alumno con dos psicólogas

- Estado: automático
- Resultado hoy: pasa. Las dos ven las pruebas y ninguna ve las notas de la otra
- Prueba: `pacientes/servidor/notas.test.ts`
- Prioridad: alta
- Sección del recorrido: Pacientes 3. Carpeta del paciente
- Relacionado: CP-Q-03, CP-Q-09, CP-Q-10
- Origen: decisión del 17/12/2026

**Dado** un alumno que toma módulos con dos psicólogas,
**cuando** cada una abre su carpeta,
**entonces** las dos ven su Human Stack Check y sus pruebas, pero cada una ve solo sus propias notas.
