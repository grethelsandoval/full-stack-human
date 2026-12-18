# Plan de la plataforma

Todo agente del build `plataforma` lee este archivo antes de empezar. Los issues dicen qué construir; aquí están las reglas que comparten. Si algo no coincide: manda el caso de `qa/casos/`, luego la pregunta respondida de la sección 7, luego `docs/decisiones.md`, luego el prototipo.

## 1. Objetivo

Pasar de la app de prueba, que guarda todo en el navegador, a la plataforma completa: app del builder, panel de la profesional, administración y sitio de pacientes, con los 162 casos de `qa/casos/` y las pantallas de `docs/prototipos/`.

## 2. Arquitectura

```
            SITIO DE LA APP                          SITIO DE PACIENTES
 src/      landing, builder, profesional, admin     pacientes/src/
 api/      una función que recibe todo /api/*       pacientes/api/
 servidor/ casos de uso                             pacientes/servidor/
    |                                                  |
 Supabase 1: cuentas, agenda, pagos, módulos,       Supabase 2: check, pruebas,
 certificados, avisos, registro de accesos          puntajes, notas
                 \____ compartido/: mensajes firmados ____/
```

- Un repositorio, dos proyectos de Vercel y dos de Supabase. El segundo sitio es un *workspace* de npm en `pacientes/`.
- Entre los dos sitios viajan solo: código del builder, qué profesional lo atiende, altas y bajas, estado y fecha de cada prueba, y registros de acceso. Aparte, el navegador lleva pases firmados de corta duración: el del check y el de vinculación de la profesional. Ninguno tiene las claves del otro.
- El navegador nunca escribe en la base. Todo pasa por `/api`. Las tablas tienen RLS activado **sin políticas**: con la clave pública no se lee ni se escribe nada.

| Carpeta | Qué va |
| --- | --- |
| `src/dominio/` | Reglas puras: sin red, sin base y sin `Date.now()`. La hora entra como argumento |
| `servidor/<módulo>.ts` | Casos de uso. Reciben `Contexto` (base, reloj, identidad, pasarela, correo, archivos) |
| `servidor/<módulo>.rutas.ts` | Rutas HTTP: valida la entrada, exige el rol y llama al caso de uso |
| `servidor/comun/` | Base de datos, errores, historial, cola de avisos |
| `src/dapp/` | App del builder. `paginas/` son las rutas; `screens/`, las vistas; `datos/`, de dónde salen los datos |
| `src/profesional/`, `src/admin/` | Paneles, en `/profesional` y `/admin` |
| `compartido/` | Contrato y firma entre los dos sitios |
| `supabase/app/migrations/`, `supabase/pacientes/migrations/` | SQL de cada base |
| `pruebas/` | Ayudas de prueba |

## 3. Reglas técnicas

- **Permisos en el servidor.** Cada ruta declara su rol y comprueba que el dato sea de quien lo pide. Ocultar un botón no protege nada.
- **Dinero y agenda en una transacción.** Dos peticiones a la vez no pueden reservar la misma hora, cobrar dos veces ni liberar dos veces: se garantiza con restricciones de la base, no con una consulta previa.
- **Dinero en enteros** (centavos) con su moneda. Nunca se suman monedas distintas.
- **Fechas en UTC** con zona horaria. La app las muestra en la zona de quien mira. Las métricas usan `America/La_Paz`.
- **Servicios externos detrás de un conector** con una versión simulada: pagos, correo y archivos. Sin clave configurada se usa la simulada, que no envía ni cobra nada. Excepción: en un sitio publicado, sin `PAGOS_SIMULADOS=si`, cobrar falla; nadie debe creer que pagó.
- **Errores** con código estable y mensaje en español. No muestran detalles internos ni se registran datos personales en los logs.
- **Migraciones** solo hacia adelante. Cada tarea usa el archivo que indica su issue. Una migración que borre o transforme datos guardados no se aplica sin el visto bueno del usuario.
- **Dependencias:** las instala la tarea `cimientos`. Si falta otra, explica por qué en el PR.

## 4. Pruebas

- Reglas: Vitest sobre la función pura, con los límites exactos (un segundo antes y después).
- Servidor: Postgres en memoria (PGlite) con las migraciones reales, usando `pruebas/entorno.ts`. No se conecta a ningún Supabase.
- Pantallas: Testing Library, por rol y texto visible. Los paneles se prueban contra el servidor en memoria.
- Solo datos inventados: «Builder Ejemplo», «Profesional 1», correos de `ejemplo.com`.
- Las pruebas compartidas se separan por grupo en la tarea `partir-app`. Si tu cambio hace pasar un `it.fails` de un archivo tuyo, cámbialo a `it`. Si es de otro archivo, cambia solo esa línea y dilo en el PR.
- Nadie cambia lo que espera una prueba, salvo lo aprobado en P1 (sección 7).

## 5. Diseño

Referencia: `docs/prototipos/`. Léelo con su README. El panel izquierdo de cada tablero explica el flujo y **no se programa**.

- Cada pantalla tiene sus estados: cargando, vacío, error con «Reintentar» y los de «Si algo sale distinto».
- Los tableros son de escritorio (1440 × 900). Toda pantalla también debe funcionar a 375 px, sin desplazamiento horizontal.
- Colores de capa: Runtime menta, API celeste, Merge lima, Firewall coral y Fork amarillo, como en los tableros. Están en `--ui-capa-*`.
- El estado lleva texto, no solo color. Se usa con teclado y lector de pantalla, y respeta «reducir movimiento».
- Usa los componentes y colores de la tarea `estilo-app`. Los estilos propios van en el archivo `.css` de tu pantalla.
- Lo que está entre corchetes en un tablero, como `[PRECIO]`, no está definido. Si tiene valor en la base, se muestra; si no, se omite o dice «Por definir». Nunca se inventa.

Palabras: «tu profesional», «sesiones individuales», «pago protegido», «certificado verificable». Nunca: escrow, USDC, wallet, blockchain, red de prueba.

## 6. Seguridad y publicación

- El repositorio es público: sin claves, correos reales, nombres de profesionales nuevos ni datos de pacientes.
- Ningún agente se conecta a una base, cuenta o servicio real.
- **Publicar no debe romper la app actual.** Mientras no exista `VITE_SUPABASE_URL`, `/app` sigue en el modo de prueba de hoy. Los paneles y el sitio de pacientes muestran «Disponible pronto».
- Las respuestas del check, los puntajes y las notas nunca pasan por el servidor de la app: el navegador las envía directo al sitio de pacientes con un pase de corta duración.

## 7. Decisiones

Respondidas el 17 de diciembre de 2026: se aceptaron todas las recomendaciones. Son las reglas de este build. Cada tarea afectada lleva su número.

| N.º | Pregunta | Respuesta aprobada |
| --- | --- | --- |
| P1 | ¿Se corrigen las pruebas que se contradicen? | Sí. Manda CP-P-01 sobre «USDC» y «escrow» en CP-G-03, CP-G-10, CP-K-04 y `dapp.test.tsx`. Manda CP-H-12 sobre el modo de demostración. CP-F-07 cambia solo su preparación. Las pruebas de la landing anterior se reemplazan por las del tablero O |
| P2 | ¿La plataforma nueva deja de usar la billetera y el escrow actuales? | Sí. Se usa un conector de pagos simulado hasta elegir proveedor. El certificado se comprueba en la página de FSH, sin blockchain |
| P3 | ¿Cuánto se guarda el horario mientras paga? | 15 minutos. Si el pago llega tarde y la hora ya no está, el dinero queda protegido y elige otra |
| P4 | ¿El módulo completo tiene descuento? | No: precio por sesión × número de sesiones |
| P5 | ¿Cuánto cobra la profesional por sesiones que el builder perdió o abandonó? | Su monto fijo por cada sesión cuyo pago se libera, también si no se dio |
| P6 | ¿Qué puede decidir administración en un reporte? | Liberar, devolver o reprogramar. No dividir. Mientras se revisa, el plazo de 48 h se detiene |
| P7 | ¿Qué pasa al borrar la cuenta? | No se puede con sesiones pagadas pendientes. Se borran los datos personales y se pide el borrado al sitio de pacientes. Los pagos quedan sin nombre. Sus certificados dejan de ser válidos |
| P8 | ¿El sitio de pacientes muestra el nombre del builder? | Sí, lo pide a la app al abrir la lista y no lo guarda |
| P9 | ¿A dónde llegan los mensajes de empresas? | A «Por resolver», en administración. Sin correo por ahora |
| P10 | ¿Por dónde llegan los avisos? | App y correo. El correo queda apagado hasta elegir proveedor |
| P11 | ¿Se publica la landing nueva? | Sí, al terminar el build |
| P12 | ¿En qué fecha cuentan las métricas el dinero liberado? | En la que se liberó, no en la que se pagó |
| P13 | ¿La landing avisa que el pago también se libera si el builder falta y no repone la sesión? | No |
| P14 | ¿Cómo sabe el sitio de pacientes qué cuenta de Google es de cada profesional? | Con un pase firmado de un solo uso que ella pide desde su panel de la app. No viaja ningún correo entre sitios |

Valores aprobados. Van en un solo archivo de configuración:

- La falta se puede registrar desde 15 minutos después de la hora y hasta que el builder confirme o pasen las 48 h.
- El builder puede confirmar desde que la profesional inicia la sesión.
- Una sesión que la profesional no inició se reprograma sin fecha límite.
- Con pago por sesión, la oportunidad de reponer es una por sesión. Con módulo completo, las faltas se cuentan en todo el módulo.
- Horarios de lunes a viernes, como dice CP-F-06. Dos sesiones de la misma profesional no se cruzan.
- Un correo tiene un solo rol. La primera persona de administración se agrega a mano en la base.
- El enlace de pruebas vence a las 24 h. La foto pesa hasta 5 MB.

## 8. Fuera de este build

| Qué | Falta |
| --- | --- |
| Cobros reales, retiros y retiros fallidos (CP-G-07, CP-M-14, CP-M-15 y la parte de retiros de CP-N-23) | Elegir proveedor |
| BESSI y Big Five: preguntas y puntajes (CP-Q-05, CP-Q-07) | Licencia, versión y forma de calcular |
| Plazo para conservar la carpeta (CP-Q-16) | Definición legal |
| Terapia (tablero E) | Casos de prueba, textos legales y protocolo de ayuda |
| Cambio o cancelación por parte de la profesional (F2) y cancelar con devolución | Regla y casos |
| Sala de Meet nueva por sesión (CP-H-04 se prueba a mano con la sala fija) | Conectar Google Calendar |

En las pantallas no se muestran botones que no hacen nada: lo que queda fuera se omite.
