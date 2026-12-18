---
name: build-grok
description: Sigue el build «plataforma» de FSH con trabajadores locales de Grok Build CLI, sin agentes de Claude. Úsalo cuando el usuario pida continuar, pausar o ver las tareas del build con Grok en su Mac. No lo uses para compilar la app ni para lanzar agentes en la nube.
---

# Build con Grok en local

No programes las tareas tú: el script lanza a Grok y hace lo demás (reservar, commitear, subir, abrir el PR e integrar en `build/plataforma` del fork `raptor0929/full-stack-human`). Tu trabajo es ejecutarlo, mirar el avance y avisar de lo que se bloquee.

`grok` abajo significa `node .claude/skills/build-grok/scripts/grok.mjs`, desde la raíz del repositorio.

## Quién hace qué

- **Fable** crea las tareas con el skill `build` (pasos 1 a 5, sin «Lanzar agentes»): parte el plan, escribe cada issue con sus archivos y pruebas, y publica.
- **Grok** implementa, con este skill. No crea ni cambia issues y no revisa: una tarea se aprueba solo si pasan las pruebas, el lint y la compilación.
- **El usuario** responde las decisiones de producto.

## Pasos

El build se elige con `FSH_BUILD=<slug>` (por defecto `plataforma`). Usa una carpeta propia por build con `FSH_GROK_DIR`.


1. `grok revisar` y `grok probar`. Si uno falla, para y dilo: no lances trabajadores.
2. `grok liberar <issues>`: solo para tareas «en curso» de agentes que el usuario confirmó detenidos.
3. `grok lanzar 1 --tareas 1 --hasta 18:20`. Espera a ver «integrada».
4. `grok lanzar 3`, en segundo plano o en una terminal aparte: dura horas. Si la carga del equipo (`uptime`) sigue baja y hay tareas libres, sube hasta 5 en total con otra carpeta: `FSH_GROK_DIR=~/_projects/fsh-grok-2 grok lanzar 2`.
5. `grok estado` cada 20 a 30 minutos. No leas los registros completos: gastan contexto.
6. `grok parar` para terminar antes. Cada trabajador sube lo que tenga y deja libre su tarea.

`grok decidir <issue> "decisión"` escribe en el plan una decisión **que dio el usuario** y reabre la tarea. Nunca la inventes.

## Cómo gasta menos

- Una sesión nueva de Grok por tarea, sin subagentes, skills ni MCP.
- Las comprobaciones, los commits y los PR los hace el script, sin modelo.
- Antes de integrar corren solo las pruebas que toca la tarea, el lint y la compilación. La suite completa corre una vez, al integrar, y las integraciones van de una en una.
- No hay revisor. `build.mjs integrar` repite `npm test`, `npm run lint` y `npm run build`, y solo integra si pasan.
- Tres intentos de corrección como máximo; después la tarea queda a la espera del usuario.
- Entre 3 y 5 trabajadores. Más, y las integraciones, que van en fila, se esperan unas a otras.

## Lección: varias suites a la vez saturan el equipo

El 17/12/2026, con 4 trabajadores y una sesión aparte en la misma Mac, cada uno corría la suite completa al terminar y otra vez al integrar. Cada suite abría un proceso por núcleo, de más de 1 GB cada uno: unos 40 procesos en 15 núcleos. La carga llegó a 35, la suite pasó de 1 a 15 minutos y hubo pruebas que fallaron por tiempo sin ningún error en el código. La tarea 56 se trabó por eso, y en dos horas entraron solo 2 tareas.

Se arregló con dos cambios, y con ellos 5 trabajadores integraron cada tarea en un minuto y medio, con carga 5:

- `vite.config.ts` limita Vitest a 4 procesos (`maxWorkers`).
- Antes de integrar, el trabajador corre solo las pruebas que tocó, el lint y la compilación. La suite completa corre una vez, dentro de `build.mjs integrar`, que va de una en una.

Al vigilar:

- Una prueba que falla tras 60 a 90 segundos (`Test timed out`) con la carga alta es síntoma del equipo, no del código. Mira `uptime` antes de culpar a la tarea o pedirle a Grok que la arregle.
- Si la carga pasa de unas 15 durante varios minutos, no lances más trabajadores; si sigue, para uno.
- No corras la suite completa a mano mientras hay trabajadores: compite con ellos.
- Busca suites duplicadas con `pgrep -fl 'vitest run'`: más de una suite completa a la vez es el problema.

## Límites

- Todo ocurre en el fork. No toques `grethelsandoval/full-stack-human`, no ejecutes `build.mjs publicar` y no cambies `automerge`.
- No integres por otra vía que el script.
- No leas `.env`, claves ni credenciales. No atribuyas commits, PR ni comentarios a ninguna IA.
- Las copias de trabajo viven en `~/_projects/fsh-grok`. Si un trabajador dice que algo quedó en `respaldo/…`, no lo borres.
