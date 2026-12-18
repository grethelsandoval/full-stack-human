# Guía para agentes

Proyecto: plataforma de FSH (React, TypeScript, Vite). Se trabaja con TDD: primero el caso aprobado, después el código.

La app del builder, el panel de la profesional y administración viven en este sitio. El sitio de pacientes es el workspace `pacientes/`, con su propia base. Entre los dos solo viajan mensajes firmados. El navegador no escribe en la base: todo pasa por `/api`.

## Antes de programar

1. Lee `qa/casos/README.md`: tiene las reglas aprobadas, el estado de cada caso y qué queda fuera de este build.
2. Abre el caso que vas a programar en `qa/casos/`. Si el caso y la app no coinciden, vale el caso.
3. Mira la pantalla aprobada: `docs/pantallas-y-casos.md` dice qué tablero y qué archivos corresponden a cada caso. La guía completa está en `docs/README.md`. La arquitectura compartida está en `.claude/builds/plataforma.md`.
4. Los casos en estado «bloqueado» dependen de una función o una decisión que falta. No inventes la regla. `docs/pendientes.md` reúne lo que queda fuera.

## Carpetas

| Carpeta | Qué va |
| --- | --- |
| `src/dominio/` | Reglas puras, sin red ni reloj propio |
| `servidor/` | Casos de uso y rutas HTTP |
| `src/dapp/` | App del builder |
| `src/profesional/`, `src/admin/` | Paneles, en `/profesional` y `/admin` |
| `pacientes/` | Sitio de pacientes y su servidor |
| `compartido/` | Contrato y firma entre los dos sitios |
| `supabase/app/migrations/`, `supabase/pacientes/migrations/` | SQL de cada base |
| `pruebas/` | Ayudas de prueba y la cobertura de los casos |
| `qa/casos/` | Los 162 casos aprobados |

## Cómo se trabaja un caso

- La prueba se escribe antes que el cambio y tiene que fallar. Cuando la app la cumple, queda como `it`.
- Actualiza el estado en el archivo del caso y en las tablas de `qa/casos/README.md`.
- No cambies lo que espera una prueba para que pase. Si una regla debe cambiar, primero se aprueba el cambio en el caso.
- Los nombres marcados como provisionales en las pruebas se pueden ajustar al programar, sin cambiar la regla.
- `pruebas/cobertura.test.ts` falla si un caso automático no tiene una prueba con su ID, o si una prueba cita un ID que no existe.

## Comprobaciones

Usa Node 24 y npm 11.10 o superior.

```sh
npm ci
npm test
npm run lint
npm run build
```

Mientras una tarea está en curso, ejecuta solo sus pruebas (`npx vitest run ruta`). La suite completa corre al integrar.

## Decisiones P1 a P11

Aprobadas el 17 de diciembre de 2026. El detalle está en `.claude/builds/plataforma.md`.

| N.º | Respuesta |
| --- | --- |
| P1 | Manda el texto sin palabras de cripto. «USDC» solo en el flujo de pago: elegir moneda, pagar, recibo e historial de ese pago (D6). En ningún lugar «billetera», «blockchain», «Stellar», «cripto» ni «token». El modo de demostración no sirve para confirmar antes que la profesional. CP-F-07 se prueba contra el servidor |
| P2 | No hay billetera ni escrow. El pago va por un conector simulado hasta elegir proveedor. El certificado se comprueba en la página de FSH |
| P3 | El horario se guarda 15 minutos mientras se paga |
| P4 | El módulo completo no tiene descuento: precio por sesión × sesiones |
| P5 | La profesional cobra su monto fijo por cada sesión cuyo pago se libera |
| P6 | Administración puede liberar, devolver o reprogramar. No dividir. El plazo de 48 h se detiene mientras se revisa |
| P7 | No se borra la cuenta con sesiones pagadas pendientes. Se borran los datos personales y se pide el borrado al sitio de pacientes. Los certificados dejan de ser válidos |
| P8 | El sitio de pacientes pide el nombre del builder al abrir la lista y no lo guarda |
| P9 | Los mensajes de empresas llegan a «Por resolver». Sin correo por ahora |
| P10 | Los avisos van por la app y, más adelante, por correo. El correo queda apagado hasta elegir proveedor |
| P11 | La landing nueva se publica al terminar el build |

## Despliegue

Para desplegar o seguir el despliegue, lee `docs/despliegue-pollar-usdc.md` (estado, orden, trampas) y `docs/puesta-en-marcha.md` (paso a paso).

## Cuidados

- Este repositorio es público. No subas claves, correos ni datos de personas.
- Los resultados de pruebas psicológicas, las respuestas del Human Stack Check y las notas no se guardan en la app: van al sitio de pacientes.
- Textos de la app en español, sin palabras de cripto. «USDC» solo en el flujo de pago: elegir moneda, pagar, recibo e historial de ese pago (D6). En ningún lugar «billetera», «blockchain», «Stellar», «cripto» ni «token». Con «sesiones individuales» y los precios en la moneda del alumno.
- Sin `VITE_SUPABASE_URL`, `/app` sigue en el modo de prueba local. Los paneles y el sitio de pacientes muestran «Disponible pronto» si no pueden atender.
- En un sitio publicado, sin `PAGOS_SIMULADOS=si`, cobrar falla: nadie debe creer que pagó.
- Un caso o grupo de casos por rama. Dos agentes no editan los mismos archivos a la vez.
