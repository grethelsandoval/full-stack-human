# K · Perfil

Qué significa cada estado: [README](README.md).

## CP-K-01 · Descargar o borrar mis datos

- Estado: automático
- Resultado hoy: pasa. Descarga un JSON legible y deja registro. Borrar pide escribir «BORRAR»; con sesiones pagadas pendientes no deja y dice cuáles (P7). En el servidor pasa: copia, borrado según P7 y registro
- Prueba: `flujo/perfil.test.tsx`, `servidor/datos-personales.test.ts`
- Prioridad: media
- Sección del recorrido: 10. Perfil
- Relacionado: R-K-02, R-P-05, R-P-06
- Origen: plan de QA (doc. 13)

**Dado** un builder,
**cuando** pide descargar o borrar sus datos,
**entonces** la app lo permite y deja registro.

## CP-K-02 · Cambiar el nombre

- Estado: automático
- Resultado hoy: pasa
- Prueba: `flujo/perfil.test.tsx`, `servidor/datos-personales.test.ts`
- Prioridad: media
- Sección del recorrido: 10. Perfil
- Relacionado: R-K-01
- Origen: nuevo, 15/12/2026

**Dado** un builder en su perfil,
**cuando** cambia su nombre,
**entonces** se guarda y se ve en el panel; no acepta menos de 2 letras.

## CP-K-03 · Nombre en un certificado ya emitido

- Estado: automático
- Resultado hoy: pasa
- Prueba: `flujo/certificados.test.tsx`, `servidor/certificados.test.ts`
- Prioridad: media
- Sección del recorrido: 10. Perfil
- Relacionado: R-A-03
- Origen: nuevo, 15/12/2026

**Dado** un certificado emitido,
**cuando** cambia su nombre en el perfil,
**entonces** el certificado conserva el nombre original.

## CP-K-04 · Ver correo y saldo

- Estado: automático
- Resultado hoy: pasa. El saldo va en Bs y se omite si no hay uno configurado (P1)
- Prueba: `flujo/perfil.test.tsx`
- Prioridad: media
- Sección del recorrido: 10. Perfil
- Relacionado: R-K-01
- Origen: nuevo, 15/12/2026

**Dado** un builder,
**cuando** abre su perfil,
**entonces** ve su correo y su saldo.

## CP-K-05 · Profesión y edad

- Estado: automático
- Resultado hoy: pasa. En el servidor pasa, también que tras borrar no quedan correo ni nombre
- Prueba: `flujo/perfil.test.tsx`, `servidor/datos-personales.test.ts`
- Prioridad: alta
- Sección del recorrido: 10. Perfil
- Relacionado: CP-M-33
- Origen: diseño de la psicóloga, 16/12/2026

**Dado** un alumno en su perfil,
**cuando** escribe su profesión y su edad,
**entonces** se guardan y su psicóloga puede verlas.

## CP-K-06 · Saber quién ve sus datos

- Estado: automático
- Resultado hoy: pasa
- Prueba: `paginas/acceso.test.tsx`
- Prioridad: alta
- Sección del recorrido: 10. Perfil
- Relacionado: CP-M-35, R-K-03
- Origen: propuesto para completar el diseño, 16/12/2026

**Dado** un alumno que escribe su profesión y su edad,
**cuando** mira el formulario,
**entonces** la app le dice que solo las verá quien lo entrena.
