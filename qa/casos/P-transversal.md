# P · Transversal

Qué significa cada estado: [README](README.md).

## CP-P-01 · Textos de la app

- Estado: automático
- Resultado hoy: pasa. En todas las pantallas del builder, con el precio en la moneda del alumno, no hay palabras de cripto ni «1 a 1». Términos dice «sesiones individuales» y la sesión muestra el monto en Bs
- Prueba: `flujo/textos.test.tsx`
- Prioridad: alta
- Sección del recorrido: ninguna
- Relacionado: R-P-02, R-P-09
- Origen: plan de QA (doc. 13)

**Dado** cualquier pantalla,
**cuando** se revisan los textos,
**entonces** no hay palabras de cripto, dice «sesiones individuales» y los precios en la moneda del alumno.
