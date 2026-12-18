# N · Administración

Qué significa cada estado: [README](README.md).

## CP-N-01 · Resolver una disputa

- Estado: automático
- Resultado hoy: pasa. Puede liberar, devolver o reprogramar, con motivo. No puede dividir. Las dos partes reciben aviso
- Prueba: `src/admin/paginas/casos.test.tsx`
- Prioridad: alta
- Sección del recorrido: Administración 6. Por resolver
- Relacionado: RN-07, RN-08
- Origen: plan de QA (doc. 13)

**Dado** una disputa abierta,
**cuando** el equipo la resuelve,
**entonces** el dinero se mueve según la decisión y ambas partes reciben aviso.

## CP-N-02 · Entrar como administrador

- Estado: automático
- Resultado hoy: pasa
- Prueba: `servidor/acceso.test.ts`
- Prioridad: alta
- Sección del recorrido: Administración 1. Acceso
- Relacionado: R-A-07, R-N-02
- Origen: propuesto para completar el panel, 17/12/2026

**Dado** una persona cuyo correo está registrado como administración,
**cuando** entra con Google,
**entonces** llega al panel de administración.

## CP-N-03 · Quién no puede entrar

- Estado: automático
- Resultado hoy: pasa
- Prueba: `src/panel/Marco.test.tsx`
- Prioridad: alta
- Sección del recorrido: Administración 1. Acceso
- Relacionado: CP-M-04
- Origen: propuesto para completar el panel, 17/12/2026

**Dado** un alumno o una psicóloga,
**cuando** abre a mano la dirección del panel de administración,
**entonces** no entra y no ve ningún dato.

## CP-N-04 · Dar de alta a una psicóloga

- Estado: automático
- Resultado hoy: pasa
- Prueba: `src/admin/paginas/profesionales.test.tsx`
- Prioridad: alta
- Sección del recorrido: Administración 2. Psicólogas
- Relacionado: CP-M-02, CP-M-03
- Origen: pedido del equipo, 17/12/2026

**Dado** un administrador,
**cuando** registra el correo de Google de una psicóloga,
**entonces** ella aparece como «Invitada», puede entrar a su panel y pasa a «Activa» al completar sus datos.

## CP-N-05 · Correo no válido o repetido

- Estado: automático
- Resultado hoy: pasa
- Prueba: `src/admin/paginas/profesionales.test.tsx`
- Prioridad: alta
- Sección del recorrido: Administración 2. Psicólogas
- Relacionado: CP-N-04
- Origen: propuesto para completar el panel, 17/12/2026

**Dado** el formulario de alta,
**cuando** escribe un correo mal formado o ya registrado como psicóloga,
**entonces** no se guarda y la app explica por qué.

## CP-N-06 · Dar de baja a una psicóloga

- Estado: automático
- Resultado hoy: pasa
- Prueba: `src/admin/paginas/profesionales.test.tsx`
- Prioridad: alta
- Sección del recorrido: Administración 2. Psicólogas
- Relacionado: CP-N-07, CP-Q-04
- Origen: propuesto para completar el panel, 17/12/2026

**Dado** una psicóloga activa,
**cuando** el administrador la da de baja y lo confirma,
**entonces** ya no puede entrar ni recibir reservas, y se conserva su historial.

## CP-N-07 · Baja con sesiones pendientes

- Estado: automático
- Resultado hoy: pasa
- Prueba: `src/admin/paginas/profesionales.test.tsx`
- Prioridad: alta
- Sección del recorrido: Administración 2. Psicólogas
- Relacionado: CP-N-06
- Origen: propuesto para completar el panel, 17/12/2026

**Dado** una psicóloga con sesiones pagadas que aún no ocurren,
**cuando** el administrador intenta darla de baja,
**entonces** la app le muestra cuáles son y no la da de baja hasta resolverlas.

## CP-N-08 · Fijar el precio por moneda

- Estado: automático
- Resultado hoy: pasa
- Prueba: `src/admin/paginas/precios.test.tsx`
- Prioridad: alta
- Sección del recorrido: Administración 3. Precios y monedas
- Relacionado: CP-G-09, CP-G-10, CP-N-25
- Origen: pedido del equipo, 17/12/2026

**Dado** un administrador,
**cuando** cambia el precio de la sesión en bolivianos o en pesos argentinos y lo confirma,
**entonces** se usa en los pagos nuevos de todos los módulos. El precio de la otra moneda y lo ya pagado no cambian.

## CP-N-09 · Precio no válido

- Estado: automático
- Resultado hoy: pasa
- Prueba: `src/admin/paginas/precios.test.tsx`
- Prioridad: alta
- Sección del recorrido: Administración 3. Precios y monedas
- Relacionado: CP-N-08
- Origen: propuesto para completar el panel, 17/12/2026

**Dado** el formulario de precios,
**cuando** deja el precio vacío o escribe cero, un número negativo o letras,
**entonces** no se guarda, sigue el precio anterior y señala qué corregir.

## CP-N-10 · Activar una moneda

- Estado: automático
- Resultado hoy: pasa. Solo se activa una moneda que ya tiene precio
- Prueba: `src/admin/paginas/precios.test.tsx`
- Prioridad: alta
- Sección del recorrido: Administración 3. Precios y monedas
- Relacionado: CP-N-08, CP-G-09
- Origen: pedido del equipo, 17/12/2026

**Dado** una moneda desactivada: bolivianos o pesos argentinos,
**cuando** el administrador la activa,
**entonces** el alumno puede pagar con ella. Si no tiene precio, no se puede activar.

## CP-N-11 · Desactivar una moneda

- Estado: automático
- Resultado hoy: pasa. La moneda desactivada no aparece en los pagos nuevos y el ya hecho sigue
- Prueba: `src/admin/paginas/precios.test.tsx`
- Prioridad: alta
- Sección del recorrido: Administración 3. Precios y monedas
- Relacionado: CP-G-10
- Origen: pedido del equipo, 17/12/2026

**Dado** dos monedas activas,
**cuando** el administrador desactiva una,
**entonces** deja de aparecer en los pagos nuevos. Los pagos hechos con ella siguen su curso.

## CP-N-12 · Ninguna moneda activa

- Estado: automático
- Resultado hoy: pasa. Con las dos monedas apagadas el alumno ve la pausa y no se le cobra
- Prueba: `src/admin/paginas/precios.test.tsx`
- Prioridad: alta
- Sección del recorrido: Administración 3. Precios y monedas
- Relacionado: CP-N-11
- Origen: propuesto para completar el panel, 17/12/2026

**Dado** las dos monedas desactivadas,
**cuando** un alumno llega al pago,
**entonces** ve que los pagos están en pausa y no se le cobra nada.

## CP-N-13 · Revisar y publicar un módulo

- Estado: automático
- Resultado hoy: pasa
- Prueba: `src/admin/paginas/modulos.test.tsx`, `servidor/modulos-revision.test.ts`
- Prioridad: alta
- Sección del recorrido: Administración 4. Módulos
- Relacionado: CP-M-08, CP-M-10, R-N-07
- Origen: decisión del equipo, 17/12/2026

**Dado** un módulo o una versión nueva que envió una psicóloga,
**cuando** el administrador la revisa y la publica,
**entonces** aparece en el catálogo con la capa que eligió la psicóloga. El administrador no puede cambiar la capa.

## CP-N-14 · Devolver un módulo con comentarios

- Estado: automático
- Resultado hoy: pasa
- Prueba: `src/admin/paginas/modulos.test.tsx`, `servidor/modulos-revision.test.ts`
- Prioridad: alta
- Sección del recorrido: Administración 4. Módulos
- Relacionado: CP-N-13
- Origen: propuesto para completar el panel, 17/12/2026

**Dado** un módulo en revisión,
**cuando** el administrador lo devuelve y escribe qué corregir,
**entonces** no se publica, la psicóloga ve el comentario y puede enviarlo otra vez.

## CP-N-15 · Cuántas psicólogas hay

- Estado: automático
- Resultado hoy: pasa. Cuenta solo las profesionales activas
- Prueba: `servidor/metricas.test.ts`
- Prioridad: alta
- Sección del recorrido: Administración 5. Métricas
- Relacionado: R-N-04
- Origen: pedido del equipo, 17/12/2026

**Dado** psicólogas invitadas, activas y dadas de baja,
**cuando** el administrador abre las métricas,
**entonces** el número principal cuenta solo las activas.

## CP-N-16 · Cuántas sesiones se dieron

- Estado: automático
- Resultado hoy: pasa. Cuenta las sesiones iniciadas y pagadas
- Prueba: `servidor/metricas.test.ts`
- Prioridad: alta
- Sección del recorrido: Administración 5. Métricas
- Relacionado: CP-H-02, CP-H-15
- Origen: pedido del equipo, 17/12/2026

**Dado** sesiones confirmadas, sin respuesta en 48 h, con falta, no iniciadas y por venir,
**cuando** el administrador abre las métricas,
**entonces** cuenta las que la psicóloga inició y se pagaron, incluso si el alumno no respondió. No cuenta las faltas ni las no iniciadas.

## CP-N-17 · Cuántos completaron el onboarding

- Estado: automático
- Resultado hoy: pasa. Cuenta a quienes terminaron el check
- Prueba: `servidor/metricas.test.ts`
- Prioridad: alta
- Sección del recorrido: Administración 5. Métricas
- Relacionado: CP-B-03, CP-B-04
- Origen: pedido del equipo, 17/12/2026

**Dado** alumnos con el Human Stack Check terminado, a medias o sin empezar,
**cuando** el administrador abre las métricas,
**entonces** cuenta solo a quienes lo terminaron.

## CP-N-18 · Cuántos alumnos inscritos

- Estado: automático
- Resultado hoy: pasa. Cuenta una vez a cada alumno que pagó
- Prueba: `servidor/metricas.test.ts`
- Prioridad: alta
- Sección del recorrido: Administración 5. Métricas
- Relacionado: CP-G-08
- Origen: pedido del equipo, 17/12/2026

**Dado** alumnos con varios pagos, con uno y sin ninguno,
**cuando** el administrador abre las métricas,
**entonces** cuenta una sola vez a cada alumno que pagó al menos una sesión.

## CP-N-19 · Cuántos están tomando módulos

- Estado: automático
- Resultado hoy: pasa. Cuenta una vez a quien tiene un módulo en curso
- Prueba: `servidor/metricas.test.ts`
- Prioridad: alta
- Sección del recorrido: Administración 5. Métricas
- Relacionado: CP-H-16, CP-J-03
- Origen: pedido del equipo, 17/12/2026

**Dado** alumnos con módulos en curso, terminados y abandonados,
**cuando** el administrador abre las métricas,
**entonces** cuenta una sola vez a cada alumno con al menos un módulo en curso.

## CP-N-20 · Filtrar por fechas

- Estado: automático
- Resultado hoy: pasa. El filtro de fechas usa la hora de Bolivia
- Prueba: `servidor/metricas.test.ts`
- Prioridad: media
- Sección del recorrido: Administración 5. Métricas
- Relacionado: CP-N-16
- Origen: propuesto para completar el panel, 17/12/2026

**Dado** las métricas abiertas,
**cuando** elige un rango de fechas,
**entonces** las sesiones, los pagos y las faltas se calculan solo con ese rango, en la hora de Bolivia. El dinero liberado cuenta en la fecha en que se liberó.

## CP-N-21 · Dinero, faltas y módulos

- Estado: automático
- Resultado hoy: pasa. Separa el dinero por moneda y cuenta faltas, abandonados y certificados
- Prueba: `servidor/metricas.test.ts`
- Prioridad: media
- Sección del recorrido: Administración 5. Métricas
- Relacionado: CP-N-08, CP-H-16
- Origen: propuesto para completar el panel, 17/12/2026

**Dado** actividad en la plataforma,
**cuando** el administrador abre las métricas,
**entonces** ve el dinero retenido y liberado por moneda, las faltas, los módulos abandonados y los certificados emitidos. Nunca suma monedas distintas.

## CP-N-22 · Métricas sin datos sensibles

- Estado: automático
- Resultado hoy: pasa. La respuesta trae números y fechas, sin textos de personas
- Prueba: `servidor/metricas.test.ts`
- Prioridad: alta
- Sección del recorrido: Administración 5. Métricas
- Relacionado: CP-Q-12, CP-M-36
- Origen: propuesto para completar el panel, 17/12/2026

**Dado** un administrador,
**cuando** revisa cualquier pantalla del panel,
**entonces** no ve respuestas, puntajes, informes ni notas de ningún alumno.

## CP-N-23 · Pagos y retiros fallidos

- Estado: automático
- Resultado hoy: pasa un pago fallido: de quién es, el monto, la moneda y el motivo. Un retiro fallido no entra en este build y no se lista
- Prueba: `servidor/pendientes.test.ts`
- Prioridad: alta
- Sección del recorrido: Administración 6. Por resolver
- Relacionado: CP-M-15, R-G-05
- Origen: propuesto para completar el panel, 17/12/2026

**Dado** un pago o un retiro que falló,
**cuando** el administrador abre «Por resolver»,
**entonces** ve de quién es, el monto, la moneda y el motivo.

## CP-N-24 · Sesiones sin iniciar

- Estado: automático
- Resultado hoy: pasa
- Prueba: `src/admin/paginas/por-resolver.test.tsx`
- Prioridad: media
- Sección del recorrido: Administración 6. Por resolver
- Relacionado: CP-M-27, CP-I-02
- Origen: propuesto para completar el panel, 17/12/2026

**Dado** una sesión que la psicóloga no inició a tiempo,
**cuando** el administrador abre «Por resolver»,
**entonces** la ve en la lista hasta que el alumno la reprograma. Nadie puede cambiarla a «iniciada».

## CP-N-25 · Historial de cambios

- Estado: automático
- Resultado hoy: pasa
- Prueba: `servidor/historial.test.ts`
- Prioridad: alta
- Sección del recorrido: Administración 7. Historial y datos
- Relacionado: R-P-05
- Origen: propuesto para completar el panel, 17/12/2026

**Dado** un cambio de precio o moneda, un alta, una baja o un módulo publicado,
**cuando** el administrador abre el historial,
**entonces** ve quién lo hizo, cuándo, y el valor anterior y el nuevo. Nadie puede borrar ni editar el historial.

## CP-N-26 · Los mismos datos en las tres partes

- Estado: automático
- Resultado hoy: pasa. Precio, horario y nombre coinciden en el recorrido de las tres partes
- Prueba: `pruebas/recorrido.test.ts`
- Prioridad: alta
- Sección del recorrido: Administración 7. Historial y datos
- Relacionado: CP-F-07, R-P-01
- Origen: pedido del equipo, 17/12/2026

**Dado** un cambio hecho en el panel de administración, el de la psicóloga o la app del alumno,
**cuando** otra parte abre esa información,
**entonces** ve el dato nuevo, porque las tres usan la misma base de datos.

## CP-N-27 · Fijar cuánto cobra la psicóloga

- Estado: automático
- Resultado hoy: pasa. El monto nuevo vale para lo que se pague desde ahora
- Prueba: `src/admin/paginas/precios.test.tsx`
- Prioridad: alta
- Sección del recorrido: Administración 3. Precios y monedas
- Relacionado: CP-N-08, CP-M-13
- Origen: decisión del 17/12/2026

**Dado** un administrador,
**cuando** cambia el monto en bolivianos que recibe la psicóloga por sesión y lo confirma,
**entonces** se aplica a las sesiones que se paguen desde ese momento. Las ya pagadas conservan el monto anterior.

## CP-N-44 · Cuántos builders se registraron

- Estado: automático
- Resultado hoy: pasa. Cuenta las cuentas de builder vigentes
- Prueba: `servidor/metricas.test.ts`
- Prioridad: alta
- Sección del recorrido: Administración 5. Métricas
- Relacionado: CP-N-17, CP-N-18
- Origen: pedido del equipo, 18/12/2026

**Dado** builders con y sin pagos o check, cuentas de administración, profesionales y una cuenta borrada,
**cuando** el administrador abre las métricas,
**entonces** cuenta una vez a cada builder que entró a la app, aunque no haya pagado ni terminado el check. No cuenta al equipo ni las cuentas borradas. Es un total: las fechas no lo cambian.
