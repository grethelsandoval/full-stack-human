# L · Avisos

Qué significa cada estado: [README](README.md).

## CP-L-01 · Recordatorios

- Estado: automático
- Resultado hoy: pasa en el servidor: recordatorios 24 h y 1 h antes, con la hora en la zona de quien los recibe
- Prueba: `servidor/avisos.test.ts`
- Prioridad: media
- Sección del recorrido: ninguna
- Relacionado: R-L-03
- Origen: plan de QA (doc. 13)

**Dado** una sesión agendada,
**cuando** faltan 24 h y 1 h,
**entonces** llegan los recordatorios con la hora en su zona.
