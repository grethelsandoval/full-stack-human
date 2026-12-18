# Documentación para construir FSH

Última actualización: 18 de diciembre de 2026.

Empieza aquí si vas a revisar o programar la plataforma. Full Stack Human entrena habilidades de personas que trabajan en tecnología, con sesiones individuales a cargo de profesionales.

## Qué leer y en qué orden

| Orden | Archivo | Para qué |
| --- | --- | --- |
| 1 | [`AGENTS.md`](../AGENTS.md) | Cómo se trabaja, carpetas y las respuestas P1 a P11 |
| 2 | [`.claude/builds/plataforma.md`](../.claude/builds/plataforma.md) | Arquitectura, reglas técnicas y decisiones del build |
| 3 | [`qa/casos/README.md`](../qa/casos/README.md) | Las reglas aprobadas y los 162 casos |
| 4 | [`pantallas-y-casos.md`](pantallas-y-casos.md) | Qué tablero y qué archivo corresponden a cada caso |
| 5 | [`prototipos/README.md`](prototipos/README.md) | Las pantallas aprobadas |
| 6 | [`pendientes.md`](pendientes.md) | Lo que queda fuera de este build |
| — | [`especificacion.md`](especificacion.md) | Requerimientos, historias y casos de uso |
| — | [`decisiones.md`](decisiones.md) | Por qué cada regla es así |
| — | [`glosario.md`](glosario.md) | Qué palabras se usan con la persona |

## Si dos fuentes no coinciden

1. El caso de prueba en `qa/casos/`.
2. La pregunta respondida P1 a P14 en `.claude/builds/plataforma.md`.
3. La decisión más reciente en `decisiones.md`.
4. La pantalla del prototipo.
5. La especificación.

Si la diferencia cambia una regla, no la resuelvas por tu cuenta: anótala y pregunta. Lo que está en `pendientes.md` no se inventa.

## Qué está hecho

| Parte | Estado |
| --- | --- |
| Reglas y 162 casos | Aprobados. 153 los comprueba `npm test`, 4 son manuales y 5 siguen bloqueados |
| Prototipos | Aprobados el 17/12/2026 |
| App del builder, paneles y sitio de pacientes | Programados contra el servidor en memoria. Sin `VITE_SUPABASE_URL`, `/app` queda en el modo de prueba local |
| Landing | La nueva está en `src/landing/`. Se publica al terminar el build (P11) |
| Servidor y bases | Casos de uso, rutas y migraciones en el repositorio. Ningún agente se conecta a un servicio real |
| Pagos reales, retiros, BESSI, Big Five, terapia y sala nueva de Meet | Fuera de este build. Ver `pendientes.md` |

## Comandos

Node 24 y npm 11.10 o superior.

```sh
npm ci
npm test
npm run lint
npm run build
```

Durante una tarea, `npx vitest run ruta` alcanza. La suite completa corre al integrar.

## Antes de abrir la plataforma

Con cuentas de ejemplo, una persona prueba el ingreso real con Google (CP-A-01), la videollamada en la sala fija (CP-H-04) y el PDF del certificado (CP-J-06). El cobro real (CP-G-07) espera al proveedor. No se publican retiros, las preguntas del BESSI o del Big Five, ni un plazo de conservación de la carpeta.

## Límites

- `main` se publica sola. Trabaja en una rama.
- El repositorio es público: nada de claves, correos, nombres de personas ni datos de pacientes.
- Los resultados de las pruebas, las respuestas del Human Stack Check y las notas van al sitio de pacientes, no a la base de la app.
- Lo que aparece entre corchetes, como `[PRECIO]`, no está definido. Si hay un valor guardado, se muestra; si no, se omite o dice «Por definir».
