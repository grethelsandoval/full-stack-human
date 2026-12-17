# J · Certificados

Qué significa cada estado: [README](README.md).

## CP-J-01 · Verificar un certificado

- Estado: automático
- Resultado hoy: pasa
- Prueba: `servidor/certificados.test.ts`, `verificar/Verificar.test.tsx`
- Prioridad: alta
- Sección del recorrido: 9. Recibir el certificado
- Relacionado: CC-6, R-J-05
- Origen: plan de QA (doc. 13)

**Dado** un certificado emitido,
**cuando** alguien abre su enlace público,
**entonces** ve que es válido sin ver datos privados del builder.

## CP-J-02 · Certificado falso

- Estado: automático
- Resultado hoy: pasa
- Prueba: `servidor/certificados.test.ts`, `verificar/Verificar.test.tsx`
- Prioridad: alta
- Sección del recorrido: 9. Recibir el certificado
- Relacionado: R-J-05
- Origen: plan de QA (doc. 13)

**Dado** un enlace de certificado inventado o modificado,
**cuando** se abre,
**entonces** la página dice que no es válido.

## CP-J-03 · Recibir el certificado

- Estado: automático
- Resultado hoy: pasa
- Prueba: `flujo/certificados.test.tsx`
- Prioridad: alta
- Sección del recorrido: 9. Recibir el certificado
- Relacionado: CC-6, R-J-01, R-J-02
- Origen: nuevo, 15/12/2026

**Dado** las 5 sesiones confirmadas,
**cuando** reclama su certificado,
**entonces** ve su nombre, la habilidad, la capa, la fecha y un ID.

## CP-J-04 · Certificado antes de tiempo

- Estado: automático
- Resultado hoy: pasa
- Prueba: `flujo/certificados.test.tsx`
- Prioridad: alta
- Sección del recorrido: 9. Recibir el certificado
- Relacionado: BD-04
- Origen: nuevo, 15/12/2026

**Dado** un módulo con 4 de 5 sesiones,
**cuando** intenta reclamarlo, incluso con la dirección directa,
**entonces** la app no lo permite.

## CP-J-05 · Compartir

- Estado: automático
- Resultado hoy: pasa
- Prueba: `flujo/certificados.test.tsx`
- Prioridad: media
- Sección del recorrido: 9. Recibir el certificado
- Relacionado: R-J-04
- Origen: nuevo, 15/12/2026

**Dado** un certificado emitido,
**cuando** presiona «Compartir»,
**entonces** se copia un texto con el enlace de respaldo.

## CP-J-06 · Descargar en PDF

- Estado: manual
- Motivo: Hace falta mirar el resultado
- Prioridad: media
- Sección del recorrido: 9. Recibir el certificado
- Relacionado: R-J-04
- Origen: nuevo, 15/12/2026

**Dado** un certificado emitido,
**cuando** lo descarga en PDF,
**entonces** sale completo, legible y sin botones.

## CP-J-07 · Certificado en otro dispositivo

- Estado: automático
- Resultado hoy: pasa
- Prueba: `servidor/certificados.test.ts`
- Prioridad: alta
- Sección del recorrido: 9. Recibir el certificado
- Relacionado: R-P-01
- Origen: nuevo, 15/12/2026

**Dado** un certificado ya reclamado,
**cuando** entra desde otro dispositivo,
**entonces** lo ve igual, sin reclamarlo otra vez.

## CP-J-08 · Módulos con otro número de sesiones

- Estado: automático
- Resultado hoy: pasa
- Prueba: `flujo/certificados.test.tsx`
- Prioridad: alta
- Sección del recorrido: 9. Recibir el certificado
- Relacionado: CP-M-08, CP-J-04
- Origen: diseño de la psicóloga, 16/12/2026

**Dado** un módulo de 3 o de 8 sesiones,
**cuando** el alumno termina cada sesión,
**entonces** recibe el certificado al completar las de ese módulo, ni antes ni después.

## CP-J-09 · Sesión en rojo por no responder

- Estado: automático
- Resultado hoy: pasa
- Prueba: `flujo/certificados.test.tsx`
- Prioridad: alta
- Sección del recorrido: 9. Recibir el certificado
- Relacionado: CP-H-02, CP-M-30
- Origen: decisión del 16/12/2026

**Dado** una sesión que la psicóloga marcó y cuyo pago se liberó porque el alumno no respondió en 48 h,
**cuando** el alumno completa las demás sesiones del módulo,
**entonces** esa sesión también cuenta y puede reclamar su certificado.
