# Datos sin definir y contradicciones

Al 17 de diciembre de 2026. Si una tarea depende de algo de esta lista, sepárala y pregunta. Mientras tanto, las pantallas muestran el dato entre corchetes.

## Decisiones que faltan

| Tema                           | Qué falta                                                                                                                                                                                         | Qué frena                                                          |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Arquitectura                   | Elegir el servidor y la base de datos. Propuesta sin aprobar: una sola aplicación en TypeScript con módulos separados y Postgres, y el sitio de pacientes como servicio aparte con su propia base | CP-F-01, CP-B-07, CP-J-07 y todo lo que se comparte entre personas |
| Precios                        | Precio por sesión en bolivianos y pesos argentinos                                                                                                                                                | G, N2. La pantalla se puede programar con un valor configurable    |
| Monto de la profesional        | Cuánto recibe en bolivianos por sesión                                                                                                                                                            | CP-N-27, CP-M-13                                                   |
| Pagos y retiros                | Proveedor, comisión, plazo y medio de retiro                                                                                                                                                      | CP-M-14, CP-M-15, CP-G-07                                          |
| Cancelar y pedir la devolución | No hay regla ni caso. Solo está resuelto reprogramar                                                                                                                                              | I                                                                  |
| Revisión de módulos            | Quién revisa y en cuánto tiempo                                                                                                                                                                   | CP-N-13, CP-N-14                                                   |
| Módulo «Abandonado»            | Cómo contacta el builder a su profesional                                                                                                                                                         | CP-H-16                                                            |
| WhatsApp                       | Número y horario de atención                                                                                                                                                                      | K3, O                                                              |
| Empresas                       | Correo que recibe los mensajes y plazo de respuesta                                                                                                                                               | CP-O-01                                                            |
| Pruebas psicológicas           | Licencia del BESSI, qué versión del Big Five se usa, cuánto dura el enlace y cómo se calcula cada puntaje                                                                                         | CP-Q-05 a CP-Q-08                                                  |
| Carpeta del builder            | Cuánto tiempo se conserva                                                                                                                                                                         | CP-Q-16                                                            |
| Textos legales                 | Términos, privacidad, consentimiento, aviso del Human Stack Check y edad mínima                                                                                                                   | K6, E, CP-B-02, CP-K-01                                            |
| Foto de perfil                 | Tamaño máximo                                                                                                                                                                                     | CP-M-07                                                            |
| Terapia                        | Duración, países, protocolo de ayuda y casos de prueba                                                                                                                                            | E                                                                  |

## Contradicciones en las pruebas actuales

Se encontraron al comparar los casos con las pantallas. Están sin resolver: avisa antes de cambiar lo que espera una prueba.

| Casos                                  | Qué pasa                                                                                                                                |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| CP-P-01 con CP-G-03, CP-G-10 y CP-K-04 | El primero pide que no aparezcan palabras de cripto. Los otros tres buscan «USDC» en la pantalla                                        |
| CP-H-12 con `dapp.test.tsx`            | El caso impide confirmar antes que la profesional. La prueba general usa el modo de demostración, que sí lo permite                     |
| CP-F-07                                | La prueba prepara los datos en `localStorage`. Con un servidor hay que rehacer esa preparación                                          |
| CP-Q-13 con CP-B-02                    | El builder ve el resultado de su Human Stack Check en la app, pero la app no debe guardar sus respuestas. Falta definir de dónde lo lee |

## Diferencias con la app actual

- El `README.md` principal y `src/dapp/config.ts` usan 5 sesiones de 45 minutos y un precio en USDC. Ahora cada módulo define sus sesiones y minutos (D-51) y el precio va en la moneda del builder (D-59).
- `DEMO_MODE` simula la marca de la profesional. Debe desaparecer cuando exista su panel.
- La sala de Meet es fija por profesional. Debe crearse una por sesión (R-M-03).
- El builder ya no elige profesional: elige el módulo, y lo da quien lo diseñó (D-36).
