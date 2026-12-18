# Documentación para construir FSH

Última actualización: 17 de diciembre de 2026.

Empieza aquí si vas a revisar o programar la app. Full Stack Human (FSH) entrena habilidades blandas de personas que trabajan en tecnología, con sesiones individuales a cargo de profesionales en psicología.

## Qué leer y en qué orden

| Orden | Archivo                                        | Para qué                                                              |
| ----- | ---------------------------------------------- | --------------------------------------------------------------------- |
| 1     | [`AGENTS.md`](../AGENTS.md)                    | Cómo se trabaja en este repositorio                                   |
| 2     | [`qa/casos/README.md`](../qa/casos/README.md)  | Las reglas aprobadas y los 162 casos de prueba                        |
| 3     | [`pantallas-y-casos.md`](pantallas-y-casos.md) | Qué tablero y qué archivo del código corresponden a cada caso         |
| 4     | [`prototipos/README.md`](prototipos/README.md) | Las 30 pantallas aprobadas: capturas, fuentes y estilo                |
| 5     | [`pendientes.md`](pendientes.md)               | Datos sin definir y contradicciones. Léelo antes de empezar una tarea |
| —     | [`especificacion.md`](especificacion.md)       | Los 140 requerimientos, con historias y casos de uso                  |
| —     | [`decisiones.md`](decisiones.md)               | Por qué cada regla es así (D-35 a D-67)                               |
| —     | [`glosario.md`](glosario.md)                   | Qué palabras se usan con el usuario                                   |

## Si dos fuentes no coinciden

1. El caso de prueba en `qa/casos/`.
2. La decisión más reciente en `decisiones.md`.
3. La pantalla del prototipo.
4. La especificación.
5. La app actual y el `README.md` principal, que describen una versión anterior.

Si la diferencia cambia una regla, no la resuelvas por tu cuenta: anótala en el issue y pregunta.

## Qué está hecho

| Parte                                                        | Estado                                                                            |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------- |
| Reglas y casos de prueba                                     | Aprobados el 17/12/2026                                                           |
| Prototipos (30 tableros)                                     | Aprobados el 17/12/2026                                                           |
| App del builder                                              | Existe una versión de prueba en `src/dapp/`, sin servidor. 39 casos están en rojo |
| Panel de la profesional, administración y sitio de pacientes | Solo diseño y pruebas. Sin pantallas programadas                                  |
| Landing nueva                                                | Aprobada en el prototipo O. La publicada es la anterior                           |
| Servidor y base de datos                                     | No existen. La arquitectura está por decidir                                      |
| Versión para celular                                         | Solo la landing. Las pantallas de la app están diseñadas para computadora         |

## Orden sugerido

Es una propuesta según lo que cada parte necesita. La prioridad la decide el equipo.

1. **Lo que no necesita servidor:** textos sin palabras de cripto, módulos con su propia cantidad de sesiones y minutos, choque de horarios, regla de 24 horas y reglas de colores del calendario.
2. **Diseño:** estilo de los prototipos en las pantallas que ya existen, y la landing nueva.
3. **Servidor y base de datos.** Primero hay que aprobar la arquitectura (ver `pendientes.md`).
4. **Panel de la profesional:** acceso, disponibilidad, marca de inicio y faltas.
5. **Pagos reales:** monedas, módulo completo, liberación a las 48 horas y retiros. Falta elegir el proveedor.
6. **Administración.**
7. **Sitio de pacientes**, aparte y con su propia base de datos.
8. **Avisos, certificados verificables y terapia.** Terapia todavía no tiene casos de prueba: hay que escribirlos y aprobarlos antes.

Para repartir el trabajo entre varios agentes, la habilidad `/build` (`.claude/skills/build/`) convierte un plan aprobado en issues.

## Límites

- `main` se publica sola en producción. Trabaja en una rama.
- El repositorio es público: nada de claves, correos, nombres de personas ni datos de pacientes.
- Los resultados de las pruebas, las respuestas del Human Stack Check y las notas nunca van en la base de datos de la app.
- Lo que aparece entre corchetes, como `[PRECIO]`, es un dato sin definir. No lo inventes.

## Enlaces

- Prototipos interactivos: <https://claude.ai/artifact/FhTrXXZzPGaLghpufU52Pg>. Es privado: hay que pedir acceso al equipo. Las capturas y las fuentes de esta carpeta muestran lo mismo.
- App publicada: <https://fullstackhuman-app.vercel.app/app>
- Los documentos internos del equipo están en Google Drive y no se enlazan aquí. Los de esta carpeta son una copia del 17/12/2026, sin datos privados. Si cambia una regla, hay que actualizar los dos lugares.
