# M · Panel de la psicóloga

Qué significa cada estado: [README](README.md).

Colores: celeste (disponible) → amarillo (reservada) → naranja (iniciada) → verde (completada) o rojo (no realizada).

## CP-M-01 · Quitar un horario disponible

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: alta
- Sección del recorrido: Psicóloga 6. Calendario y disponibilidad
- Relacionado: CC-8, R-M-02
- Origen: plan de QA (doc. 13)

**Dado** una casilla celeste,
**cuando** la psicóloga la desmarca,
**entonces** vuelve a quedar vacía y deja de aparecer para los alumnos.

## CP-M-02 · Entrar con Google

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: alta
- Sección del recorrido: Psicóloga 1. Entrar con Google
- Relacionado: R-M-01
- Origen: diseño de la psicóloga, 16/12/2026. Cambiado por decisión del 16/12/2026

**Dado** una psicóloga cuyo correo FSH ya registró en la base de datos,
**cuando** entra con Google con ese correo,
**entonces** llega a su panel, no al del alumno.

## CP-M-03 · Primer ingreso

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: alta
- Sección del recorrido: Psicóloga 1. Entrar con Google
- Relacionado: R-M-01
- Origen: diseño de la psicóloga, 16/12/2026

**Dado** una psicóloga que entra por primera vez,
**cuando** termina de ingresar con Google,
**entonces** la app le pide completar sus datos; las siguientes veces va directo a su inicio.

## CP-M-04 · Cada rol ve solo lo suyo

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: alta
- Sección del recorrido: Psicóloga 1. Entrar con Google
- Relacionado: R-A-07
- Origen: propuesto para completar el diseño, 16/12/2026. Cambiado por decisión del 16/12/2026

**Dado** una persona cuyo correo no está registrado como psicóloga,
**cuando** entra con Google o abre a mano la dirección del panel,
**entonces** solo tiene acceso como alumno y no ve ningún dato del panel.

## CP-M-05 · Completar sus datos

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: alta
- Sección del recorrido: Psicóloga 2. Completar sus datos (onboarding)
- Relacionado: R-D-06
- Origen: diseño de la psicóloga, 16/12/2026

**Dado** una psicóloga en su primer ingreso,
**cuando** completa nombre, foto, biografía e idiomas en los que atiende,
**entonces** se guardan, siguen ahí al volver a entrar y pasa a su inicio.

## CP-M-06 · Falta un dato

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: alta
- Sección del recorrido: Psicóloga 2. Completar sus datos (onboarding)
- Relacionado: CP-M-05
- Origen: propuesto para completar el diseño, 16/12/2026

**Dado** el formulario de datos,
**cuando** falta el nombre, la foto, la biografía o no hay ningún idioma,
**entonces** no avanza y señala qué falta, sin borrar lo ya escrito.

## CP-M-07 · Foto que no sirve

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: media
- Sección del recorrido: Psicóloga 2. Completar sus datos (onboarding)
- Relacionado: CP-M-05
- Origen: propuesto para completar el diseño, 16/12/2026

**Dado** el formulario de datos,
**cuando** sube un archivo que no es una imagen o es demasiado pesado,
**entonces** la app lo explica y deja elegir otro.

## CP-M-08 · Crear un módulo

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: alta
- Sección del recorrido: Psicóloga 3. Crear y editar módulos
- Relacionado: CP-D-06, CP-N-13
- Origen: diseño de la psicóloga, 16/12/2026. Cambiado por decisión del 17/12/2026

**Dado** una psicóloga con sus datos completos,
**cuando** crea un módulo con nombre, número de sesiones, duración de cada sesión, descripción corta, pautas y la capa que ella elige,
**entonces** el módulo queda «En revisión». Los alumnos lo ven cuando FSH lo publica.

## CP-M-09 · Módulo con datos no válidos

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: alta
- Sección del recorrido: Psicóloga 3. Crear y editar módulos
- Relacionado: CP-M-08
- Origen: propuesto para completar el diseño, 16/12/2026. Cambiado por decisión del 17/12/2026

**Dado** el formulario del módulo,
**cuando** deja un campo vacío, no elige la capa o pone 0 sesiones o 0 minutos,
**entonces** no se guarda y señala qué corregir.

## CP-M-10 · Crear una versión nueva del módulo

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: alta
- Sección del recorrido: Psicóloga 3. Crear y editar módulos
- Relacionado: CP-M-08, CP-N-13
- Origen: diseño de la psicóloga, 16/12/2026. Cambiado por decisión del 17/12/2026

**Dado** un módulo ya creado por ella,
**cuando** cambia cualquiera de sus campos y guarda,
**entonces** se crea una versión nueva «En revisión». La anterior se conserva igual y sigue en el catálogo hasta que FSH publique la nueva.

## CP-M-11 · Los alumnos inscritos conservan su versión

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: alta
- Sección del recorrido: Psicóloga 3. Crear y editar módulos
- Relacionado: CP-M-10, CP-J-08
- Origen: propuesto para completar el diseño, 16/12/2026. Cambiado por decisión del 16/12/2026

**Dado** un alumno a la mitad de un módulo,
**cuando** se publica una versión nueva con otro número de sesiones o duración,
**entonces** él sigue hasta el final con la versión que eligió, sin perder su avance.

## CP-M-12 · Información básica

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: media
- Sección del recorrido: Psicóloga 4. Perfil y cobros
- Relacionado: R-D-06
- Origen: diseño de la psicóloga, 16/12/2026

**Dado** una psicóloga en su perfil,
**cuando** cambia su nombre, foto, biografía o idiomas,
**entonces** se guarda y el alumno ve los datos nuevos.

## CP-M-13 · Ver su saldo

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: alta
- Sección del recorrido: Psicóloga 4. Perfil y cobros
- Relacionado: R-M-08, R-H-07, CP-N-27
- Origen: diseño de la psicóloga, 16/12/2026. Cambiado por decisión del 17/12/2026

**Dado** pagos liberados y otros todavía retenidos,
**cuando** abre «Mis cobros»,
**entonces** su saldo está en bolivianos y suma el monto fijo de cada sesión liberada, sin importar en qué moneda pagó el alumno.

## CP-M-14 · Retirar en bolivianos

- Estado: bloqueado
- Motivo: Falta elegir el servicio de retiro (offramp) y dar a cada psicóloga su propia cuenta de cobro: hoy todas cobran en una común
- Prioridad: alta
- Sección del recorrido: Psicóloga 4. Perfil y cobros
- Relacionado: R-M-08, R-H-07
- Origen: diseño de la psicóloga, 16/12/2026

**Dado** una psicóloga con saldo,
**cuando** presiona «Retirar en Bs»,
**entonces** ve cuánto recibirá en bolivianos y la comisión antes de confirmar, y el saldo baja una sola vez.

## CP-M-15 · Retiro que no se completa

- Estado: bloqueado
- Motivo: Depende del servicio de retiro (CP-M-14)
- Prioridad: alta
- Sección del recorrido: Psicóloga 4. Perfil y cobros
- Relacionado: CP-M-14
- Origen: propuesto para completar el diseño, 16/12/2026

**Dado** un retiro sin saldo suficiente o que el servicio rechaza,
**cuando** intenta retirar,
**entonces** no pierde dinero y la app explica qué pasó.

## CP-M-16 · Sesiones de la semana

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: alta
- Sección del recorrido: Psicóloga 5. Inicio: sesiones de la semana
- Relacionado: R-M-04
- Origen: diseño de la psicóloga, 16/12/2026

**Dado** sesiones programadas en varios días,
**cuando** abre su inicio,
**entonces** ve la semana apilada por día, con el día de hoy por defecto.

## CP-M-17 · Día sin sesiones

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: media
- Sección del recorrido: Psicóloga 5. Inicio: sesiones de la semana
- Relacionado: CP-M-16
- Origen: propuesto para completar el diseño, 16/12/2026

**Dado** un día sin sesiones,
**cuando** abre su inicio,
**entonces** ve un mensaje claro y puede mirar los otros días.

## CP-M-18 · Horas en su zona

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: alta
- Sección del recorrido: Psicóloga 5. Inicio: sesiones de la semana
- Relacionado: CP-F-04
- Origen: propuesto para completar el diseño, 16/12/2026

**Dado** un alumno en otro país,
**cuando** la psicóloga ve la sesión en su inicio o en el calendario,
**entonces** la hora está en la zona de ella y coincide con la del alumno.

## CP-M-19 · Abrir el calendario

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: alta
- Sección del recorrido: Psicóloga 6. Calendario y disponibilidad
- Relacionado: R-M-02
- Origen: diseño de la psicóloga, 16/12/2026

**Dado** su pantalla de inicio,
**cuando** hace clic en el icono de calendario,
**entonces** ve la semana en una cuadrícula de días y horas.

## CP-M-20 · Marcar disponible (celeste)

- Estado: automático
- Resultado hoy: **falla (error conocido)**. Falta programar la regla de colores. Aquí se prueba la regla; la pantalla se prueba al construirla
- Prueba: `panel-psicologa.test.ts`
- Prioridad: alta
- Sección del recorrido: Psicóloga 6. Calendario y disponibilidad
- Relacionado: R-M-02, CP-F-10
- Origen: diseño de la psicóloga, 16/12/2026

**Dado** una casilla vacía,
**cuando** la marca como disponible,
**entonces** queda en celeste y el alumno puede elegirla.

## CP-M-21 · Casillas que no se tocan

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: alta
- Sección del recorrido: Psicóloga 6. Calendario y disponibilidad
- Relacionado: CP-M-20
- Origen: propuesto para completar el diseño, 16/12/2026

**Dado** una casilla ya reservada o de una hora pasada,
**cuando** intenta cambiar su disponibilidad,
**entonces** la app no lo permite, para no dejar a un alumno sin sesión.

## CP-M-22 · El alumno reserva (amarillo)

- Estado: automático
- Resultado hoy: **falla (error conocido)**. Falta programar la regla de colores. Aquí se prueba la regla; la pantalla se prueba al construirla
- Prueba: `panel-psicologa.test.ts`
- Prioridad: alta
- Sección del recorrido: Psicóloga 6. Calendario y disponibilidad
- Relacionado: CP-G-02, CP-F-01
- Origen: diseño de la psicóloga, 16/12/2026

**Dado** una casilla celeste,
**cuando** un alumno la elige y la paga,
**entonces** pasa a amarillo y nadie más puede elegirla.

## CP-M-23 · La reserva se mueve (vuelve a celeste)

- Estado: automático
- Resultado hoy: **falla (error conocido)**. Falta programar la regla de colores. Aquí se prueba la regla; la pantalla se prueba al construirla
- Prueba: `panel-psicologa.test.ts`
- Prioridad: alta
- Sección del recorrido: Psicóloga 6. Calendario y disponibilidad
- Relacionado: CP-F-02, CP-F-03
- Origen: diseño de la psicóloga, 16/12/2026. Cambiado por decisión del 17/12/2026

**Dado** una casilla amarilla,
**cuando** el alumno la reprograma antes de la hora,
**entonces** esa casilla vuelve a celeste y la nueva queda en amarillo.

## CP-M-24 · Iniciar la sesión (naranja)

- Estado: automático
- Resultado hoy: **falla (error conocido)**. Falta programar la regla de colores. Aquí se prueba la regla; la pantalla se prueba al construirla
- Prueba: `panel-psicologa.test.ts`
- Prioridad: alta
- Sección del recorrido: Psicóloga 7. Estados de la sesión
- Relacionado: CP-H-06
- Origen: diseño de la psicóloga, 16/12/2026

**Dado** una sesión reservada,
**cuando** la marca como iniciada entre 5 min antes y 5 min después de la hora,
**entonces** pasa a naranja y el alumno ve que empezó.

## CP-M-25 · Iniciar fuera del margen

- Estado: automático
- Resultado hoy: **falla (error conocido)**. Falta programar la regla de colores. Aquí se prueba la regla; la pantalla se prueba al construirla
- Prueba: `panel-psicologa.test.ts`
- Prioridad: alta
- Sección del recorrido: Psicóloga 7. Estados de la sesión
- Relacionado: CP-M-24
- Origen: diseño de la psicóloga, 16/12/2026

**Dado** una sesión reservada,
**cuando** intenta marcarla más de 5 min antes o más de 5 min después,
**entonces** la app no lo permite.

## CP-M-26 · El alumno la completa (verde)

- Estado: automático
- Resultado hoy: **falla (error conocido)**. Falta programar la regla de colores. Aquí se prueba la regla; la pantalla se prueba al construirla
- Prueba: `panel-psicologa.test.ts`
- Prioridad: alta
- Sección del recorrido: Psicóloga 7. Estados de la sesión
- Relacionado: CP-H-07
- Origen: diseño de la psicóloga, 16/12/2026

**Dado** una sesión en naranja,
**cuando** el alumno la marca como completada,
**entonces** pasa a verde.

## CP-M-27 · La psicóloga no la inició (rojo)

- Estado: automático
- Resultado hoy: **falla (error conocido)**. Falta programar la regla de colores. Aquí se prueba la regla; la pantalla se prueba al construirla
- Prueba: `panel-psicologa.test.ts`
- Prioridad: alta
- Sección del recorrido: Psicóloga 7. Estados de la sesión
- Relacionado: CP-H-13, RN-04
- Origen: diseño de la psicóloga, 16/12/2026

**Dado** una sesión reservada que nadie marcó,
**cuando** pasan más de 5 min de la hora,
**entonces** pasa a rojo sola.

## CP-M-28 · El alumno no se presentó (rojo)

- Estado: automático
- Resultado hoy: **falla (error conocido)**. Falta programar la regla de colores. Aquí se prueba la regla; la pantalla se prueba al construirla
- Prueba: `panel-psicologa.test.ts`
- Prioridad: alta
- Sección del recorrido: Psicóloga 7. Estados de la sesión
- Relacionado: RN-03
- Origen: diseño de la psicóloga, 16/12/2026. Cambiado por decisión del 16/12/2026

**Dado** una sesión en naranja,
**cuando** la psicóloga marca que el alumno no se presentó,
**entonces** pasa a rojo y el alumno no puede completarla.

## CP-M-29 · No saltarse pasos

- Estado: automático
- Resultado hoy: **falla (error conocido)**. Falta programar la regla de colores. Aquí se prueba la regla; la pantalla se prueba al construirla
- Prueba: `panel-psicologa.test.ts`
- Prioridad: alta
- Sección del recorrido: Psicóloga 7. Estados de la sesión
- Relacionado: CP-H-12
- Origen: diseño de la psicóloga, 16/12/2026

**Dado** una casilla sin reserva o una sesión sin iniciar,
**cuando** se intenta iniciarla o completarla,
**entonces** no cambia: solo se avanza de celeste a amarillo, naranja y verde o rojo.

## CP-M-30 · El alumno no responde en 48 h

- Estado: automático
- Resultado hoy: **falla (error conocido)**. Falta programar la regla de colores. Aquí se prueba la regla; la pantalla se prueba al construirla. Liberar el pago a las 48 h necesita un servidor
- Prueba: `panel-psicologa.test.ts`
- Prioridad: alta
- Sección del recorrido: Psicóloga 7. Estados de la sesión
- Relacionado: CP-H-02, CP-J-09, RN-06
- Origen: propuesto para completar el diseño, 16/12/2026. Cambiado por decisión del 16/12/2026

**Dado** una sesión en naranja,
**cuando** pasan 48 h sin que el alumno la complete ni reporte un problema,
**entonces** el pago se libera, la casilla queda en rojo y ya no puede completarla.

## CP-M-31 · Detalle de la sesión

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: alta
- Sección del recorrido: Psicóloga 8. Detalle de la sesión y perfil del alumno
- Relacionado: R-M-04
- Origen: diseño de la psicóloga, 16/12/2026

**Dado** una sesión en el calendario,
**cuando** hace clic en ella,
**entonces** ve alumno, módulo, número de sesión, fecha, hora y estado.

## CP-M-32 · Ir al perfil del alumno

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: alta
- Sección del recorrido: Psicóloga 8. Detalle de la sesión y perfil del alumno
- Relacionado: CP-M-33
- Origen: diseño de la psicóloga, 16/12/2026

**Dado** el detalle de una sesión,
**cuando** hace clic en el icono del alumno,
**entonces** se abre el perfil de ese alumno y puede volver al calendario.

## CP-M-33 · Perfil del alumno

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: alta
- Sección del recorrido: Psicóloga 8. Detalle de la sesión y perfil del alumno
- Relacionado: R-M-04, CP-K-05
- Origen: diseño de la psicóloga, 16/12/2026. Cambiado por decisión del 16/12/2026

**Dado** un alumno con módulos en curso y terminados,
**cuando** la psicóloga abre su perfil,
**entonces** ve nombre, profesión, edad, módulo actual y módulos pasados; los abandonados aparecen como «Abandonado».

## CP-M-34 · Perfil con datos vacíos

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: media
- Sección del recorrido: Psicóloga 8. Detalle de la sesión y perfil del alumno
- Relacionado: CP-M-33
- Origen: propuesto para completar el diseño, 16/12/2026

**Dado** un alumno que no completó su profesión o edad, o sin módulos pasados,
**cuando** la psicóloga abre su perfil,
**entonces** ve «Sin completar» o «Ninguno todavía», no un espacio vacío.

## CP-M-35 · Solo sus alumnos

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: alta
- Sección del recorrido: Psicóloga 8. Detalle de la sesión y perfil del alumno
- Relacionado: CC-2, R-A-07
- Origen: propuesto para completar el diseño, 16/12/2026

**Dado** un alumno que nunca reservó con ella,
**cuando** la psicóloga abre a mano la dirección de su perfil,
**entonces** no ve ningún dato.

## CP-M-36 · Sin resultados de tests

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: alta
- Sección del recorrido: Psicóloga 8. Detalle de la sesión y perfil del alumno
- Relacionado: D-35, CP-B-07
- Origen: propuesto para completar el diseño, 16/12/2026. Cambiado por decisión del 16/12/2026

**Dado** un alumno que ya hizo el BESSI y el Big Five,
**cuando** la psicóloga abre su perfil,
**entonces** no aparecen respuestas, puntajes ni informes: están en el sistema externo, no en la base de datos de la app.

## CP-M-37 · Registrar que el alumno faltó

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: alta
- Sección del recorrido: Psicóloga 7. Estados de la sesión
- Relacionado: CP-M-28, CP-H-14
- Origen: decisión del 16/12/2026

**Dado** una sesión en naranja,
**cuando** la psicóloga presiona «El alumno no se presentó» y lo confirma,
**entonces** queda registrado con la hora y el alumno recibe su opción de reprogramar.
