# I · Problemas y disputas

Qué significa cada estado: [README](README.md).

## CP-I-01 · Abrir una disputa

- Estado: automático
- Resultado hoy: pasa, con cobertura parcial. El reporte con motivo congela el pago y abre el caso; falta el panel del equipo (N)
- Prueba: `flujo/problemas.test.tsx`
- Prioridad: alta
- Sección del recorrido: 8. El builder confirma y se libera el pago
- Relacionado: RN-07, N
- Origen: plan de QA (doc. 13)

**Dado** un problema reportado,
**cuando** el builder abre una disputa,
**entonces** el pago queda congelado y el equipo lo ve en su panel.

## CP-I-02 · La psicóloga no inició la sesión: reprogramar

- Estado: automático
- Resultado hoy: **falla (error conocido)**. El reporte ya ofrece «Reprogramar sin pagar de nuevo»; falta que la sesión y la agenda dejen reprogramar después de la hora
- Prueba: `flujo/problemas.test.tsx`
- Prioridad: alta
- Sección del recorrido: 8. El builder confirma y se libera el pago
- Relacionado: CP-H-13, CP-M-27. Reemplaza la propuesta RN-04
- Origen: plan de QA (doc. 13). Cambiado por decisión del 16/12/2026

**Dado** una sesión pagada que la psicóloga no inició,
**cuando** el alumno elige «Reprogramar»,
**entonces** elige otro horario sin pagar de nuevo y no le cuenta como falta.
