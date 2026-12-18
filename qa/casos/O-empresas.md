# O · Empresas

Qué significa cada estado: [README](README.md).

## CP-O-01 · Contacto de empresas

- Estado: automático
- Resultado hoy: pasa. El mensaje llega a administración, sin correo, y la persona ve la confirmación
- Prueba: `servidor/empresas.test.ts`
- Prioridad: media
- Sección del recorrido: ninguna
- Relacionado: R-O-03
- Origen: plan de QA (doc. 13)

**Dado** una empresa,
**cuando** envía el formulario de contacto,
**entonces** el equipo lo recibe y la persona ve una confirmación.
