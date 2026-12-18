# Guía para agentes

Proyecto: app de FSH (React, TypeScript, Vite). Se trabaja con TDD: primero el caso aprobado, después el código.

## Antes de programar

1. Lee `qa/casos/README.md`: tiene las reglas aprobadas, el estado de cada caso y qué falta para pasar a verde.
2. Abre el caso que vas a programar en `qa/casos/`. Si el caso y la app no coinciden, vale el caso.
3. Mira la pantalla aprobada: `docs/pantallas-y-casos.md` dice qué tablero y qué archivos corresponden a cada caso. La guía completa está en `docs/README.md`.
4. Los casos en estado «bloqueado» dependen de una función o una decisión que falta. No inventes la regla: pregunta. `docs/pendientes.md` reúne lo que falta definir.

El `README.md` principal describe la app actual. Donde contradiga a `qa/casos/` (precio en USDC, 5 sesiones por módulo, sesión simulada), valen los casos.

## Cómo se trabaja un caso

- `it.fails`: la prueba existe y la app todavía no la cumple. Programa la regla. Cuando `npm test` avise que ya pasa, cambia `it.fails` por `it`.
- `it.todo`: el caso está definido, pero su prueba no. Escríbela antes que la pantalla y comprueba que falla.
- Actualiza el estado en el archivo del caso y en las tablas de `qa/casos/README.md`.
- No cambies lo que espera una prueba para que pase. Si una regla debe cambiar, primero se aprueba el cambio en el caso.
- Los nombres marcados como provisionales en las pruebas (por ejemplo, `absences` o `./admin.ts`) se pueden ajustar al programar, sin cambiar la regla.

## Comprobaciones

Usa Node 24 y npm 11.10 o superior.

```sh
npm ci
npm test
npm run lint
npm run build
```

`npm test` termina bien aunque haya casos en rojo: aparecen como «expected fail».

## Cuidados

- Este repositorio es público. No subas claves, correos ni datos de personas.
- Los resultados de pruebas psicológicas, las respuestas del Human Stack Check y las notas no se guardan en la app: van en un sitio aparte con su propia base de datos.
- Textos de la app en español, sin palabras de cripto y con «sesiones individuales».
- Un caso o grupo de casos por rama. Dos agentes no editan los mismos archivos a la vez.
