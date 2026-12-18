# B · Human Stack Check

Qué significa cada estado: [README](README.md).

## CP-B-01 · Recargar a la mitad

- Estado: automático
- Resultado hoy: pasa. Las respuestas se guardan en cada paso y al volver se ofrece «Continuar» o «Empezar de nuevo»
- Prueba: `flujo/check.test.tsx`
- Prioridad: media
- Sección del recorrido: 2. Cuestionario
- Relacionado: R-P-01, R-B-03
- Origen: plan de QA (doc. 13)

**Dado** el check a la mitad,
**cuando** recarga la página,
**entonces** sus respuestas siguen guardadas o se le avisa claramente.

## CP-B-02 · Resultado del check

- Estado: automático
- Resultado hoy: pasa. Muestra las 5 capas y el aviso nuevo; el texto sigue en consulta legal (Q-19)
- Prueba: `flujo/check.test.tsx`
- Prioridad: alta
- Sección del recorrido: 2. Cuestionario
- Relacionado: R-B-02, R-P-03
- Origen: plan de QA (doc. 13)

**Dado** el check completo,
**cuando** ve el resultado,
**entonces** aparecen las 5 capas con su nombre BESSI y el aviso nuevo del check.

## CP-B-03 · Responder las 10 preguntas

- Estado: automático
- Resultado hoy: pasa
- Prueba: `flujo/check.test.tsx`
- Prioridad: alta
- Sección del recorrido: 2. Cuestionario
- Relacionado: R-B-01
- Origen: nuevo, 15/12/2026

**Dado** una pregunta sin responder,
**cuando** intenta avanzar, o responde y vuelve atrás,
**entonces** no avanza sin responder y sus respuestas anteriores se conservan.

## CP-B-04 · Dejar el check para después

- Estado: automático
- Resultado hoy: pasa
- Prueba: `flujo/check.test.tsx`
- Prioridad: media
- Sección del recorrido: 2. Cuestionario
- Relacionado: R-B-01
- Origen: nuevo, 15/12/2026

**Dado** una persona nueva,
**cuando** elige «Hacerlo más tarde»,
**entonces** llega al panel y desde ahí puede retomarlo.

## CP-B-05 · Repetir el check

- Estado: automático
- Resultado hoy: pasa
- Prueba: `flujo/check.test.tsx`, `pacientes/servidor/check.test.ts`
- Prioridad: media
- Sección del recorrido: 2. Cuestionario
- Relacionado: R-B-05
- Origen: nuevo, 15/12/2026

**Dado** un check ya hecho,
**cuando** lo repite desde Perfil,
**entonces** el resultado nuevo reemplaza al anterior.

## CP-B-06 · Empate entre capas

- Estado: automático
- Resultado hoy: pasa
- Prueba: `flujo/check.test.tsx`
- Prioridad: media
- Sección del recorrido: 2. Cuestionario
- Relacionado: R-B-01
- Origen: nuevo, 15/12/2026

**Dado** dos capas con el puntaje más bajo,
**cuando** ve el resultado,
**entonces** se sugieren las dos.

## CP-B-07 · Dónde se guardan las respuestas

- Estado: automático
- Resultado hoy: pasa en el servidor. La pantalla del check aún guarda en el navegador hasta conectarla con `src/cliente/check.ts`
- Prueba: `pacientes/servidor/check.test.ts`
- Prioridad: alta
- Sección del recorrido: 2. Cuestionario
- Relacionado: CP-M-36
- Origen: decisión del 16/12/2026

**Dado** un alumno que responde el Human Stack Check,
**cuando** termina y ve su resultado,
**entonces** sus respuestas y su resultado se guardan en el sistema externo, no en la base de datos de la app.
