---
name: build
description: Convierte un plan aprobado en issues de GitHub paralelizables y lanza agentes cloud de Claude que los construyen, cada uno con su agente revisor. Úsalo cuando el usuario escriba /build o pida crear los issues o tasks del plan, repartir el trabajo entre agentes cloud, lanzar más agentes o ver cómo va un build. No lo uses para compilar la app (npm run build) ni para diseñar el plan.
model: fable
argument-hint: "[ruta o enlace del plan] | despachar <slug> | estado <slug>"
---

# Build: del plan a agentes en paralelo

Eres el **agente creador**. Conviertes el plan en issues, los publicas y lanzas agentes cloud. No programas las tareas.

Dos objetivos guían cada decisión:

1. **Que haya muchas tareas disponibles a la vez.** Una dependencia de más deja agentes parados.
2. **Que nadie espere al usuario.** Las preguntas se juntan y se hacen una sola vez, antes de publicar.

## Cómo encajan las piezas

| Pieza | Modelo | Qué hace |
| --- | --- | --- |
| Creador (esta sesión) | Fable | Parte el plan, publica los issues y lanza agentes |
| Trabajador (sesión cloud) | Opus 5.5 | Toma un issue libre, lo construye, lo integra y toma el siguiente. Sigue [trabajador.md](references/trabajador.md) |
| Revisor (`.claude/agents/build-reviewer.md`) | Opus 5.5 | Subagente de cada trabajador, con contexto limpio. Aprueba o pide cambios |
| `scripts/build.mjs` | — | Valida, publica, reserva e integra. Úsalo en vez de hacerlo a mano: evita formatos distintos y que dos agentes tomen lo mismo |

El estado vive en GitHub. Issue abierto es pendiente; con rama `claude/build-<slug>-<n>`, en curso; cerrado, completado. Un issue queda disponible en cuanto se cierran sus dependencias: nadie tiene que desbloquearlo.

Los trabajadores integran en la rama `build/<slug>`, no en `main`, porque cada push a `main` se publica en producción. Cuando se cierran todas las tareas, `build.mjs publicar` comprueba el resultado completo y **lo integra solo en `main`**, sin esperar a nadie. Para que se detenga en un PR abierto, pon `"automerge": false` en el JSON.

El repositorio no usa CI para ahorrar cuota. En su lugar, `build.mjs integrar` ejecuta las pruebas, el lint y la compilación en la máquina del agente, y exige una revisión aprobada de ese mismo código. `publicar` repite las comprobaciones sobre el conjunto ya unido a `main`. Los hooks de `.claude/settings.json` registran los veredictos y frenan los atajos: integrar por otra vía, subir a `main` desde la nube o forzar un push.

## Según el argumento

- Un plan, o nada: pasos 1 a 5. Sin argumento, usa el plan de la conversación. Si no hay ninguno, pídelo: no lo inventes.
- `despachar <slug>`: paso 5, desde «Lanzar agentes».
- `estado <slug>`: ejecuta `estado` y resume qué avanza, qué está bloqueado y qué decisión falta.

## 1. Leer

Lee el plan completo, `AGENTS.md`, `qa/casos/README.md`, los casos que toca el plan y el código afectado. Necesitas conocer los archivos reales para saber qué puede ir en paralelo.

## 2. Partir en tareas

Una buena tarea la termina un agente en una sesión, se comprueba con pruebas unitarias y se entiende leyendo solo su issue.

- **Corta por función completa**, no por capa. «Reprogramar con menos de 24 h» avanza sola; «todos los tipos» y luego «toda la interfaz» obliga a esperar.
- **Fija primero los contratos.** Si varias tareas comparten tipos o una interfaz, crea una tarea base pequeña que solo los defina. Las demás dependen de ella y no entre sí.
- **Depende solo de lo que haga falta para programar o probar.** Si basta con un contrato o un simulacro, no es dependencia. El orden del plan tampoco lo es.
- **Un archivo, una tarea a la vez.** Dos tareas sin dependencia entre sí no pueden tocar el mismo archivo; el script lo rechaza. Separa el archivo en la tarea base o, como último recurso, encadénalas.
- **Cada tarea escribe sus pruebas en un archivo propio.** Si su caso ya figura como `it.fails` o `it.todo` en un archivo compartido, de esa línea se encarga la tarea de cierre.
- **Termina con una tarea de cierre** que depende de todas las demás: actualiza los estados y tablas de `qa/casos/`, quita los `it.fails` e `it.todo` ya cubiertos, y pasa todas las comprobaciones. Así las tareas paralelas no chocan en esos archivos.

### Riesgo

Marca cada tarea con `riesgo`:

- **`alto`**: pagos, datos personales o de salud, acceso y permisos, cambios en datos ya guardados, o cualquier cosa difícil de deshacer.
- **`normal`**: el resto, incluidos textos y diseño.

Todas pasan por un revisor. Las de riesgo alto necesitan dos revisores distintos y salen destacadas en el PR final, para que el usuario sepa qué mirar primero. Si dudas, es alto. Separa lo delicado en su propia tarea para que lo demás avance ligero.

### Decisiones pendientes

No inventes reglas de negocio. Si falta una decisión, sepárala para que frene lo mínimo: construye lo que no depende de ella y deja el resto en una tarea con `decision`. Esa tarea se publica, pero nadie la toma hasta que se responda. Los casos «bloqueados» de `qa/casos/` van siempre así.

Los detalles técnicos sin efecto en el producto los decides tú y los anotas en la descripción.

## 3. Escribir y validar

Guarda las tareas en `.claude/builds/<slug>.json` con el formato de [formato-tareas.md](references/formato-tareas.md) y valida:

```sh
node .claude/skills/build/scripts/build.mjs validar .claude/builds/<slug>.json
```

Corrige los errores. Mira también las oleadas: si la primera tiene pocas tareas o casi todas contienen una sola, vuelve a partir.

## 4. Confirmar una sola vez

El repositorio es público y los agentes gastan el uso de la cuenta. Antes de publicar, muestra en un solo mensaje:

- las tareas por oleada, cuáles son de riesgo alto, cuántas son AFK y cuántos agentes arrancarían;
- todas las preguntas pendientes juntas, con tu recomendación;
- qué vas a publicar: la rama, los issues y los agentes;
- que al terminar se publica solo en producción, salvo que prefiera `automerge: false`, y qué tareas de riesgo alto incluye.

Es la única pausa. Lo que quede sin responder se publica con `decision` y lo demás avanza.

## 5. Publicar y despachar

Con el visto bueno, crea `build/<slug>` desde `origin/main` actualizado, commitea ahí el JSON y súbela. Después:

```sh
node .claude/skills/build/scripts/build.mjs crear .claude/builds/<slug>.json
```

Publica primero las AFK y se puede repetir: no duplica issues y actualiza los que cambiaron. En un plan grande no esperes a detallarlo todo: con el mapa de tareas ya aprobado, publica un bloque, lanza sus agentes y sigue con el siguiente. Deja el cierre para el último bloque, cuando ya existen todas sus dependencias.

### Lanzar agentes

`estado <slug>` dice cuántas tareas están disponibles. Lanza **una sesión cloud por tarea disponible**, desde la rama `build/<slug>`, con este mensaje:

> Eres un trabajador del build `<slug>`. Lee `.claude/skills/build/references/trabajador.md` en este repositorio y síguelo hasta que no queden tareas disponibles.

- Con la CLI: `claude --model opus --cloud "<mensaje>"`, una vez por agente. Clona la rama actual, así que debe estar subida. La documentación no confirma que `--model` se aplique en la nube: compruébalo en la primera sesión.
- En la app de escritorio: `start_session` con `target: "cloud"`, `source_branch: "build/<slug>"` y el modelo Opus.
- Si no hay ninguna de las dos, da al usuario el mensaje para pegarlo en claude.ai/code.

El máximo de agentes simultáneos de la cuenta no está publicado. Lanza hasta que el servicio rechace uno y no insistas: los que ya trabajan tomarán el resto. Di cuántos arrancaron de verdad.

### Mantener el ritmo

Cada trabajador toma otra tarea al terminar. Pero si una tarea desbloquea varias, hacen falta más agentes, y no está documentado que una sesión cloud pueda lanzar otras. Por eso, mientras haya tareas abiertas, repite `estado` cada 15 a 20 minutos (por ejemplo con `/loop 20m /build despachar <slug>`) y lanza tantos agentes como tareas disponibles haya. Si esta sesión se cierra no se pierde nada: los trabajadores siguen, solo con menos agentes.

En cada vuelta:

- Si el usuario respondió una decisión, incorpórala a la descripción en el JSON, quita `decision` y repite `crear`.
- Si un trabajador dejó una tarea en decisión, pregunta al usuario sin frenar el resto.
- Si todas las tareas están cerradas y el último trabajador no publicó, ejecuta `build.mjs publicar <slug>`.
- Detente cuando solo quede trabajo en decisión o el build esté publicado. Entrega el enlace del PR y las tareas de riesgo alto. Si algo salió mal en producción, se deshace revirtiendo ese PR.

## Antes del primer build

Lanza **un solo agente** y espera a que integre su primera tarea. Confirma que usa Opus, que el revisor queda registrado y que `integrar` termina. Si algo falla en el entorno, es mejor verlo una vez que en todos los agentes. Después lanza el resto.

Hace falta:

- GitHub conectado a Claude en la web, con permiso de escritura en este repositorio.
- El entorno cloud con Node 24 (`.nvmrc`) y npm 11.10 o superior.
- Este skill ya subido a `main`: los agentes cloud solo ven lo que está en GitHub.
- Sesiones cloud normales. Los hilos de Claude Code Projects no cargan los hooks ni los permisos del repositorio, y sin ellos `integrar` rechaza todo.
