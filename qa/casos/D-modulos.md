# D · Módulos

Qué significa cada estado: [README](README.md).

## CP-D-01 · Filtrar por capa

- Estado: automático
- Resultado hoy: pasa
- Prueba: `flujo/modulos.test.tsx`
- Prioridad: media
- Sección del recorrido: 3. Inscribirse a un programa (módulo)
- Relacionado: Doc. 12, tablero D
- Origen: plan de QA (doc. 13)

**Dado** el catálogo,
**cuando** filtra por una capa,
**entonces** solo ve módulos de esa capa y los disponibles se distinguen de los «próximamente».

## CP-D-02 · Módulo «próximamente»

- Estado: automático
- Resultado hoy: pasa, con cobertura parcial. No se puede agendar, pero el botón «Avísame» todavía está desactivado
- Prueba: `flujo/modulos.test.tsx`
- Prioridad: media
- Sección del recorrido: 3. Inscribirse a un programa (módulo)
- Relacionado: Doc. 12, tablero D
- Origen: plan de QA (doc. 13)

**Dado** un módulo «próximamente»,
**cuando** intenta agendarlo,
**entonces** no puede y se le ofrece «Avísame cuando abra».

## CP-D-03 · Recomendación según el check

- Estado: automático
- Resultado hoy: pasa
- Prueba: `flujo/modulos.test.tsx`
- Prioridad: media
- Sección del recorrido: 3. Inscribirse a un programa (módulo)
- Relacionado: R-D-03
- Origen: nuevo, 15/12/2026

**Dado** un check hecho,
**cuando** abre el catálogo,
**entonces** el módulo de su capa más baja aparece marcado «Según tu check».

## CP-D-04 · Inscribirse

- Estado: automático
- Resultado hoy: pasa
- Prueba: `flujo/modulos.test.tsx`
- Prioridad: alta
- Sección del recorrido: 3. Inscribirse a un programa (módulo)
- Relacionado: CC-2
- Origen: nuevo, 15/12/2026

**Dado** un builder en el catálogo,
**cuando** elige un módulo, agenda y paga la primera sesión,
**entonces** queda inscrito y el módulo dice «En curso».

## CP-D-05 · Módulo que no existe

- Estado: automático
- Resultado hoy: pasa
- Prueba: `flujo/modulos.test.tsx`
- Prioridad: baja
- Sección del recorrido: 3. Inscribirse a un programa (módulo)
- Relacionado: —
- Origen: nuevo, 15/12/2026

**Dado** una dirección de módulo inventada,
**cuando** la abre,
**entonces** ve un aviso claro y no una pantalla en blanco.

## CP-D-06 · Ficha con los datos de la psicóloga

- Estado: automático
- Resultado hoy: **falla (error conocido)**. Muestra la descripción, las sesiones y los minutos del módulo; faltan las pautas
- Prueba: `flujo/modulos.test.tsx`
- Prioridad: alta
- Sección del recorrido: 3. Inscribirse a un programa (módulo)
- Relacionado: CP-M-08
- Origen: diseño de la psicóloga, 16/12/2026

**Dado** un módulo creado por una psicóloga,
**cuando** el alumno abre su ficha,
**entonces** ve el número de sesiones, la duración, la descripción corta y las pautas que ella escribió.

## CP-D-07 · Conocer a la psicóloga

- Estado: automático
- Resultado hoy: **falla (error conocido)**. Solo se ven el nombre y las iniciales
- Prueba: `flujo/modulos.test.tsx`
- Prioridad: media
- Sección del recorrido: 3. Inscribirse a un programa (módulo)
- Relacionado: R-D-06, CP-M-05
- Origen: diseño de la psicóloga, 16/12/2026

**Dado** la ficha de un módulo,
**cuando** el alumno mira quién lo da,
**entonces** ve su nombre, foto, biografía e idiomas.

## CP-D-08 · Solo la última versión del módulo

- Estado: por escribir
- Motivo: El caso está definido. Su test se escribe al empezar esa pantalla
- Prioridad: alta
- Sección del recorrido: 3. Inscribirse a un programa (módulo)
- Relacionado: CP-M-10, CP-M-11
- Origen: decisión del 16/12/2026

**Dado** un módulo con varias versiones,
**cuando** un alumno nuevo abre el catálogo,
**entonces** ve y puede elegir solo la última publicada.
