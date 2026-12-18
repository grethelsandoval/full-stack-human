# G · Pagos

Qué significa cada estado: [README](README.md).

## CP-G-01 · No cobrar dos veces

- Estado: automático
- Resultado hoy: pasa, con cobertura parcial. Falta probar a mano una recarga justo en medio de la firma
- Prueba: `flujo/pagos.test.tsx`
- Prioridad: alta
- Sección del recorrido: 5. Pagar la sesión
- Relacionado: PA-01, PA-02
- Origen: plan de QA (doc. 13)

**Dado** un pago en curso,
**cuando** presiona «Pagar» dos veces o recarga,
**entonces** se cobra una sola vez.

## CP-G-02 · Pago rechazado

- Estado: automático
- Resultado hoy: pasa
- Prueba: `flujo/pagos.test.tsx`
- Prioridad: alta
- Sección del recorrido: 5. Pagar la sesión
- Relacionado: CC-3
- Origen: plan de QA (doc. 13)

**Dado** un pago rechazado,
**cuando** vuelve a la app,
**entonces** la sesión no queda reservada y se le explica qué hacer.

## CP-G-03 · Pagar de la primera a la última sesión

- Estado: automático
- Resultado hoy: pasa
- Prueba: `flujo/pagos.test.tsx`
- Prioridad: alta
- Sección del recorrido: 5. Pagar la sesión
- Relacionado: CC-3
- Origen: nuevo, 15/12/2026

**Dado** una sesión agendada (1, 2, 3, 4 o 5),
**cuando** la paga,
**entonces** se paga esa sesión una vez y el dinero queda retenido, sin liberarse.

## CP-G-04 · Retomar un pago a medias

- Estado: automático
- Resultado hoy: pasa
- Prueba: `flujo/pagos.test.tsx`
- Prioridad: alta
- Sección del recorrido: 5. Pagar la sesión
- Relacionado: PA-03
- Origen: nuevo, 15/12/2026

**Dado** un pago que se cortó después de crear la reserva,
**cuando** lo intenta de nuevo,
**entonces** completa el mismo pago, sin crear otra reserva.

## CP-G-05 · Saldo insuficiente

- Estado: automático
- Resultado hoy: pasa
- Prueba: `flujo/pagos.test.tsx`
- Prioridad: alta
- Sección del recorrido: 5. Pagar la sesión
- Relacionado: R-G-06
- Origen: nuevo, 15/12/2026

**Dado** un saldo menor al precio,
**cuando** llega al pago,
**entonces** ve cuánto le falta y puede recargar.

## CP-G-06 · Resumen antes de pagar

- Estado: automático
- Resultado hoy: pasa
- Prueba: `flujo/pagos.test.tsx`
- Prioridad: media
- Sección del recorrido: 5. Pagar la sesión
- Relacionado: R-G-01
- Origen: nuevo, 15/12/2026

**Dado** un horario elegido,
**cuando** llega al pago,
**entonces** ve módulo, número de sesión, fecha, psicóloga y total.

## CP-G-07 · Pago completo con una cuenta real de prueba

- Estado: manual
- Motivo: Depende de servicios externos; nunca usar dinero real
- Prioridad: alta
- Sección del recorrido: 5. Pagar la sesión
- Relacionado: R-P-07
- Origen: nuevo, 15/12/2026

**Dado** una cuenta real con saldo de prueba,
**cuando** paga, confirma y libera una sesión,
**entonces** el dinero de prueba se mueve una sola vez y coincide con lo que muestra la app.

## CP-G-08 · Pagar por sesión o el módulo completo

- Estado: automático
- Resultado hoy: pasa. Se paga esa sesión o el módulo completo, sin descuento, y se ve cada total antes de pagar
- Prueba: `src/dapp/paginas/pagar.test.tsx`
- Prioridad: alta
- Sección del recorrido: 5. Pagar la sesión
- Relacionado: CP-G-11, CP-H-15, CP-H-16, RN-12
- Origen: decisión del 16/12/2026

**Dado** un alumno que se inscribe,
**cuando** llega al pago,
**entonces** puede pagar solo esa sesión o el módulo completo, y ve el total de cada opción antes de pagar.

## CP-G-09 · Un precio por moneda

- Estado: automático
- Resultado hoy: pasa. Cada moneda cobra su precio, sin dólares ni conversión, en la ficha y al pagar
- Prueba: `src/dapp/paginas/pagar.test.tsx`, `src/dominio/pagos.test.ts`
- Prioridad: alta
- Sección del recorrido: 5. Pagar la sesión
- Relacionado: CP-N-08, CP-N-10
- Origen: decisión del 16/12/2026. Cambiado por decisión del 17/12/2026

**Dado** un precio por sesión en bolivianos y otro en pesos argentinos, fijados por FSH,
**cuando** un alumno va a pagar cualquier sesión de cualquier módulo,
**entonces** elige entre las monedas activas y paga el precio fijado para esa moneda. No ve un precio en dólares ni una conversión.

## CP-G-10 · Lo ya pagado conserva su precio

- Estado: automático
- Resultado hoy: pasa
- Prueba: `flujo/pagos.test.tsx`, `paginas/pagos.test.tsx`
- Prioridad: alta
- Sección del recorrido: 5. Pagar la sesión
- Relacionado: CP-G-09
- Origen: decisión del 16/12/2026

**Dado** una sesión pagada antes de un cambio de precio,
**cuando** el alumno la abre o la reprograma,
**entonces** conserva el precio y la moneda con que pagó, y no se le cobra diferencia.

## CP-G-11 · Módulo completo: se libera por sesión

- Estado: automático
- Resultado hoy: pasa. Aquí se prueba lo que ve en el panel, en «Mi módulo» y en Mis pagos; la liberación, en `src/dominio/pagos.test.ts`
- Prueba: `paginas/panel.test.tsx`, `paginas/pagos.test.tsx`
- Prioridad: alta
- Sección del recorrido: 5. Pagar la sesión
- Relacionado: CP-G-08, CP-H-07, CP-H-02
- Origen: decisión del 16/12/2026

**Dado** un alumno que pagó el módulo completo,
**cuando** completa una sesión, o pasan 48 h sin que responda,
**entonces** se libera solo la parte de esa sesión y el resto sigue retenido.
