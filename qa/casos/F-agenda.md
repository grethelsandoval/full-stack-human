# F · Agenda

Qué significa cada estado: [README](README.md).

## CP-F-01 · Dos builders y el mismo horario

- Estado: automático
- Resultado hoy: pasa, con cobertura parcial. En el servidor, de dos reservas a la vez solo una se consigue y la otra recibe otros horarios. En la versión local, el aviso y los 3 horarios cercanos. Que dos peticiones a la vez no reserven la misma hora lo garantiza la base de datos (R-P-01); la pantalla se prueba al conectarla
- Prueba: `servidor/reservas.test.ts`, `paginas/agendar.test.tsx`
- Prioridad: alta
- Sección del recorrido: 4. Elegir horario
- Relacionado: R-F-03, plan de QA sección 6
- Origen: plan de QA (doc. 13)

**Dado** dos builders viendo el mismo horario,
**cuando** ambos lo reservan a la vez,
**entonces** solo uno lo consigue y el otro recibe un aviso con otros horarios.

## CP-F-02 · Reprogramar con más de 24 h

- Estado: automático
- Resultado hoy: pasa
- Prueba: `flujo/agenda.test.tsx`
- Prioridad: alta
- Sección del recorrido: 4. Elegir horario
- Relacionado: RN-01
- Origen: plan de QA (doc. 13)

**Dado** una sesión a más de 24 h,
**cuando** la reprograma,
**entonces** el cambio es gratis y el pago pasa a la nueva fecha.

## CP-F-03 · Reprogramar con menos de 24 h

- Estado: automático
- Resultado hoy: pasa
- Prueba: `flujo/agenda.test.tsx`
- Prioridad: alta
- Sección del recorrido: 4. Elegir horario
- Relacionado: CP-F-08, CP-H-14. Reemplaza la propuesta RN-02
- Origen: plan de QA (doc. 13). Cambiado por decisión del 17/12/2026

**Dado** una sesión pagada a menos de 24 h y un alumno que no usó su oportunidad,
**cuando** la reprograma antes de que empiece,
**entonces** la app le avisa antes de confirmar que cuenta como su primera falta, y la cambia sin cobrarle de nuevo.

## CP-F-04 · Builder y psicóloga en países distintos

- Estado: automático
- Resultado hoy: pasa, con cobertura parcial. Probado el lado del builder. El de la psicóloga espera su panel (M)
- Prueba: `flujo/agenda.test.tsx`, `paginas/calendario.test.tsx`
- Prioridad: alta
- Sección del recorrido: 4. Elegir horario
- Relacionado: Tablero F
- Origen: plan de QA (doc. 13)

**Dado** un builder y una psicóloga en países distintos,
**cuando** agenda,
**entonces** cada uno ve la hora correcta en su zona.

## CP-F-05 · Agendar de la primera a la última sesión

- Estado: automático
- Resultado hoy: pasa
- Prueba: `flujo/agenda.test.tsx`
- Prioridad: alta
- Sección del recorrido: 4. Elegir horario
- Relacionado: CC-2
- Origen: nuevo, 15/12/2026

**Dado** un módulo de 5 sesiones,
**cuando** agenda la sesión 1, 2, 3, 4 o 5,
**entonces** ve el número correcto, no puede abrir otra hasta confirmar esa y no existe una sexta.

## CP-F-06 · Días y horas disponibles

- Estado: automático
- Resultado hoy: pasa. En la versión local, sin casillas guardadas, se ofrecen los horarios de siempre de lunes a viernes
- Prueba: `flujo/agenda.test.tsx`
- Prioridad: alta
- Sección del recorrido: 4. Elegir horario
- Relacionado: R-F-01
- Origen: nuevo, 15/12/2026

**Dado** el calendario,
**cuando** elige día y hora,
**entonces** solo hay días hábiles desde mañana y no continúa si falta el día o la hora.

## CP-F-07 · Ver el cambio de horario en otro dispositivo

- Estado: automático
- Resultado hoy: **falla (error conocido)**. Vuelve a aparecer el horario viejo: el cambio solo se guarda en el primer navegador. La versión local no comparte datos entre dispositivos; pasa cuando se conecte el servidor, con la preparación nueva (P1)
- Prueba: `flujo/agenda.test.tsx`
- Prioridad: alta
- Sección del recorrido: 4. Elegir horario
- Relacionado: R-H-06, R-P-01
- Origen: nuevo, 15/12/2026

**Dado** una sesión reprogramada,
**cuando** entra desde otro dispositivo,
**entonces** ve el horario nuevo.

## CP-F-08 · Segunda vez con menos de 24 h

- Estado: automático
- Resultado hoy: pasa
- Prueba: `flujo/agenda.test.tsx`
- Prioridad: alta
- Sección del recorrido: 4. Elegir horario
- Relacionado: CP-F-03, CP-H-15, CP-H-16
- Origen: nuevo, 15/12/2026. Cambiado por decisión del 17/12/2026

**Dado** una sesión a menos de 24 h y un alumno que ya usó su oportunidad,
**cuando** intenta reprogramar, incluso con la dirección directa,
**entonces** la app no lo permite y explica por qué. Todavía puede asistir a la hora prevista.

## CP-F-09 · Dos módulos a la misma hora

- Estado: automático
- Resultado hoy: pasa
- Prueba: `flujo/agenda.test.tsx`
- Prioridad: alta
- Sección del recorrido: 4. Elegir horario
- Relacionado: R-F-03
- Origen: decisión del 16/12/2026

**Dado** un alumno con una sesión agendada en un módulo,
**cuando** agenda o reprograma otro módulo para la misma hora,
**entonces** la app no lo permite; el mismo día a otra hora sí.

## CP-F-10 · Solo horarios disponibles

- Estado: automático
- Resultado hoy: pasa
- Prueba: `paginas/agendar.test.tsx`
- Prioridad: alta
- Sección del recorrido: 4. Elegir horario
- Relacionado: R-F-02, CP-M-20
- Origen: diseño de la psicóloga, 16/12/2026

**Dado** una psicóloga con algunas casillas en celeste,
**cuando** el alumno elige día y hora,
**entonces** solo puede elegir esas casillas, en su propia zona horaria.

## CP-F-11 · Duración de cada módulo

- Estado: automático
- Resultado hoy: pasa
- Prueba: `flujo/agenda.test.tsx`
- Prioridad: alta
- Sección del recorrido: 4. Elegir horario
- Relacionado: CP-M-08
- Origen: diseño de la psicóloga, 16/12/2026

**Dado** un módulo con sesiones de 60 min,
**cuando** el alumno agenda y entra a su sesión,
**entonces** ve la hora de fin correcta y la sala sigue abierta hasta el minuto 60.
