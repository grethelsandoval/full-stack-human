# Casos de prueba de FSH

178 casos, desde cuatro partes: alumno (builder), psicóloga, administración y sitio de pacientes.
Hay un archivo por componente, con las mismas letras del doc. 01. La letra Q (sitio de pacientes) es nueva. El componente E (terapia) aún no tiene casos.

## Estados

| Estado       | Qué significa                                                                                      | Casos |
| ------------ | -------------------------------------------------------------------------------------------------- | ----- |
| automático   | Lo comprueba un programa con `npm test`                                                            | 79    |
| manual       | Lo prueba una persona siguiendo los pasos                                                          | 4     |
| por escribir | Caso definido. Figura en `npm test` como pendiente (`it.todo`) y se escribe al empezar su pantalla | 81    |
| bloqueado    | Aún no se puede probar: falta una función o una decisión                                           | 14    |

Las pruebas automáticas simulan Google y los pagos. Por eso CP-A-01 y CP-G-07 se prueban a mano antes de cada lanzamiento.

## Recorrido del alumno

Las secciones 4 a 8 se prueban en las 5 sesiones del módulo, de la primera a la última, donde el número cambia el resultado.

| Sección                                    | Automáticos                                                                                                            | Manuales | Por escribir              | Bloqueados                |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- | -------- | ------------------------- | ------------------------- |
| 1. Crear cuenta / entrar                   | CP-A-02, CP-A-03, CP-A-04, CP-A-05, CP-A-06                                                                            | CP-A-01  | —                         | —                         |
| 2. Cuestionario                            | CP-B-01 ⚠, CP-B-02 ⚠, CP-B-03, CP-B-04, CP-B-05, CP-B-06                                                             | —        | —                         | CP-B-07                   |
| 3. Inscribirse a un programa (módulo)      | CP-D-01, CP-D-02, CP-D-03, CP-D-04, CP-D-05, CP-D-06 ⚠, CP-D-07 ⚠                                                    | —        | CP-D-08                   | —                         |
| 4. Elegir horario                          | CP-F-02, CP-F-03 ⚠, CP-F-04, CP-F-05, CP-F-06, CP-F-07 ⚠, CP-F-08, CP-F-09 ⚠, CP-F-11 ⚠                            | —        | CP-F-10                   | CP-F-01                   |
| 5. Pagar la sesión                         | CP-G-01, CP-G-02, CP-G-03, CP-G-04, CP-G-05, CP-G-06, CP-G-10                                                          | CP-G-07  | CP-G-08, CP-G-09, CP-G-11 | —                         |
| 6. Ingresar a la sesión                    | CP-C-01, CP-H-03, CP-H-05, CP-H-13 ⚠                                                                                  | CP-H-04  | —                         | —                         |
| 7. La psicóloga marca la sesión            | CP-H-06 ⚠                                                                                                             | —        | —                         | —                         |
| 8. El builder confirma y se libera el pago | CP-H-02 ⚠, CP-H-07, CP-H-08, CP-H-09 ⚠, CP-H-10 ⚠, CP-H-11, CP-H-12 ⚠, CP-H-14 ⚠, CP-H-15 ⚠, CP-I-01, CP-I-02 ⚠ | —        | CP-H-16, CP-H-17          | —                         |
| 9. Recibir el certificado                  | CP-J-03, CP-J-04, CP-J-05, CP-J-08 ⚠, CP-J-09                                                                         | CP-J-06  | —                         | CP-J-01, CP-J-02, CP-J-07 |
| 10. Perfil                                 | CP-K-01 ⚠, CP-K-02, CP-K-03, CP-K-04, CP-K-05 ⚠                                                                      | —        | CP-K-06                   | —                         |

## Recorrido de la psicóloga

| Sección                                               | Automáticos                                                                        | Manuales | Por escribir                                         | Bloqueados       |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------- | -------- | ---------------------------------------------------- | ---------------- |
| Psicóloga 1. Entrar con Google                        | —                                                                                  | —        | CP-M-02, CP-M-03, CP-M-04                            | —                |
| Psicóloga 2. Completar sus datos (onboarding)         | —                                                                                  | —        | CP-M-05, CP-M-06, CP-M-07                            | —                |
| Psicóloga 3. Crear y editar módulos                   | —                                                                                  | —        | CP-M-08, CP-M-09, CP-M-10, CP-M-11                   | —                |
| Psicóloga 4. Perfil y cobros                          | —                                                                                  | —        | CP-M-12, CP-M-13                                     | CP-M-14, CP-M-15 |
| Psicóloga 5. Inicio: sesiones de la semana            | —                                                                                  | —        | CP-M-16, CP-M-17, CP-M-18                            | —                |
| Psicóloga 6. Calendario y disponibilidad              | CP-M-20 ⚠, CP-M-22 ⚠, CP-M-23 ⚠                                                 | —        | CP-M-01, CP-M-19, CP-M-21                            | —                |
| Psicóloga 7. Estados de la sesión                     | CP-M-24 ⚠, CP-M-25 ⚠, CP-M-26 ⚠, CP-M-27 ⚠, CP-M-28 ⚠, CP-M-29 ⚠, CP-M-30 ⚠ | —        | CP-H-01, CP-M-37                                     | —                |
| Psicóloga 8. Detalle de la sesión y perfil del alumno | —                                                                                  | —        | CP-M-31, CP-M-32, CP-M-33, CP-M-34, CP-M-35, CP-M-36 | —                |

## Panel de administración

Usa la misma base de datos que la app del alumno y el panel de la psicóloga.

| Sección                             | Automáticos                                                | Manuales | Por escribir                                                  | Bloqueados       |
| ----------------------------------- | ---------------------------------------------------------- | -------- | ------------------------------------------------------------- | ---------------- |
| Administración 1. Acceso            | —                                                          | —        | CP-N-02, CP-N-03                                              | —                |
| Administración 2. Psicólogas        | —                                                          | —        | CP-N-04, CP-N-05, CP-N-06, CP-N-07, CP-N-28, CP-N-29, CP-N-30 | —                |
| Administración 3. Precios y monedas | CP-N-10 ⚠, CP-N-11 ⚠, CP-N-12 ⚠                         | —        | CP-N-08, CP-N-09, CP-N-27                                     | —                |
| Administración 4. Módulos           | —                                                          | —        | CP-N-13, CP-N-14                                              | —                |
| Administración 5. Métricas          | CP-N-15 ⚠, CP-N-16 ⚠, CP-N-17 ⚠, CP-N-18 ⚠, CP-N-19 ⚠ | —        | CP-N-20, CP-N-21, CP-N-22                                     | —                |
| Administración 6. Por resolver      | —                                                          | —        | CP-N-24, CP-N-31, CP-N-32, CP-N-33, CP-N-34                   | CP-N-01, CP-N-23 |
| Administración 7. Historial y datos | —                                                          | —        | CP-N-25, CP-N-26                                              | —                |
| Administración 8. Alumnos           | —                                                          | —        | CP-N-35, CP-N-36, CP-N-37                                     | —                |
| Administración 9. Accesos y equipo  | —                                                          | —        | CP-N-38, CP-N-39, CP-N-40, CP-N-41, CP-N-42, CP-N-43          | —                |

## Sitio de pacientes

Es un sitio aparte, solo para psicólogas, con una base de datos exclusiva para la información del paciente.

| Sección                              | Automáticos | Manuales | Por escribir                       | Bloqueados       |
| ------------------------------------ | ----------- | -------- | ---------------------------------- | ---------------- |
| Pacientes 1. Acceso                  | —           | —        | CP-Q-01, CP-Q-02, CP-Q-03, CP-Q-04 | —                |
| Pacientes 2. Pruebas psicológicas    | —           | —        | CP-Q-06, CP-Q-08                   | CP-Q-05, CP-Q-07 |
| Pacientes 3. Carpeta del paciente    | —           | —        | CP-Q-09, CP-Q-10, CP-Q-11, CP-Q-17 | —                |
| Pacientes 4. Protección de los datos | —           | —        | CP-Q-12, CP-Q-13, CP-Q-14, CP-Q-15 | CP-Q-16          |

## Colores del calendario

| Color    | Qué significa      | Cómo se llega                                                      |
| -------- | ------------------ | ------------------------------------------------------------------ |
| vacía    | Sin disponibilidad | Por defecto                                                        |
| celeste  | Disponible         | La marca la psicóloga. También al mover una reserva                |
| amarillo | Reservada          | El alumno la elige y la paga                                       |
| naranja  | Iniciada           | La psicóloga la marca entre 5 min antes y 5 min después de la hora |
| verde    | Completada         | El alumno la marca como completada                                 |
| rojo     | No realizada       | La psicóloga no la inició a tiempo, o el alumno no se presentó     |

## Otros casos

| Sección                     | Automáticos | Manuales | Por escribir | Bloqueados       |
| --------------------------- | ----------- | -------- | ------------ | ---------------- |
| Fuera de los dos recorridos | CP-P-01 ⚠  | —        | —            | CP-L-01, CP-O-01 |

⚠ = en rojo: la prueba existe y la app todavía no la cumple.

## Qué falta para pasar a verde

| Caso    | Qué pasa hoy                                                                                                                                                 |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| CP-B-01 | Hoy se pierden las respuestas, sin aviso                                                                                                                     |
| CP-B-02 | Las 5 capas están bien; falta el aviso nuevo, cuyo texto sigue en consulta legal (Q-19)                                                                      |
| CP-D-06 | Todos los módulos dicen 5 sesiones de 45 min y no hay pautas                                                                                                 |
| CP-D-07 | Solo se ven el nombre y las iniciales                                                                                                                        |
| CP-F-03 | La app no deja reprogramar con menos de 24 h ni registra faltas                                                                                              |
| CP-F-07 | Vuelve a aparecer el horario viejo: el cambio solo se guarda en el primer navegador                                                                          |
| CP-F-09 | La app deja agendar y reprogramar dos módulos a la misma hora                                                                                                |
| CP-F-11 | La app usa siempre 45 min                                                                                                                                    |
| CP-H-02 | La app dice «[PLAZO POR COMPLETAR]» y «entra en disputa». Aquí se prueba el aviso; liberar el pago a las 48 h necesita un servidor                           |
| CP-H-06 | La app siempre dice que ella «confirmó», aunque no haya hecho nada. Aquí se prueba lo que ve el alumno; su marca se simula hasta que exista su panel (M)     |
| CP-H-09 | La app muestra el botón e intenta liberar un pago que no existe                                                                                              |
| CP-H-10 | La app dice «Liberado» aunque el pago siga retenido                                                                                                          |
| CP-H-12 | El alumno puede confirmar y liberar el pago sin que ella haya marcado la sesión                                                                              |
| CP-H-13 | La app muestra la sesión como si se hubiera realizado                                                                                                        |
| CP-H-14 | La app no registra faltas ni deja reprogramar después de la hora                                                                                             |
| CP-H-15 | La app no distingue una sesión perdida de una realizada: si se libera el pago, la cuenta como avance. Liberarlo sin la firma del alumno necesita un servidor |
| CP-I-02 | La app no deja reprogramar después de la hora                                                                                                                |
| CP-J-08 | La app siempre pide 5 sesiones                                                                                                                               |
| CP-K-01 | La función no existe. Falta definir el registro y qué pasa al borrar con sesiones pagadas                                                                    |
| CP-K-05 | El perfil solo pide el nombre                                                                                                                                |
| CP-M-20 | Falta programar la regla de colores. Aquí se prueba la regla; la pantalla se prueba al construirla                                                           |
| CP-M-22 | Falta programar la regla de colores. Aquí se prueba la regla; la pantalla se prueba al construirla                                                           |
| CP-M-23 | Falta programar la regla de colores. Aquí se prueba la regla; la pantalla se prueba al construirla                                                           |
| CP-M-24 | Falta programar la regla de colores. Aquí se prueba la regla; la pantalla se prueba al construirla                                                           |
| CP-M-25 | Falta programar la regla de colores. Aquí se prueba la regla; la pantalla se prueba al construirla                                                           |
| CP-M-26 | Falta programar la regla de colores. Aquí se prueba la regla; la pantalla se prueba al construirla                                                           |
| CP-M-27 | Falta programar la regla de colores. Aquí se prueba la regla; la pantalla se prueba al construirla                                                           |
| CP-M-28 | Falta programar la regla de colores. Aquí se prueba la regla; la pantalla se prueba al construirla                                                           |
| CP-M-29 | Falta programar la regla de colores. Aquí se prueba la regla; la pantalla se prueba al construirla                                                           |
| CP-M-30 | Falta programar la regla de colores. Aquí se prueba la regla; la pantalla se prueba al construirla. Liberar el pago a las 48 h necesita un servidor          |
| CP-N-10 | Falta programar la regla de monedas. Aquí se prueba la regla; la pantalla se prueba al construirla                                                           |
| CP-N-11 | Falta programar la regla de monedas. Aquí se prueba la regla; la pantalla se prueba al construirla                                                           |
| CP-N-12 | Falta programar la regla de monedas. Aquí se prueba la regla; la pantalla se prueba al construirla                                                           |
| CP-N-15 | Falta programar el cálculo. Aquí se prueba la regla; la pantalla se prueba al construirla                                                                    |
| CP-N-16 | Falta programar el cálculo. Aquí se prueba la regla; la pantalla se prueba al construirla                                                                    |
| CP-N-17 | Falta programar el cálculo. Aquí se prueba la regla; la pantalla se prueba al construirla                                                                    |
| CP-N-18 | Falta programar el cálculo. Aquí se prueba la regla; la pantalla se prueba al construirla                                                                    |
| CP-N-19 | Falta programar el cálculo. Aquí se prueba la regla; la pantalla se prueba al construirla                                                                    |
| CP-P-01 | Panel, módulos, detalle, sesión y perfil todavía usan esas palabras                                                                                          |

En el código llevan `it.fails`: la suite sigue en verde mientras la app no los cumpla. Cuando se programe, la prueba avisará; entonces se cambia `it.fails` por `it` y se actualiza el caso.

## Decisiones tomadas (16 al 18/12/2026)

**Sesiones**

1. La psicóloga marca la sesión **al inicio**, entre 5 min antes y 5 min después de la hora (CP-M-24).
2. El alumno **no** puede confirmar antes de que ella la marque (CP-H-12).
3. Un alumno **no** puede reservar dos módulos a la misma hora (CP-F-09).
4. La casilla pasa a amarillo cuando el alumno elige **y paga** (CP-M-22).
5. Si la psicóloga no la inicia a tiempo, el alumno puede reprogramar (CP-I-02).
6. Si el alumno no responde en 48 h desde la marca, se libera el pago y la casilla queda en rojo (CP-H-02, CP-M-30).

**Faltas del alumno**

7. Las registra la psicóloga (CP-M-37).
8. La primera vez puede reemplazar la sesión una sola vez y tiene 48 h para agendarla (CP-H-14).
9. Si pagó por sesión y la pierde, se libera ese pago y se le invita a pagar una nueva (CP-H-15).
10. Si pagó el módulo completo, las faltas se cuentan en todo el módulo. A la segunda se libera lo que quedaba retenido y el módulo queda «Abandonado» (CP-H-16).
11. Reprogramar con menos de 24 h cuenta como su primera falta: no paga de nuevo, pero usa su única oportunidad. Si ya la usó, no puede reprogramar (CP-F-03, CP-F-08).
12. Si pagó el módulo completo y no agenda el reemplazo en 48 h, pierde solo esa sesión. No suma otra falta (CP-H-17).

**Módulos, precios y acceso**

13. Un módulo no se edita: se crea una versión nueva. Cada alumno sigue con la suya; los nuevos solo ven la última (CP-M-10, CP-M-11, CP-D-08).
14. Hay un precio por moneda, igual para todas las sesiones, y lo fija la administración. No se usa un precio en dólares. Las sesiones ya pagadas conservan el suyo (CP-G-09, CP-G-10, CP-N-08).
15. Con el módulo completo, la psicóloga cobra una parte por cada sesión completada (CP-G-11).
16. Solo entra como psicóloga quien tenga su correo registrado antes por FSH. El resto entra como alumno (CP-M-02, CP-M-04).
17. Los resultados de tests, las respuestas del Human Stack Check y los datos sensibles van en un sistema externo, no en la base de datos de la app (CP-M-36, CP-B-07).
18. Una sesión en rojo porque el alumno no respondió en 48 h sí cuenta para el certificado (CP-J-09).

**Administración y sitio de pacientes**

19. La psicóloga elige la capa de su módulo. La administración solo revisa y publica (CP-M-08, CP-N-13).
20. Por ahora hay dos monedas: bolivianos y pesos argentinos. La administración las activa o desactiva (CP-N-10, CP-N-11).
21. Las psicólogas escriben sus notas en el sitio de pacientes (CP-Q-10).
22. El alumno recibe la devolución de sus pruebas durante las sesiones, no en la app (CP-Q-08).
23. La psicóloga cobra un monto fijo en bolivianos por sesión, sin importar en qué moneda pagó el alumno. Lo fija la administración (CP-N-27, CP-M-13).
24. Si un alumno tiene dos psicólogas, las dos ven sus pruebas, pero no las notas de la otra (CP-Q-17).
25. Los 162 casos se aprobaron el 17/12/2026. Después cambiaron CP-F-03, CP-F-08 y CP-M-23 por la regla 11. Estas decisiones figuran en el registro de Drive (doc. 06), de D-51 a D-66. La versión con esos cambios se volvió a aprobar el mismo día.
26. Si una psicóloga con sesiones pagadas pendientes se da de baja, queda en «Baja programada»: las da, no recibe reservas nuevas y la baja se completa sola después de la última (CP-N-07, CP-N-30). Falta definir cómo terminan su módulo los alumnos que lo tienen a medias.
27. Ante un reporte, la psicóloga tiene 48 h para dar su versión. Si no responde, la administración decide igual. Mientras se revisa, el pago sigue protegido (CP-N-31, CP-N-32, CP-N-34).
28. La administración puede ver a un alumno, pero no cambiar nada desde su ficha: los cambios se hacen desde un reporte (CP-N-36).
29. Hay una persona principal en administración. Solo ella agrega o quita administradores y puede ceder el rol (CP-N-40, CP-N-41).
30. Cualquier administrador da o quita el acceso al sitio de pacientes, sin ver el contenido (CP-N-38).
31. El 18/12/2026 cambió CP-N-07 y se sumaron CP-N-28 a CP-N-43 (D-68 a D-73), con las pantallas N4 a N7.

## Cómo mantenerlos

- Cada prueba automática empieza con el ID de su caso: `CP-F-02: …`.
- Un caso nuevo toma el siguiente número libre de su componente. Los ID no se reutilizan.
- Si cambia una regla, se actualizan juntos el caso y la prueba.
