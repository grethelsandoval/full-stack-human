# N · Administración

Qué significa cada estado: [README](README.md).

## CP-N-01 · Resolver una disputa

- Estado: bloqueado
- Motivo: Falta el panel de administración
- Prioridad: alta
- Sección del recorrido: Administración 6. Por resolver
- Relacionado: RN-07, RN-08, CP-N-31, CP-N-32
- Origen: plan de QA (doc. 13)

**Dado** una disputa abierta,
**cuando** el equipo la resuelve,
**entonces** el dinero se mueve según la decisión y ambas partes reciben aviso.

## CP-N-02 · Entrar como administrador

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: alta
- Sección del recorrido: Administración 1. Acceso
- Relacionado: R-A-07, R-N-02
- Origen: propuesto para completar el panel, 17/12/2026

**Dado** una persona cuyo correo está registrado como administración,
**cuando** entra con Google,
**entonces** llega al panel de administración.

## CP-N-03 · Quién no puede entrar

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: alta
- Sección del recorrido: Administración 1. Acceso
- Relacionado: CP-M-04
- Origen: propuesto para completar el panel, 17/12/2026

**Dado** un alumno o una psicóloga,
**cuando** abre a mano la dirección del panel de administración,
**entonces** no entra y no ve ningún dato.

## CP-N-04 · Dar de alta a una psicóloga

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: alta
- Sección del recorrido: Administración 2. Psicólogas
- Relacionado: CP-M-02, CP-M-03
- Origen: pedido del equipo, 17/12/2026

**Dado** un administrador,
**cuando** registra el correo de Google de una psicóloga,
**entonces** ella aparece como «Invitada», puede entrar a su panel y pasa a «Activa» al completar sus datos.

## CP-N-05 · Correo no válido o repetido

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: alta
- Sección del recorrido: Administración 2. Psicólogas
- Relacionado: CP-N-04
- Origen: propuesto para completar el panel, 17/12/2026

**Dado** el formulario de alta,
**cuando** escribe un correo mal formado o ya registrado como psicóloga,
**entonces** no se guarda y la app explica por qué.

## CP-N-06 · Dar de baja a una psicóloga

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: alta
- Sección del recorrido: Administración 2. Psicólogas
- Relacionado: CP-N-07, CP-Q-04
- Origen: propuesto para completar el panel, 17/12/2026

**Dado** una psicóloga activa,
**cuando** el administrador la da de baja y lo confirma,
**entonces** ya no puede entrar ni recibir reservas, y se conserva su historial.

## CP-N-07 · Baja con sesiones pendientes

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: alta
- Sección del recorrido: Administración 2. Psicólogas
- Relacionado: CP-N-06, CP-N-29, CP-N-30
- Origen: propuesto para completar el panel, 17/12/2026. Cambió el 18/12/2026 por la baja programada (D-68)

**Dado** una psicóloga con sesiones pagadas que aún no ocurren,
**cuando** el administrador la da de baja y lo confirma,
**entonces** queda en «Baja programada»: la app muestra cuáles son esas sesiones, ella las sigue dando, no recibe reservas nuevas y su módulo deja de aparecer en el catálogo.

## CP-N-08 · Fijar el precio por moneda

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: alta
- Sección del recorrido: Administración 3. Precios y monedas
- Relacionado: CP-G-09, CP-G-10, CP-N-25
- Origen: pedido del equipo, 17/12/2026

**Dado** un administrador,
**cuando** cambia el precio de la sesión en bolivianos o en pesos argentinos y lo confirma,
**entonces** se usa en los pagos nuevos de todos los módulos. El precio de la otra moneda y lo ya pagado no cambian.

## CP-N-09 · Precio no válido

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: alta
- Sección del recorrido: Administración 3. Precios y monedas
- Relacionado: CP-N-08
- Origen: propuesto para completar el panel, 17/12/2026

**Dado** el formulario de precios,
**cuando** deja el precio vacío o escribe cero, un número negativo o letras,
**entonces** no se guarda, sigue el precio anterior y señala qué corregir.

## CP-N-10 · Activar una moneda

- Estado: automático
- Resultado hoy: **falla (error conocido)**. Falta programar la regla de monedas. Aquí se prueba la regla; la pantalla se prueba al construirla
- Prueba: `panel-admin.test.ts`
- Prioridad: alta
- Sección del recorrido: Administración 3. Precios y monedas
- Relacionado: CP-N-08, CP-G-09
- Origen: pedido del equipo, 17/12/2026

**Dado** una moneda desactivada: bolivianos o pesos argentinos,
**cuando** el administrador la activa,
**entonces** el alumno puede pagar con ella. Si no tiene precio, no se puede activar.

## CP-N-11 · Desactivar una moneda

- Estado: automático
- Resultado hoy: **falla (error conocido)**. Falta programar la regla de monedas. Aquí se prueba la regla; la pantalla se prueba al construirla
- Prueba: `panel-admin.test.ts`
- Prioridad: alta
- Sección del recorrido: Administración 3. Precios y monedas
- Relacionado: CP-G-10
- Origen: pedido del equipo, 17/12/2026

**Dado** dos monedas activas,
**cuando** el administrador desactiva una,
**entonces** deja de aparecer en los pagos nuevos. Los pagos hechos con ella siguen su curso.

## CP-N-12 · Ninguna moneda activa

- Estado: automático
- Resultado hoy: **falla (error conocido)**. Falta programar la regla de monedas. Aquí se prueba la regla; la pantalla se prueba al construirla
- Prueba: `panel-admin.test.ts`
- Prioridad: alta
- Sección del recorrido: Administración 3. Precios y monedas
- Relacionado: CP-N-11
- Origen: propuesto para completar el panel, 17/12/2026

**Dado** las dos monedas desactivadas,
**cuando** un alumno llega al pago,
**entonces** ve que los pagos están en pausa y no se le cobra nada.

## CP-N-13 · Revisar y publicar un módulo

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: alta
- Sección del recorrido: Administración 4. Módulos
- Relacionado: CP-M-08, CP-M-10, R-N-07
- Origen: decisión del equipo, 17/12/2026

**Dado** un módulo o una versión nueva que envió una psicóloga,
**cuando** el administrador la revisa y la publica,
**entonces** aparece en el catálogo con la capa que eligió la psicóloga. El administrador no puede cambiar la capa.

## CP-N-14 · Devolver un módulo con comentarios

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: alta
- Sección del recorrido: Administración 4. Módulos
- Relacionado: CP-N-13
- Origen: propuesto para completar el panel, 17/12/2026

**Dado** un módulo en revisión,
**cuando** el administrador lo devuelve y escribe qué corregir,
**entonces** no se publica, la psicóloga ve el comentario y puede enviarlo otra vez.

## CP-N-15 · Cuántas psicólogas hay

- Estado: automático
- Resultado hoy: **falla (error conocido)**. Falta programar el cálculo. Aquí se prueba la regla; la pantalla se prueba al construirla
- Prueba: `panel-admin.test.ts`
- Prioridad: alta
- Sección del recorrido: Administración 5. Métricas
- Relacionado: R-N-04
- Origen: pedido del equipo, 17/12/2026

**Dado** psicólogas invitadas, activas y dadas de baja,
**cuando** el administrador abre las métricas,
**entonces** el número principal cuenta solo las activas.

## CP-N-16 · Cuántas sesiones se dieron

- Estado: automático
- Resultado hoy: **falla (error conocido)**. Falta programar el cálculo. Aquí se prueba la regla; la pantalla se prueba al construirla
- Prueba: `panel-admin.test.ts`
- Prioridad: alta
- Sección del recorrido: Administración 5. Métricas
- Relacionado: CP-H-02, CP-H-15
- Origen: pedido del equipo, 17/12/2026

**Dado** sesiones confirmadas, sin respuesta en 48 h, con falta, no iniciadas y por venir,
**cuando** el administrador abre las métricas,
**entonces** cuenta las que la psicóloga inició y se pagaron, incluso si el alumno no respondió. No cuenta las faltas ni las no iniciadas.

## CP-N-17 · Cuántos completaron el onboarding

- Estado: automático
- Resultado hoy: **falla (error conocido)**. Falta programar el cálculo. Aquí se prueba la regla; la pantalla se prueba al construirla
- Prueba: `panel-admin.test.ts`
- Prioridad: alta
- Sección del recorrido: Administración 5. Métricas
- Relacionado: CP-B-03, CP-B-04
- Origen: pedido del equipo, 17/12/2026

**Dado** alumnos con el Human Stack Check terminado, a medias o sin empezar,
**cuando** el administrador abre las métricas,
**entonces** cuenta solo a quienes lo terminaron.

## CP-N-18 · Cuántos alumnos inscritos

- Estado: automático
- Resultado hoy: **falla (error conocido)**. Falta programar el cálculo. Aquí se prueba la regla; la pantalla se prueba al construirla
- Prueba: `panel-admin.test.ts`
- Prioridad: alta
- Sección del recorrido: Administración 5. Métricas
- Relacionado: CP-G-08
- Origen: pedido del equipo, 17/12/2026

**Dado** alumnos con varios pagos, con uno y sin ninguno,
**cuando** el administrador abre las métricas,
**entonces** cuenta una sola vez a cada alumno que pagó al menos una sesión.

## CP-N-19 · Cuántos están tomando módulos

- Estado: automático
- Resultado hoy: **falla (error conocido)**. Falta programar el cálculo. Aquí se prueba la regla; la pantalla se prueba al construirla
- Prueba: `panel-admin.test.ts`
- Prioridad: alta
- Sección del recorrido: Administración 5. Métricas
- Relacionado: CP-H-16, CP-J-03
- Origen: pedido del equipo, 17/12/2026

**Dado** alumnos con módulos en curso, terminados y abandonados,
**cuando** el administrador abre las métricas,
**entonces** cuenta una sola vez a cada alumno con al menos un módulo en curso.

## CP-N-20 · Filtrar por fechas

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: media
- Sección del recorrido: Administración 5. Métricas
- Relacionado: CP-N-16
- Origen: propuesto para completar el panel, 17/12/2026

**Dado** las métricas abiertas,
**cuando** elige un rango de fechas,
**entonces** las sesiones, los pagos y las faltas se calculan solo con ese rango, en la hora de Bolivia.

## CP-N-21 · Dinero, faltas y módulos

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: media
- Sección del recorrido: Administración 5. Métricas
- Relacionado: CP-N-08, CP-H-16
- Origen: propuesto para completar el panel, 17/12/2026

**Dado** actividad en la plataforma,
**cuando** el administrador abre las métricas,
**entonces** ve el dinero retenido y liberado por moneda, las faltas, los módulos abandonados y los certificados emitidos. Nunca suma monedas distintas.

## CP-N-22 · Métricas sin datos sensibles

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: alta
- Sección del recorrido: Administración 5. Métricas
- Relacionado: CP-Q-12, CP-M-36
- Origen: propuesto para completar el panel, 17/12/2026

**Dado** un administrador,
**cuando** revisa cualquier pantalla del panel,
**entonces** no ve respuestas, puntajes, informes ni notas de ningún alumno.

## CP-N-23 · Pagos y retiros fallidos

- Estado: bloqueado
- Motivo: Falta elegir el servicio de pagos y retiros en Bs y ARS
- Prioridad: alta
- Sección del recorrido: Administración 6. Por resolver
- Relacionado: CP-M-15, R-G-05
- Origen: propuesto para completar el panel, 17/12/2026

**Dado** un pago o un retiro que falló,
**cuando** el administrador abre «Por resolver»,
**entonces** ve de quién es, el monto, la moneda y el motivo.

## CP-N-24 · Sesiones sin iniciar

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: media
- Sección del recorrido: Administración 6. Por resolver
- Relacionado: CP-M-27, CP-I-02
- Origen: propuesto para completar el panel, 17/12/2026

**Dado** una sesión que la psicóloga no inició a tiempo,
**cuando** el administrador abre «Por resolver»,
**entonces** la ve en la lista hasta que el alumno la reprograma. Nadie puede cambiarla a «iniciada».

## CP-N-25 · Historial de cambios

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: alta
- Sección del recorrido: Administración 7. Historial y datos
- Relacionado: R-P-05
- Origen: propuesto para completar el panel, 17/12/2026

**Dado** un cambio de precio o moneda, un alta, una baja o un módulo publicado,
**cuando** el administrador abre el historial,
**entonces** ve quién lo hizo, cuándo, y el valor anterior y el nuevo. Nadie puede borrar ni editar el historial.

## CP-N-26 · Los mismos datos en las tres partes

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: alta
- Sección del recorrido: Administración 7. Historial y datos
- Relacionado: CP-F-07, R-P-01
- Origen: pedido del equipo, 17/12/2026

**Dado** un cambio hecho en el panel de administración, el de la psicóloga o la app del alumno,
**cuando** otra parte abre esa información,
**entonces** ve el dato nuevo, porque las tres usan la misma base de datos.

## CP-N-27 · Fijar cuánto cobra la psicóloga

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: alta
- Sección del recorrido: Administración 3. Precios y monedas
- Relacionado: CP-N-08, CP-M-13
- Origen: decisión del 17/12/2026

**Dado** un administrador,
**cuando** cambia el monto en bolivianos que recibe la psicóloga por sesión y lo confirma,
**entonces** se aplica a las sesiones que se paguen desde ese momento. Las ya pagadas conservan el monto anterior.

## CP-N-28 · Ficha de una psicóloga

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: media
- Sección del recorrido: Administración 2. Psicólogas
- Relacionado: CP-N-07, CP-N-26
- Origen: pantalla aprobada el 18/12/2026 (prototipo N4)

**Dado** una psicóloga registrada,
**cuando** el administrador abre su ficha desde la lista de psicólogas,
**entonces** ve sus módulos y su estado, las sesiones pagadas que faltan, los alumnos que acompaña y sus cobros en bolivianos. No ve pruebas, puntajes ni notas.

## CP-N-29 · Cancelar la baja programada

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: media
- Sección del recorrido: Administración 2. Psicólogas
- Relacionado: CP-N-07
- Origen: decisión del 18/12/2026 (D-68)

**Dado** una psicóloga en «Baja programada»,
**cuando** el administrador cancela la baja,
**entonces** vuelve a estar activa, recibe reservas nuevas y su módulo vuelve al catálogo. Queda en el historial de cambios.

## CP-N-30 · La baja se completa sola

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: alta
- Sección del recorrido: Administración 2. Psicólogas
- Relacionado: CP-N-07, CP-N-06, CP-Q-04
- Origen: decisión del 18/12/2026 (D-68)

**Dado** una psicóloga en «Baja programada»,
**cuando** termina su última sesión pagada pendiente,
**entonces** la baja se completa sola: ya no puede entrar a su panel ni al sitio de pacientes, y se conserva su historial.

## CP-N-31 · Pedir la versión de la psicóloga

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: alta
- Sección del recorrido: Administración 6. Por resolver
- Relacionado: CP-N-01, CP-I-01
- Origen: decisión del 18/12/2026 (D-69)

**Dado** un alumno que reporta un problema con una sesión,
**cuando** se abre el reporte,
**entonces** la psicóloga recibe un aviso para dar su versión y tiene 48 h. Mientras tanto, el administrador ve el reporte, pero no puede decidir.

## CP-N-32 · La psicóloga no responde

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: alta
- Sección del recorrido: Administración 6. Por resolver
- Relacionado: CP-N-01, CP-N-31
- Origen: decisión del 18/12/2026 (D-69)

**Dado** un reporte en el que la psicóloga no respondió en 48 h,
**cuando** el administrador lo abre,
**entonces** puede decidir con lo que hay: devolver el pago, liberarlo o reprogramar la sesión, sin dividir el pago.

## CP-N-33 · Decidir sin motivo

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: media
- Sección del recorrido: Administración 6. Por resolver
- Relacionado: CP-N-01
- Origen: pantalla aprobada el 18/12/2026 (prototipo N5)

**Dado** un reporte listo para decidir,
**cuando** el administrador confirma sin elegir una decisión o sin escribir el motivo,
**entonces** la app no guarda nada y le pide las dos cosas.

## CP-N-34 · El plazo se detiene durante la revisión

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: alta
- Sección del recorrido: Administración 6. Por resolver
- Relacionado: CP-H-02, CP-N-01
- Origen: decisión del 18/12/2026 (D-69)

**Dado** una sesión reportada antes de que se libere su pago,
**cuando** pasan 48 h mientras se revisa,
**entonces** el pago sigue protegido hasta que el administrador decide.

## CP-N-35 · Buscar a un alumno

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: media
- Sección del recorrido: Administración 8. Alumnos
- Relacionado: CP-N-36
- Origen: decisión del 18/12/2026 (D-70)

**Dado** un administrador,
**cuando** busca a un alumno por nombre o correo,
**entonces** ve los alumnos que coinciden. Con menos de 3 letras, la app le pide escribir más; si no hay nadie, se lo dice.

## CP-N-36 · Ficha del alumno solo para mirar

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: alta
- Sección del recorrido: Administración 8. Alumnos
- Relacionado: CP-N-22, CP-N-35
- Origen: decisión del 18/12/2026 (D-70)

**Dado** la ficha de un alumno,
**cuando** el administrador la abre,
**entonces** ve sus sesiones, pagos por moneda, faltas y certificados, sin ningún botón para cambiarlos. No ve respuestas del check, pruebas, puntajes, notas, profesión ni edad. La terapia aparece como «Sesión de acompañamiento emocional».

## CP-N-37 · Alumno con cuenta eliminada

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: media
- Sección del recorrido: Administración 8. Alumnos
- Relacionado: CP-K-01
- Origen: pantalla aprobada el 18/12/2026 (prototipo N6)

**Dado** un alumno que eliminó su cuenta,
**cuando** el administrador busca sus datos,
**entonces** ve «Cuenta eliminada» y sus pagos sin nombre. No ve sus datos personales.

## CP-N-38 · Dar y quitar el acceso al sitio de pacientes

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: alta
- Sección del recorrido: Administración 9. Accesos y equipo
- Relacionado: CP-Q-01, CP-Q-04, CP-N-25
- Origen: decisión del 18/12/2026 (D-72)

**Dado** cualquier administrador,
**cuando** da o quita el acceso de una psicóloga al sitio de pacientes y lo confirma,
**entonces** el cambio vale de inmediato y queda en el historial. La lista muestra quién tiene acceso y su último ingreso, nunca el contenido de las carpetas.

## CP-N-39 · Acceso a una psicóloga de baja

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: media
- Sección del recorrido: Administración 9. Accesos y equipo
- Relacionado: CP-N-06, CP-N-38
- Origen: decisión del 18/12/2026 (D-72)

**Dado** una psicóloga de baja,
**cuando** el administrador intenta darle acceso al sitio de pacientes,
**entonces** la app no lo permite y explica que primero tiene que volver a estar activa.

## CP-N-40 · Solo la persona principal maneja el equipo

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: alta
- Sección del recorrido: Administración 9. Accesos y equipo
- Relacionado: CP-N-02, CP-N-41
- Origen: decisión del 18/12/2026 (D-71)

**Dado** un administrador que no es la persona principal,
**cuando** abre el equipo de administración,
**entonces** no puede agregar ni quitar administradores ni ceder el rol. Sí puede dar y quitar accesos al sitio de pacientes.

## CP-N-41 · Ceder el rol principal

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: alta
- Sección del recorrido: Administración 9. Accesos y equipo
- Relacionado: CP-N-40, CP-N-42
- Origen: decisión del 18/12/2026 (D-71)

**Dado** la persona principal,
**cuando** cede el rol a otro administrador,
**entonces** sigue siendo la principal hasta que la otra persona acepta. Siempre hay una sola persona principal, y la primera es quien se registró primero.

## CP-N-42 · La principal no se quita a sí misma

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: media
- Sección del recorrido: Administración 9. Accesos y equipo
- Relacionado: CP-N-41
- Origen: decisión del 18/12/2026 (D-71)

**Dado** la persona principal,
**cuando** intenta quitarse del equipo,
**entonces** la app no lo permite y le pide ceder antes el rol principal.

## CP-N-43 · Agregar un administrador con otro rol

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: media
- Sección del recorrido: Administración 9. Accesos y equipo
- Relacionado: CP-N-05, CP-N-40
- Origen: decisión del 18/12/2026 (D-71)

**Dado** un correo que ya es de una psicóloga o de un alumno,
**cuando** la persona principal intenta agregarlo como administrador,
**entonces** la app no lo agrega y explica que cada correo tiene un solo rol.
