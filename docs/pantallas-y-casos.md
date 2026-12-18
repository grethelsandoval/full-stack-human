# Pantallas y casos

Dónde está cada cosa. Antes de programar un caso, abre su archivo en `qa/casos/`, la pantalla en `prototipos/capturas/` y el código que ya existe.

Los 162 casos se compararon uno por uno con los prototipos el 17 de diciembre de 2026. Se comparó la regla con la pantalla; el diseño no prueba que la app cumpla el caso. Al 18 de diciembre de 2026 la app, los paneles y el sitio de pacientes ya tienen código. Las rutas de `src/dapp/` están en `paginas/`; `screens/` son las vistas.

## Mapa

| Tablero | Casos | Código |
| --- | --- | --- |
| A · Cuenta e ingreso | CP-A | `src/dapp/paginas/acceso.test.tsx`, `servidor/acceso.ts` |
| B · Human Stack Check | CP-B, CP-Q-15 | `src/dapp/paginas/check.tsx`, `pacientes/servidor/check.ts` |
| C · Panel principal, C2 · Mi módulo | CP-C, CP-G-11, CP-H-16, CP-H-17 | `src/dapp/paginas/panel.tsx`, `src/dapp/paginas/mi-modulo.tsx` |
| D · Catálogo y módulo | CP-D, CP-G-09 | `src/dapp/paginas/modulos.tsx`, `src/dapp/catalog.ts` |
| E · Terapia | Sin casos | Fuera de este build |
| F · Agenda | CP-F, CP-H-13, CP-H-14, CP-I-02 | `src/dapp/paginas/agendar.tsx`, `servidor/reservas.ts`, `servidor/disponibilidad.ts` |
| F2 · Cambio de tu profesional | Sin casos | Fuera de este build |
| G · Pago protegido | CP-G, CP-N-12 | `src/dapp/paginas/pagar.tsx`, `servidor/pagos.ts`, `src/dominio/pagos.ts` |
| H · Sesión y confirmación | CP-H | `src/dapp/paginas/sesion.tsx`, `servidor/confirmacion.ts` |
| I · Problemas | CP-I, CP-H-14, CP-H-15 | `src/dapp/paginas/problema.tsx`, `servidor/casos.ts` |
| J · Certificados | CP-J | `src/dapp/paginas/certificados.tsx`, `src/verificar/`, `src/dominio/certificados.ts` |
| K · Perfil | CP-K | `src/dapp/paginas/perfil.tsx`, `servidor/datos-personales.ts` |
| K2 a K6 · Calendario, ayuda, pagos, avisos, privacidad | CP-H, CP-G-11, CP-L, CP-K-06 | `src/dapp/paginas/calendario.tsx`, `ayuda.tsx`, `pagos.tsx`, `avisos.tsx`, `legal.tsx` |
| L · Avisos | CP-L, CP-N-13, CP-N-14 | `servidor/avisos.ts`, `src/dapp/paginas/avisos.tsx` |
| M · Profesional | CP-M, CP-H-01 | `src/profesional/paginas/` |
| N · Administración | CP-N, CP-O-01 | `src/admin/paginas/` |
| O · Landing | CP-O, CP-D-08, CP-G-08, CP-H-14, CP-J-08 | `src/landing/`, `src/App.tsx`, `src/data.ts` |
| Q · Sitio de pacientes | CP-Q | `pacientes/src/paginas/`, `pacientes/servidor/` |
| Q2 · Pruebas por enlace | CP-Q-05 a CP-Q-08 | `pacientes/servidor/enlaces.ts`. Las preguntas del BESSI y del Big Five siguen fuera |

CP-P-01 (sin palabras de cripto, «sesiones individuales» y el precio en la moneda del alumno) vale para todas las pantallas.

## Qué cambió en las pantallas al compararlas

| Casos                                        | Tablero                 | Qué decía antes                                                     | Qué dice ahora                                                                                                                                    |
| -------------------------------------------- | ----------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| CP-A-04                                      | A · Cuenta              | Aceptaba cualquier nombre                                           | Pide al menos 2 letras                                                                                                                            |
| CP-B-04, B-06, Q-15                          | B · Check               | Sin esos casos                                                      | Se puede dejar para después, hay empate entre capas y aviso de «no disponible»                                                                    |
| CP-H-03, G-11, H-16                          | C y C2 · Panel y módulo | Entrada por WhatsApp, pago por sesión                               | Botón de Google Meet, módulo completo pagado, módulo abandonado                                                                                   |
| CP-D-05, D-06, G-09                          | D · Catálogo            | Precio en USD, pautas ocultas                                       | Bolivianos o pesos argentinos, pautas visibles, módulo no encontrado                                                                              |
| CP-G, CP-H                                   | G, H, K2, K4            | «Los dos confirman» para liberar el pago                            | La profesional inicia y el builder confirma, o se libera a las 48 h                                                                               |
| CP-F-02, F-03, F-08, F-09, F-10, F-11        | F · Agenda              | «Regla de cancelación tardía»                                       | Gratis con más de 24 h; con menos, cuenta como primera falta; segunda vez no se puede, pero sí asistir; choque de horario; solo horarios abiertos |
| CP-H-14, H-13                                | F · Agenda              | Sin esos casos                                                      | Reponer en 48 h y reprogramar si la profesional no inició                                                                                         |
| CP-G-04, G-05, G-08, G-09, N-12              | G · Pago                | Un pago por sesión en USD                                           | Sesión o módulo completo, dos monedas, monto que falta, pago a medias, pagos en pausa                                                             |
| CP-H-02, H-03, H-05, H-08, H-09, H-13 a H-15 | H · Sesión              | WhatsApp para entrar, plazo por validar                             | Google Meet desde 10 minutos antes, 48 horas, seis estados nuevos                                                                                 |
| CP-I-02, H-14                                | I · Problemas           | 100 % de devolución si falta la profesional, 50 % al cancelar tarde | Se reprograma sin pagar; primera falta con 48 h para reponer                                                                                      |
| CP-J-04, J-08, J-09                          | J · Certificados        | Siempre 5 sesiones                                                  | Las sesiones de cada módulo; bloqueado si faltan                                                                                                  |
| CP-K-02, K-04, K-06                          | K · Perfil              | Saldo en USD                                                        | Saldo en Bs, nombre no válido, quién ve cada dato                                                                                                 |
| CP-H-13, H-14, G-11                          | K2, K3, K4, K6          | Reglas anteriores                                                   | Sesión no realizada, falta, módulo completo pagado, textos de privacidad                                                                          |
| CP-L-01, H-13, H-14, N-13, N-14              | L · Avisos              | 11 avisos                                                           | 14: sesión no realizada, falta y respuesta a un módulo                                                                                            |
| CP-H-03, G-09                                | E · Terapia             | WhatsApp y USD                                                      | Google Meet, Bs o ARS                                                                                                                             |
| CP-M-07, M-13, M-14, M-15                    | M · Cuenta y cobros     | Saldo en USD con tipo de cambio                                     | Monto fijo en Bs, comisión antes de confirmar, retiro que falla, foto que no sirve                                                                |
| CP-M-08 a M-11, N-14                         | M2 · Módulo             | 5 × 45 fijo, capa asignada por el equipo, editar                    | La profesional elige sesiones, minutos y capa; cada cambio es una versión nueva; devuelto con comentarios                                         |
| CP-M-27, M-28, M-30, M-33, M-34, M-37        | M3 · Agenda             | Se podía corregir «La sesión sí se hizo»                            | No se corrige; la falta pide confirmación; rojo por 48 h sin respuesta; «Abandonado» y «Sin completar»                                            |
| CP-D-08, G-08, H-14, J-08                    | O · Landing (las dos)   | 5 sesiones para todos, USD, «se cobra completa»                     | Sesiones según el módulo, sesión o módulo completo, reglas nuevas                                                                                 |

### Pantallas nuevas

| Casos                                         | Tablero                    |
| --------------------------------------------- | -------------------------- |
| CP-N-02 a N-07                                | N · Acceso y profesionales |
| CP-N-08 a N-14, N-27                          | N · Precios y módulos      |
| CP-N-01, N-15 a N-25, O-01                    | N · Métricas y pendientes  |
| CP-Q-01 a Q-04, Q-07, Q-09 a Q-11, Q-14, Q-17 | Q · Sitio de pacientes     |
| CP-Q-05 a Q-08                                | Q · Pruebas por enlace     |

## Casos que no se ven en una pantalla

Se comprueban en la app o en el servidor: CP-A-06, B-07, F-01, F-07, G-01, G-07, H-04, H-11, J-07, N-26, Q-12, Q-13 y la parte de datos de Q-16.

Lo que falta definir está en [`pendientes.md`](pendientes.md).
