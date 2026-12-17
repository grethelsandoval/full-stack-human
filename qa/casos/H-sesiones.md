# H · Sesión y confirmación

Qué significa cada estado: [README](README.md).

## CP-H-01 · Doble confirmación

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: alta
- Sección del recorrido: Psicóloga 7. Estados de la sesión
- Relacionado: RN-05
- Origen: plan de QA (doc. 13)

**Dado** una sesión realizada,
**cuando** la psicóloga la marcó al inicio y después confirma el builder,
**entonces** el pago se libera.

## CP-H-02 · El builder no responde

- Estado: automático
- Resultado hoy: **falla (error conocido)**. La app dice «[PLAZO POR COMPLETAR]» y «entra en disputa». Aquí se prueba el aviso; liberar el pago a las 48 h necesita un servidor
- Prueba: `flujo/sesion.test.tsx`
- Prioridad: alta
- Sección del recorrido: 8. El builder confirma y se libera el pago
- Relacionado: RN-06
- Origen: plan de QA (doc. 13). Cambiado por decisión del 16/12/2026

**Dado** que la psicóloga marcó la sesión al inicio y el builder no responde,
**cuando** pasan 48 h desde que ella la marcó,
**entonces** el pago se libera solo, la sesión queda en rojo, y la app le avisó antes con la fecha y la hora.

## CP-H-03 · Entrar de la primera a la última sesión

- Estado: automático
- Resultado hoy: pasa
- Prueba: `flujo/modulos.test.tsx`, `flujo/sesion.test.tsx`
- Prioridad: alta
- Sección del recorrido: 6. Ingresar a la sesión
- Relacionado: R-C-02
- Origen: nuevo, 15/12/2026

**Dado** una sesión pagada (1, 2, 3, 4 o 5),
**cuando** faltan 10 minutos o menos,
**entonces** se activa el enlace a la sala de su psicóloga, hasta que terminan los 45 minutos.

## CP-H-04 · Videollamada real

- Estado: manual
- Motivo: Necesita dos personas y Google Meet
- Prioridad: alta
- Sección del recorrido: 6. Ingresar a la sesión
- Relacionado: CC-5
- Origen: nuevo, 15/12/2026

**Dado** una sesión a punto de empezar,
**cuando** builder y psicóloga entran desde computador y celular,
**entonces** se encuentran en la misma sala, con audio y video.

## CP-H-05 · Sesión sin acceso

- Estado: automático
- Resultado hoy: pasa
- Prueba: `flujo/sesion.test.tsx`
- Prioridad: alta
- Sección del recorrido: 6. Ingresar a la sesión
- Relacionado: CC-5
- Origen: nuevo, 15/12/2026

**Dado** una sesión sin pagar, en disputa o ya liberada,
**cuando** abre su ticket a la hora de la sesión,
**entonces** no aparece el enlace a la sala.

## CP-H-06 · La psicóloga marca la sesión al inicio

- Estado: automático
- Resultado hoy: **falla (error conocido)**. La app siempre dice que ella «confirmó», aunque no haya hecho nada. Aquí se prueba lo que ve el alumno; su marca se simula hasta que exista su panel (M)
- Prueba: `flujo/sesion.test.tsx`
- Prioridad: alta
- Sección del recorrido: 7. La psicóloga marca la sesión
- Relacionado: R-M-05, R-H-03, RN-05
- Origen: nuevo, 15/12/2026. Decisión del 16/12/2026: la marca al inicio

**Dado** una sesión pagada (1, 2, 3, 4 o 5) que está empezando,
**cuando** la psicóloga la marca al inicio,
**entonces** el alumno ve a qué hora la marcó; si no la marcó, la app no dice que confirmó.

## CP-H-07 · Confirmar de la primera a la última sesión

- Estado: automático
- Resultado hoy: pasa
- Prueba: `flujo/sesion.test.tsx`
- Prioridad: alta
- Sección del recorrido: 8. El builder confirma y se libera el pago
- Relacionado: CC-5, R-H-02
- Origen: nuevo, 15/12/2026

**Dado** una sesión pagada (1, 2, 3, 4 o 5) que la psicóloga ya marcó,
**cuando** el builder confirma,
**entonces** se libera ese pago una sola vez, avanza el módulo y la última lleva al certificado.

## CP-H-08 · La confirmación falla a la mitad

- Estado: automático
- Resultado hoy: pasa
- Prueba: `flujo/sesion.test.tsx`
- Prioridad: alta
- Sección del recorrido: 8. El builder confirma y se libera el pago
- Relacionado: CC-5
- Origen: nuevo, 15/12/2026

**Dado** que se registró la confirmación pero falló la liberación,
**cuando** reintenta,
**entonces** solo se repite la liberación.

## CP-H-09 · Confirmar una sesión sin pagar

- Estado: automático
- Resultado hoy: **falla (error conocido)**. La app muestra el botón e intenta liberar un pago que no existe
- Prueba: `flujo/sesion.test.tsx`
- Prioridad: alta
- Sección del recorrido: 8. El builder confirma y se libera el pago
- Relacionado: CC-5
- Origen: nuevo, 15/12/2026

**Dado** una sesión sin pagar,
**cuando** abre a mano la dirección de confirmar,
**entonces** la app no lo permite.

## CP-H-10 · Pantalla «Liberado» sin liberar

- Estado: automático
- Resultado hoy: **falla (error conocido)**. La app dice «Liberado» aunque el pago siga retenido
- Prueba: `flujo/sesion.test.tsx`
- Prioridad: alta
- Sección del recorrido: 8. El builder confirma y se libera el pago
- Relacionado: CC-5
- Origen: nuevo, 15/12/2026

**Dado** un pago todavía retenido,
**cuando** abre a mano la dirección de «liberada»,
**entonces** la app no dice que el pago se liberó.

## CP-H-11 · Recuperar sesiones en otro dispositivo

- Estado: automático
- Resultado hoy: pasa
- Prueba: `flujo/sesion.test.tsx`
- Prioridad: alta
- Sección del recorrido: 8. El builder confirma y se libera el pago
- Relacionado: R-H-06
- Origen: nuevo, 15/12/2026

**Dado** sesiones ya pagadas,
**cuando** entra desde un navegador sin datos,
**entonces** recupera sus sesiones con el estado correcto.

## CP-H-12 · Confirmar antes que la psicóloga

- Estado: automático
- Resultado hoy: **falla (error conocido)**. El alumno puede confirmar y liberar el pago sin que ella haya marcado la sesión
- Prueba: `flujo/sesion.test.tsx`
- Prioridad: alta
- Sección del recorrido: 8. El builder confirma y se libera el pago
- Relacionado: RN-05, CP-H-06
- Origen: decisión del 16/12/2026

**Dado** una sesión pagada (1, 2, 3, 4 o 5) que la psicóloga no marcó,
**cuando** el alumno intenta confirmarla, incluso con la dirección directa,
**entonces** la app no lo permite y el pago sigue retenido.

## CP-H-13 · Sesión que la psicóloga no inició

- Estado: automático
- Resultado hoy: **falla (error conocido)**. La app muestra la sesión como si se hubiera realizado. Elegir otra fecha sin pagar ni sumar falta ya pasa (`paginas/agendar.test.tsx`); falta el ticket de la sesión
- Prueba: `flujo/sesion.test.tsx`, `paginas/agendar.test.tsx`
- Prioridad: alta
- Sección del recorrido: 6. Ingresar a la sesión
- Relacionado: CP-M-27, CP-I-02, RN-04
- Origen: diseño de la psicóloga, 16/12/2026

**Dado** una sesión pagada que la psicóloga no inició,
**cuando** pasan más de 5 min de la hora,
**entonces** el alumno ve «Sesión no realizada» y no puede marcarla como completada.

## CP-H-14 · Primera falta del alumno: una oportunidad

- Estado: automático
- Resultado hoy: pasa
- Prueba: `flujo/sesion.test.tsx`, `paginas/agendar.test.tsx`
- Prioridad: alta
- Sección del recorrido: 8. El builder confirma y se libera el pago
- Relacionado: CP-M-28, CP-F-03. Reemplaza la propuesta RN-03
- Origen: decisión del 16/12/2026

**Dado** una sesión a la que el alumno faltó por primera vez,
**cuando** elige otro horario dentro de las 48 h desde que la psicóloga marcó la falta,
**entonces** reemplaza la sesión perdida sin pagar de nuevo.

## CP-H-15 · Pago por sesión: pierde la sesión

- Estado: automático
- Resultado hoy: **falla (error conocido)**. La app no distingue una sesión perdida de una realizada: si se libera el pago, la cuenta como avance. Liberarlo sin la firma del alumno necesita un servidor
- Prueba: `flujo/sesion.test.tsx`
- Prioridad: alta
- Sección del recorrido: 8. El builder confirma y se libera el pago
- Relacionado: CP-H-14, CP-J-04
- Origen: decisión del 16/12/2026

**Dado** un alumno que pagó por sesión y no la reemplazó en 48 h, o faltó por segunda vez,
**cuando** se libera ese pago,
**entonces** la sesión no cuenta para el certificado y la app lo invita a pagar y agendar una nueva cuando quiera continuar.

## CP-H-16 · Módulo completo: segunda falta

- Estado: automático
- Resultado hoy: pasa. Aquí se prueba lo que ve en el panel y en «Mi módulo»; la regla de faltas, en `src/dominio/faltas.test.ts`
- Prueba: `paginas/panel.test.tsx`
- Prioridad: alta
- Sección del recorrido: 8. El builder confirma y se libera el pago
- Relacionado: CP-G-08, CP-G-11, CP-H-14, CP-H-17
- Origen: decisión del 16/12/2026. Cambiado por decisión del 16/12/2026

**Dado** un alumno que pagó el módulo completo,
**cuando** falta por segunda vez en el módulo, aunque sea a otra sesión y ya haya reemplazado la primera,
**entonces** se libera todo lo que quedaba retenido, el módulo queda como «Abandonado», no puede agendar más sesiones y la app le indica coordinar con su psicóloga.

## CP-H-17 · Módulo completo: no agenda el reemplazo

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: alta
- Sección del recorrido: 8. El builder confirma y se libera el pago
- Relacionado: CP-G-11, CP-H-14, CP-H-16
- Origen: decisión del 16/12/2026

**Dado** un alumno que pagó el módulo completo y faltó por primera vez,
**cuando** pasan 48 h sin que agende el reemplazo,
**entonces** pierde solo esa sesión: se libera su parte y no cuenta para el certificado. No suma otra falta y puede seguir con las demás.
