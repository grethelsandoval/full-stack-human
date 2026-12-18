# Especificación funcional

Copia del 17 de diciembre de 2026, versión 0.8. Dice «psicóloga» donde las pantallas dicen «tu profesional». «Doc. 02» es el documento interno de reglas de cancelación y pago: sus reglas aprobadas están en [`decisiones.md`](decisiones.md). «Doc. 05» es el [`glosario.md`](glosario.md).

Las referencias a la app publicada en la columna «Estado hoy» son orientativas: compruébalas con las pruebas.

## 1. Cómo leer este documento

Cada componente del sistema se describe con la misma cadena, de la persona hacia el sistema:

| **Paso**            | **Qué responde**                                                         | **Ejemplo**                                                            |
| ------------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------- |
| Comportamiento      | ¿Qué hace o necesita la persona en la vida real?                         | Cierra la ventana a mitad del cuestionario.                            |
| Historia de usuario | Como [quién], quiero [qué], para [beneficio].                            | Como builder, quiero que mis respuestas se guarden, para no perderlas. |
| Caso de uso         | El paso a paso entre la persona y la pantalla, y qué pasa si algo falla. | Responde 4 de 10 → sale → vuelve → «Continuar donde lo dejaste».       |
| Requerimiento       | Lo que el sistema **debe** tener para que eso funcione.                  | R-B-03: guardar cada respuesta al avanzar.                             |

**ESTADO DE CADA REQUERIMIENTO (COMPARADO CON LA APP DESPLEGADA)**

| **Estado**      | **Significado**                                                       |
| --------------- | --------------------------------------------------------------------- |
| **Existe**      | Ya funciona en la app.                                                |
| **Parcial**     | Existe una parte, funciona solo en modo de prueba o necesita cambios. |
| **Falta**       | No existe todavía.                                                    |
| **Pendiente**   | Depende de una decisión o consulta abierta.                           |
| **Provisional** | Decidido por ahora, pero también enviado a consulta.                  |
| **En curso**    | Se está trabajando.                                                   |

**Sobre el lenguaje:** este documento es para el equipo. Los textos que verá el usuario usan las palabras del **Glosario**: «pago protegido», «tu cuenta», «certificado verificable». Nunca «escrow», «USDC», «wallet» ni «blockchain».

## 2. Personas que usan el sistema (actores)

| **Actor**                 | **Quién es**                                                                                              | **Qué hace en el sistema**                                                |
| ------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| **Builder**               | Profesional de tecnología (web2 o web3), estudiante o miembro de una comunidad.                           | Hace el check, entrena módulos, toma terapia y obtiene certificados.      |
| **Psicóloga / psicólogo** | Profesional del equipo FSH, experto en el desarrollo de habilidades sociales, emocionales y conductuales. | Carga disponibilidad, da sesiones, confirma, aplica las pruebas y cobra.  |
| **Administración FSH**    | El equipo que opera la plataforma.                                                                        | Resuelve disputas, gestiona psicólogas, módulos y precios, y ve métricas. |
| **Empresa**               | Organización interesada en entrenar a su equipo.                                                          | Por ahora solo deja sus datos de contacto desde la landing.               |
| **Verificador**           | Cualquier persona que recibe un certificado (empresa, comunidad, reclutador).                             | Comprueba en una página pública que el certificado es auténtico.          |

## 3. Mapa de componentes del sistema

Estos son todos los componentes que el sistema necesita. Cada uno tiene su sección en el capítulo 4.

|       | **Componente**                           | **Actor principal**                        |
| ----- | ---------------------------------------- | ------------------------------------------ |
| **A** | Cuenta e ingreso                         | Builder · Psicóloga · Administración       |
| **B** | Human Stack Check (evaluación inicial)   | Builder                                    |
| **C** | Panel principal                          | Builder                                    |
| **D** | Catálogo y detalle del módulo            | Builder                                    |
| **E** | Servicio de Terapia Psicológica          | Builder (paciente) · Psicóloga             |
| **F** | Agenda y reprogramación                  | Builder · Psicóloga                        |
| **G** | Pago protegido                           | Builder                                    |
| **H** | Sesión y confirmación                    | Builder · Psicóloga                        |
| **I** | Problemas, inasistencias y cancelaciones | Builder · Psicóloga · Administración       |
| **J** | Certificados verificables                | Builder · Empresa o comunidad que verifica |
| **K** | Perfil y datos personales                | Builder                                    |
| **L** | Notificaciones y recordatorios           | Builder · Psicóloga                        |
| **M** | Panel de la psicóloga                    | Psicóloga                                  |
| **N** | Panel de administración                  | Equipo FSH                                 |
| **O** | Landing y contacto de empresas           | Visitante · Empresa                        |
| **P** | Requerimientos transversales             | Todo el sistema                            |

## 4. Componentes en detalle

### A. Cuenta e ingreso

**Actor:** Builder · Psicóloga · Administración

**COMPORTAMIENTO OBSERVADO**

- La persona quiere entrar rápido, sin crear contraseñas ni instalar nada.
- Mucha gente de web2 abandona si le piden claves, frases secretas o una billetera.
- Vuelve desde otro dispositivo y espera encontrar todo igual.

**HISTORIA DE USUARIO**

Como **builder** que entra por primera vez, quiero ingresar con mi cuenta de Google en un clic, para empezar sin crear contraseñas ni configurar nada técnico.

**CASO DE USO · PASO A PASO**

1.  La persona abre la app y ve el mensaje de bienvenida: «Tu arquitectura técnica ya es fuerte. Ahora fortalece tu arquitectura humana».
2.  Presiona **Continuar con Google** y elige su correo.
3.  El sistema crea su cuenta (y, sin mostrarlo, su cuenta de pagos) y la reconoce en las siguientes visitas.
4.  Si es nueva, le pide aceptar los términos y el nombre que aparecerá en sus certificados. La profesión y la edad son opcionales. Luego la lleva al Human Stack Check. Si ya lo hizo, la lleva a su Panel.

**SI ALGO SALE DISTINTO**

- **Cierra la ventana de Google:** la pantalla queda limpia con el mensaje «Ingreso cancelado. Vuelve a intentarlo cuando quieras».
- **Falla la conexión:** se muestra «Reintentar» sin perder lo que había.

**REQUERIMIENTOS DEL SISTEMA**

| **ID** | **Requerimiento**                                                                                                   | **Estado hoy** | **Nota**                                                     |
| ------ | ------------------------------------------------------------------------------------------------------------------- | -------------- | ------------------------------------------------------------ |
| R-A-01 | Ingreso con Google en un clic.                                                                                      | **Existe**     | Funciona con el proveedor de cuentas Pollar.                 |
| R-A-02 | Crear automáticamente la cuenta de pagos de la persona, sin claves ni frases secretas visibles.                     | **Existe**     |                                                              |
| R-A-03 | Pedir y guardar el nombre que aparece en el certificado, editable desde Perfil.                                     | **Existe**     | Hoy se guarda solo en el navegador (ver R-P-01).             |
| R-A-04 | Mensajes claros si el ingreso se cancela o falla, con botón Reintentar.                                             | **Parcial**    | Muestra un aviso de error; falta el texto amable y el botón. |
| R-A-05 | Ingreso con correo electrónico (sin Google).                                                                        | **Falta**      | Consulta al equipo (doc. 03).                                |
| R-A-06 | Diseño adaptado a celular y computador.                                                                             | **Existe**     |                                                              |
| R-A-07 | Ingreso separado por rol: builder, psicóloga y administración, cada uno ve solo lo suyo.                            | **Falta**      | Hoy solo existe el rol builder.                              |
| R-A-08 | Pedir la profesión y la edad al crear la cuenta. Son opcionales, se editan en Mis datos y solo las ve la psicóloga. | **Falta**      | D-49. Edad mínima por definir.                               |
| R-A-09 | Aceptar los términos y la política de privacidad al crear la cuenta.                                                | **Falta**      | Prototipo A.                                                 |

### B. Human Stack Check (evaluación inicial)

**Actor:** Builder

**COMPORTAMIENTO OBSERVADO**

- La persona quiere saber por dónde empezar antes de pagar algo.
- Se distrae o cierra la ventana a mitad del cuestionario.
- Necesita entender que es una orientación, no un diagnóstico.

**HISTORIA DE USUARIO**

Como **builder**, quiero responder un cuestionario corto que se guarde mientras avanzo, para conocer qué capa me conviene explorar sin miedo a perder mis respuestas.

**CASO DE USO · PASO A PASO**

1.  El sistema explica qué es el Human Stack Check: 10 preguntas, cerca de 1 minuto, creado por Full Stack Human.
2.  La persona responde cada pregunta en una escala de frecuencia (de «Casi nunca» a «Casi siempre») y ve su avance (01/10).
3.  Cada respuesta se guarda en el momento (borrador).
4.  Al terminar, el sistema calcula un puntaje por capa y muestra las 5 capas, destacando la sugerida para empezar.

**SI ALGO SALE DISTINTO**

- **Abandona en la pregunta 4:** al volver ve «Tienes un check en progreso (4/10) · Continuar · Empezar de nuevo».
- **Quiere repetirlo más tarde:** puede hacerlo desde Perfil; el resultado anterior se reemplaza.

**REQUERIMIENTOS DEL SISTEMA**

| **ID** | **Requerimiento**                                                                                                                                                                  | **Estado hoy** | **Nota**                                                                |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- | ----------------------------------------------------------------------- |
| R-B-01 | Cuestionario de 10 preguntas que puntúa las 5 capas: Runtime (Autogestión), API (Participación social), Merge (Cooperación), Firewall (Resiliencia emocional) y Fork (Innovación). | **Existe**     | La app usa una escala de 5 opciones; el borrador original decía 4.      |
| R-B-02 | Aviso obligatorio: «El Human Stack Check es una evaluación rápida creada por Full Stack Human. No es el BESSI ni un diagnóstico: solo te orienta sobre por dónde empezar».         | **Parcial**    | Hoy la app dice «inspirado en el marco BESSI». Texto nuevo provisional. |
| R-B-03 | Guardar cada respuesta al avanzar (borrador) y ofrecer continuar donde quedó.                                                                                                      | **Falta**      | Hoy solo se guarda al terminar.                                         |
| R-B-04 | Guardar el resultado en el sitio de pacientes, no en la base de la app, para verlo desde cualquier dispositivo.                                                                    | **Falta**      | D-62. Hoy vive solo en el navegador.                                    |
| R-B-05 | Permitir repetir el check.                                                                                                                                                         | **Existe**     | Desde Perfil.                                                           |
| R-B-06 | Recordatorio si dejó el check a medias (ver componente L).                                                                                                                         | **Falta**      |                                                                         |

### C. Panel principal

**Actor:** Builder

**COMPORTAMIENTO OBSERVADO**

- Al entrar, la persona busca «lo próximo que tengo que hacer».
- Una persona nueva necesita orientación; una activa necesita su próxima sesión a la vista.

**HISTORIA DE USUARIO**

Como **builder**, quiero un panel que muestre primero lo que me toca ahora, para no buscar entre pantallas.

**CASO DE USO · PASO A PASO**

1.  El sistema identifica el estado de la persona: sin check · con check sin módulo · con sesión agendada · con sesión por agendar · módulo terminado.
2.  Muestra arriba la tarjeta que corresponde: hacer el check, explorar módulos sugeridos, entrar a la sesión o agendar la siguiente («Sesión 3 de 5»).
3.  Debajo muestra el avance del módulo activo y accesos a Certificados y a Terapia.

**SI ALGO SALE DISTINTO**

- **Se acerca la hora de la sesión:** se destaca el botón de Google Meet, que se activa 10 minutos antes.

**REQUERIMIENTOS DEL SISTEMA**

| **ID** | **Requerimiento**                                                           | **Estado hoy** | **Nota**                                                                                                                         |
| ------ | --------------------------------------------------------------------------- | -------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| R-C-01 | Adaptar el panel a los 5 estados de la persona.                             | **Parcial**    | Muestra la próxima sesión y el resultado del check; faltan los estados «por agendar» y «módulo terminado» como tarjetas propias. |
| R-C-02 | Botón de Google Meet para entrar a la sesión: se activa 10 minutos antes.   | **Existe**     | D-58. Reemplaza la entrada por WhatsApp (D-38).                                                                                  |
| R-C-03 | Avance del módulo (por ejemplo, 2 de 5 sesiones).                           | **Existe**     |                                                                                                                                  |
| R-C-04 | Acceso directo a Terapia.                                                   | **Falta**      | Depende del componente E.                                                                                                        |
| R-C-05 | Pantalla «Mi módulo»: todas sus sesiones con su estado y el siguiente paso. | **Falta**      | Prototipo C2.                                                                                                                    |

### D. Catálogo y detalle del módulo

**Actor:** Builder

**COMPORTAMIENTO OBSERVADO**

- La persona compara opciones y quiere saber qué va a entrenar, cuánto dura, cuánto cuesta y con quién.
- Quiere saber quién es la profesional antes de pagar.

**HISTORIA DE USUARIO**

Como **builder**, quiero ver las habilidades por capa, entender cada una en palabras simples y elegir el módulo que necesito, para decidir con confianza.

**CASO DE USO · PASO A PASO**

1.  La persona ve las 32 habilidades BESSI agrupadas en las 5 capas, con las disponibles hoy destacadas y una marca «Según tu check».
2.  Puede filtrar por capa.
3.  Abre un módulo y ve el nombre oficial, una explicación simple, las sesiones (cuántas son y cuánto duran), la modalidad (sesiones individuales en vivo por Google Meet) y el precio.
4.  Ve la ficha de la psicóloga que diseñó ese módulo y lo imparte (nombre, foto, formación). El builder elige solo el módulo, no a la psicóloga.

**SI ALGO SALE DISTINTO**

- **La habilidad aún no está disponible:** se muestra como «Próximamente» (opcional: «Avísame»).

**REQUERIMIENTOS DEL SISTEMA**

| **ID** | **Requerimiento**                                                                                                                                                                                  | **Estado hoy** | **Nota**                                                                                                                                                                                                               |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R-D-01 | Mostrar las 32 habilidades con su **nombre oficial BESSI-Sp** y su capa.                                                                                                                           | **Existe**     | Primeros 3 módulos: Regulación de metas (Runtime), Habilidad para el trabajo en equipo (Merge) y Manejo del enfado (Firewall) (D-37). Hoy la app muestra Regulación de la autoconfianza en lugar de Manejo del enfado. |
| R-D-02 | Agregar debajo de cada nombre oficial una línea en lenguaje simple.                                                                                                                                | **Falta**      | Decisión del 26/11/2026.                                                                                                                                                                                               |
| R-D-03 | Marca «Según tu check» y filtro por capa.                                                                                                                                                          | **Existe**     |                                                                                                                                                                                                                        |
| R-D-04 | Detalle del módulo con explicación, duración, modalidad, precio y la ficha de la psicóloga que lo imparte.                                                                                         | **Parcial**    | Hoy muestra el precio de prueba en USDC; debe mostrar el precio en la moneda del builder (D-59).                                                                                                                       |
| R-D-05 | El builder elige **solo el módulo**; lo imparte la psicóloga que lo diseñó.                                                                                                                        | **Parcial**    | D-36. Hoy cada módulo tiene una psicóloga fija; falta asignar a quien diseñó cada uno.                                                                                                                                 |
| R-D-06 | Perfil público de cada psicóloga (nombre, foto, formación, idiomas).                                                                                                                               | **Parcial**    | Hoy solo muestra el nombre.                                                                                                                                                                                            |
| R-D-07 | Aviso de que en la primera sesión se responderán el BESSI y una prueba de personalidad basada en el modelo de los Cinco Grandes (Big Five), con la nota «licencia comercial del BESSI en gestión». | **Parcial**    | El texto existe; falta la redacción nueva con explicación. La psicóloga envía el enlace por el chat de Meet (D-40).                                                                                                    |

### E. Servicio de Terapia Psicológica

**Actor:** Builder (paciente) · Psicóloga

**COMPORTAMIENTO OBSERVADO**

- Algunas personas llegan con ansiedad, sobrecarga o problemas personales que van más allá de entrenar una habilidad.
- Necesitan sentir que el espacio es confidencial y que nadie más verá lo que pasa ahí.

**HISTORIA DE USUARIO**

Como **builder**, quiero pedir terapia individual en un espacio confidencial, separado del entrenamiento, para recibir apoyo profesional sin que quede ningún registro público.

**CASO DE USO · PASO A PASO**

1.  La persona entra a la sección **Terapia Psicológica Individual · Espacio confidencial**.
2.  Lee qué es, en qué se diferencia del entrenamiento y un aviso de responsabilidad.
3.  Envía una solicitud corta, sin escribir detalles: tema (opcional), horarios que prefiere y país.
4.  El equipo de psicología la revisa y le propone una profesional. La persona acepta o pide otra.
5.  Elige fecha y hora, y paga (mismo flujo de agenda y pago protegido, con precio propio).
6.  En la primera sesión firma **dentro de la app** el consentimiento informado y el acuerdo de confidencialidad.
7.  Entra con el botón de Google Meet, igual que en el entrenamiento. Las sesiones siguientes se agendan igual. La terapia nunca genera certificados.

**SI ALGO SALE DISTINTO**

- **Situación de riesgo** (por ejemplo, riesgo de autolesión): la app muestra el protocolo y las líneas de ayuda definidas por las psicólogas.
- **No firmó el consentimiento:** la psicóloga no puede iniciar la terapia hasta que esté firmado.
- **No se le puede atender por este medio** (por su país o por su caso): se le explica, no se le cobra y se le orienta.
- **Cancela su solicitud:** puede hacerlo antes de pagar, sin costo.

**REQUERIMIENTOS DEL SISTEMA**

| **ID** | **Requerimiento**                                                                                                                                                           | **Estado hoy**  | **Nota**                                                         |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- | ---------------------------------------------------------------- |
| R-E-01 | Sección de Terapia separada del catálogo de entrenamiento, con aviso de responsabilidad.                                                                                    | **Falta**       | Aprobado por el equipo.                                          |
| R-E-02 | Firma digital del consentimiento informado y del acuerdo de confidencialidad en la primera sesión, guardando la versión firmada, la fecha y quién firmó.                    | **Falta**       | Los textos los redactan las psicólogas.                          |
| R-E-03 | La terapia **nunca** genera certificados ni registros públicos.                                                                                                             | **Falta**       |                                                                  |
| R-E-04 | Las notas clínicas **no se guardan en la app**; quedan en el sitio de pacientes de FSH (R-M-17). La app guarda solo lo administrativo: fechas, asistencia y consentimiento. | **Provisional** | D-62, que completa a D-16. También en consulta.                  |
| R-E-05 | Precio propio para terapia.                                                                                                                                                 | **Falta**       | Pendiente del sondeo de mercado.                                 |
| R-E-06 | Botón «Necesito ayuda ahora» siempre visible en Terapia, con el protocolo y las líneas de ayuda por país.                                                                   | **Falta**       | Lo definen las psicólogas.                                       |
| R-E-07 | Sala de Meet nueva por sesión (obligatorio en terapia por confidencialidad).                                                                                                | **Falta**       | Ver R-H-01.                                                      |
| R-E-08 | Solicitud corta de terapia, propuesta de una profesional por el equipo y opción de aceptar o pedir otra.                                                                    | **Falta**       | D-41. Por definir: quién revisa, en qué plazo y desde qué panel. |
| R-E-09 | En el calendario, los avisos y el perfil, la sesión aparece como «Sesión de acompañamiento emocional».                                                                      | **Falta**       | D-42.                                                            |

### F. Agenda y reprogramación

**Actor:** Builder · Psicóloga

**COMPORTAMIENTO OBSERVADO**

- La persona vive en otro país que la psicóloga y se confunde con las horas.
- A veces necesita cambiar la fecha.

**HISTORIA DE USUARIO**

Como **builder**, quiero ver los horarios reales de mi psicóloga en mi hora local y poder cambiar la fecha con anticipación, para no perder la sesión.

**CASO DE USO · PASO A PASO**

1.  El sistema detecta la zona horaria de la persona y muestra el calendario con los horarios libres de la psicóloga del módulo, en hora local.
2.  La persona elige día y hora y pasa al pago.
3.  La reserva queda en «Mi calendario» y en el calendario de la psicóloga. La persona puede agregarla a Google Calendar, Outlook o con un archivo .ics.

**SI ALGO SALE DISTINTO**

- **Reprograma con más de 24 h de anticipación:** cambia la fecha y el pago se traslada.
- **Faltan menos de 24 h:** puede reprogramar sin pagar, pero cuenta como su primera falta. La app se lo avisa antes de confirmar. Si ya usó esa oportunidad, no puede reprogramar, aunque sí puede asistir.
- **Dos personas eligen el mismo horario:** solo la primera lo obtiene; a la segunda se le pide elegir otro.

**REQUERIMIENTOS DEL SISTEMA**

| **ID** | **Requerimiento**                                                                                                                 | **Estado hoy** | **Nota**                                                |
| ------ | --------------------------------------------------------------------------------------------------------------------------------- | -------------- | ------------------------------------------------------- |
| R-F-01 | Calendario con detección automática de zona horaria.                                                                              | **Existe**     |                                                         |
| R-F-02 | Mostrar la **disponibilidad real** que carga cada psicóloga en la app.                                                            | **Falta**      | Hoy hay 6 horarios fijos de lunes a viernes.            |
| R-F-03 | Impedir dos reservas en el mismo horario.                                                                                         | **Falta**      | Requiere servidor (R-P-01).                             |
| R-F-04 | Reprogramar sin costo con más de 24 h de anticipación.                                                                            | **Existe**     |                                                         |
| R-F-05 | Cancelar con reembolso según las reglas del doc. 02.                                                                              | **Falta**      | Reglas por validar.                                     |
| R-F-06 | Ver la sesión en «Mi calendario» y agregarla a Google Calendar, Outlook o .ics; agregarla también al calendario de la psicóloga.  | **Falta**      |                                                         |
| R-F-07 | Si la psicóloga cambia o cancela una sesión: avisar al builder y dejarle aceptar la nueva fecha, elegir otra o recuperar su pago. | **Falta**      | Prototipo F2. Regla por validar (RN-09, doc. 02).       |
| R-F-08 | Reprogramar con menos de 24 h una sola vez, sin costo: cuenta como la primera falta y la app lo avisa antes de confirmar.         | **Falta**      | D-66. Hoy la app no deja reprogramar con menos de 24 h. |
| R-F-09 | Impedir que un builder reserve dos módulos a la misma hora.                                                                       | **Falta**      | D-64.                                                   |

### G. Pago protegido

**Actor:** Builder

**COMPORTAMIENTO OBSERVADO**

- La persona desconfía de pagar por adelantado a alguien que no conoce.
- Quiere pagar con lo que ya usa (tarjeta, transferencia, billetera local) y en una moneda que entienda.

**HISTORIA DE USUARIO**

Como **builder**, quiero pagar con un medio que ya uso y que mi dinero quede retenido hasta que la sesión se realice, para no arriesgar mi pago.

**CASO DE USO · PASO A PASO**

1.  El sistema muestra el resumen: módulo o terapia, número de sesión, fecha y hora, psicóloga y total en la moneda del builder.
2.  Explica el pago protegido en 4 pasos: **Pagas → Queda retenido → Ambas partes confirman → Se libera**.
3.  La persona elige el medio de pago y confirma.
4.  El sistema retiene el pago y muestra «Sesión agendada y pagada».

**SI ALGO SALE DISTINTO**

- **No le alcanza el saldo:** el sistema ofrece recargar con los medios disponibles.
- **El pago falla:** la sesión no se reserva y se muestra qué pasó y cómo reintentar.

**REQUERIMIENTOS DEL SISTEMA**

| **ID** | **Requerimiento**                                                                                                                    | **Estado hoy** | **Nota**                                                                      |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------ | -------------- | ----------------------------------------------------------------------------- |
| R-G-01 | Resumen de la reserva antes de pagar.                                                                                                | **Existe**     |                                                                               |
| R-G-02 | Retener el pago hasta que la sesión se confirme.                                                                                     | **Existe**     | Funciona en red de prueba con dólares digitales de prueba.                    |
| R-G-03 | Explicación visual del pago protegido en lenguaje simple.                                                                            | **Parcial**    | Existe, pero usa la palabra «escrow».                                         |
| R-G-04 | Mostrar el precio en la moneda del builder (bolivianos o pesos argentinos), sin jerga cripto (sin «USDC», «wallet», «firma», «red»). | **Falta**      | D-59. Ver glosario (doc. 05).                                                 |
| R-G-05 | Varios medios de pago para Latinoamérica (tarjeta, transferencia, billeteras locales, dólares digitales).                            | **Pendiente**  | Falta elegir el proveedor para bolivianos y pesos argentinos (D-59, doc. 03). |
| R-G-06 | Recarga de saldo.                                                                                                                    | **Parcial**    | Hoy solo con saldo de prueba o desde otra billetera.                          |
| R-G-07 | Que la persona no pague costos de red (los cubre FSH).                                                                               | **Falta**      |                                                                               |
| R-G-08 | Comprobante de pago descargable o por correo.                                                                                        | **Falta**      |                                                                               |
| R-G-09 | Pasar de la red de prueba a la red real con dinero real.                                                                             | **Falta**      | Al final, cuando todo esté validado.                                          |
| R-G-10 | Elegir entre pagar cada sesión o el módulo completo. Con el módulo completo, se libera una parte por cada sesión completada.         | **Falta**      | D-57.                                                                         |

### H. Sesión y confirmación

**Actor:** Builder · Psicóloga

**COMPORTAMIENTO OBSERVADO**

- La persona entra a la llamada desde el celular o el computador, a veces a último minuto.
- Al terminar, olvida volver a la app a confirmar.
- La psicóloga necesita cobrar aunque el builder olvide confirmar.

**HISTORIA DE USUARIO**

Como **builder**, quiero saber cómo entrar a mi sesión y confirmar al terminar, para liberar el pago y avanzar en mi módulo.

Como **psicóloga**, quiero marcar la sesión como iniciada, para recibir mi pago aunque el builder olvide confirmar.

**CASO DE USO · PASO A PASO**

1.  La persona entra con el botón de Google Meet de la app, que se activa 10 minutos antes de la hora.
2.  La sesión dura lo que definió la psicóloga para ese módulo. En la primera, la persona responde el BESSI y la prueba Big Five con un enlace que le envía la psicóloga (duración de esa sesión por confirmar).
3.  Al empezar, la psicóloga marca la sesión como iniciada desde su panel. Recién entonces el builder puede confirmarla al terminar, con el botón «Ya realicé mi sesión».
4.  Con las dos confirmaciones, el pago se libera y la app muestra «Sesión 1 confirmada. Ya diste tu primer commit».

**SI ALGO SALE DISTINTO**

- **La psicóloga no la marcó:** si pasan 5 minutos de la hora, la sesión queda como No realizada, no se puede corregir y el builder la reprograma sin pagar de nuevo.
- **El builder no confirma:** si no reclama en las 48 h siguientes a la marca de la psicóloga, el pago se libera solo. La sesión queda en rojo, pero cuenta para el certificado.
- **Algo salió mal:** el builder reporta un problema (componente I).

**REQUERIMIENTOS DEL SISTEMA**

| **ID** | **Requerimiento**                                                                                                                            | **Estado hoy** | **Nota**                                                                                                                                                    |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------- | -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R-H-01 | Link de Meet **nuevo para cada sesión**, creado al reservar en el calendario de la psicóloga.                                                | **Parcial**    | Hoy cada psicóloga tiene una sala fija. Decisión provisional: sala nueva por sesión, también en consulta. El builder entra con el botón de la app (R-H-08). |
| R-H-02 | Confirmación del builder con «Ya realicé mi sesión», que se activa cuando la psicóloga marca la sesión como iniciada.                        | **Parcial**    | Hoy el builder confirma sin depender de una marca real de la psicóloga (R-H-03).                                                                            |
| R-H-03 | Confirmación de la psicóloga desde su panel.                                                                                                 | **Parcial**    | Hoy se simula (modo de prueba).                                                                                                                             |
| R-H-04 | Liberar el pago con la doble confirmación.                                                                                                   | **Parcial**    | Hoy lo libera el builder.                                                                                                                                   |
| R-H-05 | Liberación automática del pago si no hay reclamos en las 48 h siguientes a la marca de la psicóloga.                                         | **Falta**      | D-55. Hoy la app muestra «[PLAZO POR COMPLETAR]».                                                                                                           |
| R-H-06 | Historial de sesiones y recuperación de las reservas desde el registro de pagos.                                                             | **Existe**     |                                                                                                                                                             |
| R-H-07 | Que la psicóloga cobre en su propia cuenta.                                                                                                  | **Falta**      | Hoy todas cobran en una cuenta común.                                                                                                                       |
| R-H-08 | Entrada a la sesión con el botón de Google Meet de la app, que se activa 10 minutos antes.                                                   | **Existe**     | D-58. Reemplaza a D-38.                                                                                                                                     |
| R-H-09 | Mismos estados para las dos partes: Programada, Iniciada (la marca la psicóloga), Confirmada (la confirma el builder) y No realizada.        | **Falta**      | D-45.                                                                                                                                                       |
| R-H-10 | Si la psicóloga no marcó la sesión a tiempo, queda como No realizada y el builder la reprograma sin pagar de nuevo. No cuenta como su falta. | **Falta**      | D-54.                                                                                                                                                       |

### I. Problemas, inasistencias y cancelaciones

**Actor:** Builder · Psicóloga · Administración

**COMPORTAMIENTO OBSERVADO**

- A veces la psicóloga no llega, la conexión falla o el builder no se presenta.
- Las dos partes necesitan saber qué pasa con el dinero en cada caso.

**HISTORIA DE USUARIO**

Como **builder**, quiero reportar un problema con mi sesión, para que mi pago quede congelado hasta que el equipo lo revise.

**CASO DE USO · PASO A PASO**

1.  El builder presiona «Reportar un problema» y elige el motivo (no llegó la psicóloga, falla técnica, la sesión no se completó, otro) con un comentario.
2.  El pago queda congelado, el builder ve el estado de su caso y este aparece en el panel de administración.
3.  El equipo revisa, decide (liberar, reembolsar o dividir) y les avisa a ambas partes.

**SI ALGO SALE DISTINTO**

- **Inasistencia del builder** (más de 15 minutos sin conectarse): la psicóloga lo marca. La primera vez, el builder puede reemplazar la sesión sin pagar, si la agenda en 48 h. Si no lo hace o vuelve a faltar, se libera el pago, la sesión no cuenta para el certificado y puede pagar una nueva. Puede pedir una revisión.
- **Inasistencia de la psicóloga** (no marca la sesión a tiempo): el builder reprograma sin pagar de nuevo.
- **El builder cancela:** la app le muestra cuánto recupera según falten más o menos de 24 h (doc. 02) y le ofrece cambiar la fecha.
- **No está de acuerdo con la decisión:** puede pedir otra revisión.

**REQUERIMIENTOS DEL SISTEMA**

| **ID** | **Requerimiento**                                                                                                                                  | **Estado hoy** | **Nota**                                              |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- | ----------------------------------------------------- |
| R-I-01 | Reportar un problema y congelar el pago.                                                                                                           | **Existe**     |                                                       |
| R-I-02 | Elegir el motivo y escribir un comentario.                                                                                                         | **Falta**      |                                                       |
| R-I-03 | Revisión y resolución por el equipo, con plazo de respuesta.                                                                                       | **Falta**      | Depende del panel de administración (N).              |
| R-I-04 | Marcar la inasistencia del builder o de la psicóloga, con su regla de pago.                                                                        | **Falta**      | D-54 y D-56 (doc. 02).                                |
| R-I-05 | Reembolso automático cuando corresponde.                                                                                                           | **Falta**      |                                                       |
| R-I-06 | Ver el estado del caso (recibido, en revisión, resuelto) y pedir otra revisión si no está de acuerdo.                                              | **Falta**      | Por definir: plazos y cuántas revisiones se permiten. |
| R-I-07 | Contar las faltas del builder. La primera se puede reemplazar una vez, en 48 h. Con el módulo completo, a la segunda el módulo queda «Abandonado». | **Falta**      | D-56 y D-57.                                          |

### J. Certificados verificables

**Actor:** Builder · Empresa o comunidad que verifica

**COMPORTAMIENTO OBSERVADO**

- La persona quiere mostrar lo que entrenó en LinkedIn o en una postulación.
- Quien recibe el certificado quiere comprobar que es real sin instalar nada.

**HISTORIA DE USUARIO**

Como **builder** que completó todas las sesiones de un módulo, quiero recibir un certificado verificable, para demostrar lo que entrené.

Como **empresa o comunidad**, quiero abrir un link y comprobar que el certificado es auténtico, para confiar en él.

**CASO DE USO · PASO A PASO**

1.  Al completar la última sesión del módulo, se activa «Crear mi certificado» en el perfil del builder. Antes, el botón está bloqueado y muestra cuántas sesiones faltan.
2.  Ve el certificado con su ID único, nombre, habilidad con nombre oficial y capa, fecha, metodología (marco BESSI) y psicóloga.
3.  Lo comparte (LinkedIn o link) o lo descarga en PDF.
4.  Quien recibe el link abre una página pública que muestra: **Válido**, nombre, habilidad, fecha y emisor.

**SI ALGO SALE DISTINTO**

- **El certificado fue revocado o el ID no existe:** la página pública lo indica claramente.

**REQUERIMIENTOS DEL SISTEMA**

| **ID** | **Requerimiento**                                                            | **Estado hoy** | **Nota**                                                              |
| ------ | ---------------------------------------------------------------------------- | -------------- | --------------------------------------------------------------------- |
| R-J-01 | Emitir el certificado al completar todas las sesiones del módulo.            | **Existe**     |                                                                       |
| R-J-02 | Datos del certificado: ID, nombre, habilidad, capa, fecha y metodología.     | **Existe**     |                                                                       |
| R-J-03 | Cambiar el texto «verificable en blockchain» por «Certificado verificable».  | **Falta**      | Glosario.                                                             |
| R-J-04 | Compartir y descargar en PDF.                                                | **Existe**     | El botón de compartir es genérico; falta el atajo directo a LinkedIn. |
| R-J-05 | **Página pública de verificación** por link o por ID, sin ingresar a la app. | **Falta**      | Recomendado y aprobado.                                               |
| R-J-06 | Indicar la psicóloga y la supervisión del equipo de psicología.              | **Falta**      |                                                                       |

### K. Perfil y datos personales

**Actor:** Builder

**COMPORTAMIENTO OBSERVADO**

- La persona quiere ver en un solo lugar sus sesiones y certificados, corregir sus datos y saber qué se guarda sobre ella.

**HISTORIA DE USUARIO**

Como **builder**, quiero ver mis sesiones, mis certificados y mis datos, y poder editarlos o pedir su eliminación, para saber qué me toca y controlar mi información.

**CASO DE USO · PASO A PASO**

1.  La persona abre Perfil: ve su próxima sesión y los accesos a Mis sesiones, Mis certificados, Mis pagos, Mis datos y Mis pruebas.
2.  En Mis sesiones ve cada una con su estado y confirma las que ya realizó.
3.  En Mis datos edita su nombre, repite el check o pide eliminar su cuenta.

**REQUERIMIENTOS DEL SISTEMA**

| **ID** | **Requerimiento**                                                                                           | **Estado hoy** | **Nota**                                                 |
| ------ | ----------------------------------------------------------------------------------------------------------- | -------------- | -------------------------------------------------------- |
| R-K-01 | Ver correo, nombre y saldo; editar el nombre.                                                               | **Existe**     | El saldo y la dirección se muestran con lenguaje cripto. |
| R-K-02 | Descargar o eliminar mis datos.                                                                             | **Falta**      | Requisito legal de privacidad.                           |
| R-K-03 | Política de privacidad y términos visibles.                                                                 | **Falta**      | Prototipo K6. Textos legales por definir.                |
| R-K-04 | Mis sesiones: lista por módulo, con estado, filtros y acceso a cada sesión.                                 | **Parcial**    | Amplía el historial actual (R-H-06).                     |
| R-K-05 | Mis certificados: avance por módulo y «Crear mi certificado», bloqueado hasta completar todas las sesiones. | **Falta**      | Prototipo K.                                             |
| R-K-06 | Mis pruebas: solo si están pendientes o completadas y su fecha.                                             | **Falta**      | D-35, D-40 y D-63. La devolución se da en las sesiones.  |
| R-K-07 | Mis pagos: cada pago con su estado y su comprobante.                                                        | **Falta**      | Prototipo K4.                                            |
| R-K-08 | Mis avisos: lista de avisos en la app y elección de cuáles llegan también por correo.                       | **Falta**      | Prototipo K5.                                            |

### L. Notificaciones y recordatorios

**Actor:** Builder · Psicóloga

**COMPORTAMIENTO OBSERVADO**

- La gente olvida las citas, las confirmaciones y el check a medias si nada se lo recuerda.

**HISTORIA DE USUARIO**

Como **builder**, quiero recibir recordatorios por correo y en la app, para no perder sesiones ni pagos.

**CASO DE USO · PASO A PASO**

1.  El sistema envía cada aviso según la tabla del borrador original (sección 5), con los textos ajustados al glosario.

**REQUERIMIENTOS DEL SISTEMA**

| **ID** | **Requerimiento**                                                                             | **Estado hoy** | **Nota**                                            |
| ------ | --------------------------------------------------------------------------------------------- | -------------- | --------------------------------------------------- |
| R-L-01 | Check abandonado: recordatorio a las 24 h (correo y app).                                     | **Falta**      |                                                     |
| R-L-02 | Reserva y pago exitosos: confirmación con evento de calendario y cómo entrar por Google Meet. | **Falta**      |                                                     |
| R-L-03 | Sesión próxima: avisos 24 h y 1 h antes.                                                      | **Falta**      |                                                     |
| R-L-04 | Hora de entrar: aviso 10 minutos antes con el botón de Google Meet.                           | **Falta**      | Hoy solo se activa el botón; falta el aviso (D-58). |
| R-L-05 | Al terminar una sesión iniciada: «Confirma tu sesión».                                        | **Falta**      |                                                     |
| R-L-06 | Aviso antes de la liberación automática del pago.                                             | **Falta**      |                                                     |
| R-L-07 | Certificado emitido.                                                                          | **Falta**      |                                                     |
| R-L-08 | Avisos a la psicóloga: reserva nueva, cancelación, reprogramación y disputa.                  | **Falta**      |                                                     |
| R-L-09 | Propuesta de profesional lista (terapia), sin usar la palabra «terapia» en el aviso.          | **Falta**      | D-41 y D-42.                                        |
| R-L-10 | Respuesta al problema reportado.                                                              | **Falta**      | Ver R-I-03.                                         |

### M. Panel de la psicóloga

**Actor:** Psicóloga

**COMPORTAMIENTO OBSERVADO**

- La psicóloga organiza su semana y necesita saber quién viene, qué entrena y cómo le fue en el check.
- Necesita confirmar sesiones, marcar inasistencias y ver lo que cobró.

**HISTORIA DE USUARIO**

Como **psicóloga**, quiero cargar mi disponibilidad, ver mi agenda y el check de mis builders, y confirmar sesiones, para trabajar sin herramientas sueltas.

**CASO DE USO · PASO A PASO**

1.  Ingresa con su cuenta y conecta una vez su Google Calendar.
2.  Carga y edita sus horarios disponibles.
3.  Ve su agenda: builder, módulo o terapia, y número de sesión. El resultado del check lo ve en el sitio de pacientes.
4.  Al empezar cada sesión la marca como iniciada. Si el builder no se presenta, lo indica.
5.  Marca si el BESSI y el Big Five ya se completaron. Los resultados quedan en el sitio de pacientes, no en la app.
6.  Ve sus cobros (pendientes, liberados y en disputa) y retira su saldo en bolivianos.

**SI ALGO SALE DISTINTO**

- **Necesita bloquear un día:** lo marca como no disponible; las reservas existentes se le avisan al builder para reprogramar.

**REQUERIMIENTOS DEL SISTEMA**

| **ID** | **Requerimiento**                                                                                                                                                                               | **Estado hoy** | **Nota**                                                                                                  |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- | --------------------------------------------------------------------------------------------------------- |
| R-M-01 | Ingreso de psicóloga con permisos propios, solo con un correo registrado antes por FSH.                                                                                                         | **Falta**      |                                                                                                           |
| R-M-02 | Cargar, editar y bloquear disponibilidad.                                                                                                                                                       | **Falta**      | Decisión: se carga en la app.                                                                             |
| R-M-03 | Conectar Google Calendar para crear el Meet de cada sesión.                                                                                                                                     | **Falta**      |                                                                                                           |
| R-M-04 | Ver la agenda con los datos del builder.                                                                                                                                                        | **Falta**      |                                                                                                           |
| R-M-05 | Marcar la sesión como iniciada (de 5 minutos antes a 5 minutos después de la hora) o marcar que el builder no se presentó.                                                                      | **Falta**      | D-54. Prototipo M3.                                                                                       |
| R-M-06 | Registrar solo el estado del BESSI y del Big Five (pendiente o completado) y su fecha. Las respuestas, los puntajes y el informe se guardan en el sitio de pacientes (R-M-15), nunca en la app. | **Falta**      | Decisión del 15/12/2026 (D-35). El builder recibe la devolución en las sesiones (D-63).                   |
| R-M-07 | Ver el estado del consentimiento firmado (terapia).                                                                                                                                             | **Falta**      |                                                                                                           |
| R-M-08 | Ver los cobros y tener una cuenta de cobro propia.                                                                                                                                              | **Falta**      | Prototipo M.                                                                                              |
| R-M-09 | Completar su perfil al entrar por primera vez: nombre, foto, biografía e idiomas.                                                                                                               | **Falta**      | Prototipo M.                                                                                              |
| R-M-10 | Retirar su saldo en bolivianos (Bs).                                                                                                                                                            | **Falta**      | Prototipo M. Cobra un monto fijo por sesión (D-60). Comisión, medio y plazo por definir (RN-18, doc. 02). |
| R-M-11 | Crear un módulo (nombre, descripción corta, pautas, capa, número de sesiones y duración), guardarlo como borrador y enviarlo a revisión.                                                        | **Falta**      | D-47, D-51 y D-53. Prototipo M2.                                                                          |
| R-M-12 | Calendario semanal con un color por estado: disponible, programada, iniciada, confirmada y no realizada.                                                                                        | **Falta**      | D-45. Prototipo M3.                                                                                       |
| R-M-13 | Ver la ficha del builder: nombre, profesión, edad, módulo actual y módulos pasados.                                                                                                             | **Falta**      | D-49. Prototipo M3.                                                                                       |
| R-M-14 | Cambiar un módulo publicado crea una versión nueva, que también pasa por revisión. Cada builder termina con la versión que eligió.                                                              | **Falta**      | D-52. Prototipo M2.                                                                                       |
| R-M-15 | Sitio de pacientes: sitio privado con su propia base de datos, solo para información del paciente. Cada psicóloga entra con un segundo paso de verificación y ve solo a sus builders.           | **Falta**      | D-62. Prototipo Q. La administración da y quita accesos, pero no ve el contenido.                         |
| R-M-16 | Carpeta de cada builder con su Human Stack Check, su BESSI, su Big Five y las notas de la psicóloga.                                                                                            | **Falta**      | D-62 y D-63. Prototipos Q y Q2. Falta la licencia del BESSI y el plazo de conservación.                   |
| R-M-17 | Escribir y corregir notas, conservando la versión anterior. Cada psicóloga ve solo las suyas.                                                                                                   | **Falta**      | D-62 y D-63. Prototipo Q.                                                                                 |
| R-M-18 | Registro de accesos del sitio de pacientes: quién abrió cada carpeta y cuándo. La app solo recibe el estado de las pruebas y su fecha.                                                          | **Falta**      | D-62. Prototipo Q.                                                                                        |

### N. Panel de administración

**Actor:** Equipo FSH

**COMPORTAMIENTO OBSERVADO**

- El equipo necesita resolver disputas, sumar psicólogas, cambiar precios y ver cómo va la plataforma, sin tocar el código.

**HISTORIA DE USUARIO**

Como **administración de FSH**, quiero un panel para gestionar psicólogas, módulos, precios y disputas, para operar la plataforma día a día.

**CASO DE USO · PASO A PASO**

1.  Ingresa con un rol de administración.
2.  Ve las disputas abiertas, revisa los datos y resuelve.
3.  Da de alta o de baja a las psicólogas. Revisa los módulos nuevos y los publica, o los devuelve con comentarios. Fija los precios y las monedas.
4.  Consulta las métricas: personas registradas, checks, sesiones, ingresos y certificados.

**REQUERIMIENTOS DEL SISTEMA**

| **ID** | **Requerimiento**                                                                                       | **Estado hoy** | **Nota**                                                            |
| ------ | ------------------------------------------------------------------------------------------------------- | -------------- | ------------------------------------------------------------------- |
| R-N-01 | Resolver disputas con historial y avisos a las partes.                                                  | **Falta**      | Prototipo N3.                                                       |
| R-N-02 | Gestionar psicólogas (alta, baja, perfil, cuenta de cobro).                                             | **Falta**      | D-61. Prototipo N.                                                  |
| R-N-03 | Gestionar los módulos y su disponibilidad en el catálogo.                                               | **Falta**      | Hoy está fijo en el código. Prototipo N2.                           |
| R-N-04 | Métricas generales, con filtro por fechas y sin datos sensibles.                                        | **Falta**      | Prototipo N3.                                                       |
| R-N-05 | Ver solicitudes de contacto de empresas.                                                                | **Falta**      | Prototipo N3.                                                       |
| R-N-06 | Revocar un certificado emitido por error.                                                               | **Falta**      | Prototipo N3.                                                       |
| R-N-07 | Revisar los módulos enviados y publicarlos, o devolverlos con comentarios.                              | **Falta**      | D-47 y D-53. Prototipo N2. Por definir quién revisa y en qué plazo. |
| R-N-08 | Activar o desactivar monedas y fijar el precio por sesión en cada una. Lo ya pagado conserva su precio. | **Falta**      | D-59. Prototipo N2. Por ahora, bolivianos y pesos argentinos.       |
| R-N-09 | Fijar el monto en bolivianos que cobra la psicóloga por sesión.                                         | **Falta**      | D-60. Prototipo N2.                                                 |
| R-N-10 | Lista de pendientes: pagos y retiros fallidos, sesiones sin iniciar y módulos por revisar.              | **Falta**      | D-61. Prototipo N3.                                                 |
| R-N-11 | Historial de cambios: quién cambió un precio, una moneda, un monto o un acceso, y cuándo.               | **Falta**      | D-61. Prototipo N3.                                                 |

### O. Landing y contacto de empresas

**Actor:** Visitante · Empresa

**COMPORTAMIENTO OBSERVADO**

- Builders, comunidades y empresas llegan a la web para entender qué es FSH antes de entrar.
- Las empresas por ahora solo quieren conversar.

**HISTORIA DE USUARIO**

Como **empresa**, quiero dejar mis datos de contacto desde la web, para que FSH me explique cómo trabajar con mi equipo.

**CASO DE USO · PASO A PASO**

1.  El visitante lee la landing: qué es FSH, cómo funciona, los módulos y las preguntas frecuentes.
2.  El builder presiona «Haz tu Human Stack Check gratis». La empresa usa el formulario o escribe por WhatsApp.
3.  El formulario pide nombre, empresa o comunidad, correo, tamaño del equipo y, si quiere, qué necesita. Avisa si falta un dato o si el correo no es válido, y al enviarlo confirma que se recibió.

**REQUERIMIENTOS DEL SISTEMA**

| **ID** | **Requerimiento**                                                                                             | **Estado hoy** | **Nota**                                                                                                                 |
| ------ | ------------------------------------------------------------------------------------------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------ |
| R-O-01 | Landing pública.                                                                                              | **Existe**     |                                                                                                                          |
| R-O-02 | Una sola landing: título de la versión B y cuerpo de la versión C, adaptada a computadora, tableta y celular. | **En curso**   | D-30 y D-50. Prototipo O aprobado; falta pasarlo a la web.                                                               |
| R-O-03 | Formulario de contacto para empresas que llegue al equipo.                                                    | **Parcial**    | Hoy «Contacto» abre una página de GitHub. Prototipo O. Por definir: correo que recibe los mensajes y plazo de respuesta. |
| R-O-04 | Landing sin lenguaje cripto y con precio «en evaluación».                                                     | **Falta**      |                                                                                                                          |
| R-O-05 | Mostrar los módulos disponibles, las preguntas frecuentes y un botón de WhatsApp en la landing.               | **Falta**      | D-50. Prototipo O. Número de WhatsApp por definir.                                                                       |

### P. Requerimientos transversales

**Actor:** Todo el sistema

**COMPORTAMIENTO OBSERVADO**

- Son condiciones que afectan a todos los componentes.

**REQUERIMIENTOS DEL SISTEMA**

| **ID** | **Requerimiento**                                                                                                   | **Estado hoy** | **Nota**                                                                                                                                                        |
| ------ | ------------------------------------------------------------------------------------------------------------------- | -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R-P-01 | **Servidor y base de datos**: cuentas, reservas, nombres y consentimientos guardados fuera del navegador.           | **Falta**      | Hoy todo vive en el navegador de la persona. Es la base de casi todo lo que falta. La comparten la app, el panel de la psicóloga y el de administración (D-61). |
| R-P-02 | **Lenguaje sin cripto** en toda la app, según el glosario (doc. 05).                                                | **Falta**      | Decisión del 25/11/2026.                                                                                                                                        |
| R-P-03 | Nombres oficiales BESSI-Sp con su explicación simple.                                                               | **Parcial**    | Los nombres oficiales ya están.                                                                                                                                 |
| R-P-04 | Español; inglés en consulta.                                                                                        | **Existe**     | Solo español.                                                                                                                                                   |
| R-P-05 | Privacidad: datos sensibles cifrados, acceso por rol y registro de accesos.                                         | **Falta**      |                                                                                                                                                                 |
| R-P-06 | Términos, privacidad y consentimiento revisados legalmente para Latinoamérica.                                      | **Falta**      |                                                                                                                                                                 |
| R-P-07 | Prueba completa con una cuenta real antes de lanzar.                                                                | **Falta**      |                                                                                                                                                                 |
| R-P-09 | Textos de la app: cambiar «1 a 1» por «sesiones individuales» y usar el nuevo aviso del Human Stack Check (R-B-02). | **Falta**      | Hoy la app dice «1 a 1» en la landing, el panel y el check. Decisión del 26/11/2026.                                                                            |
| R-P-08 | Accesibilidad básica (contraste, teclado, lectores de pantalla).                                                    | **Parcial**    | La app usa etiquetas de accesibilidad; falta una revisión completa.                                                                                             |
| R-P-10 | Página de Ayuda en el menú, con temas frecuentes y acceso a WhatsApp.                                               | **Falta**      | Prototipo K3.                                                                                                                                                   |

## 5. Resumen del estado

El documento tiene **140 requerimientos** en 16 componentes.

| **Estado**      | **Cantidad** |
| --------------- | ------------ |
| **Existe**      | 23           |
| **Parcial**     | 17           |
| **Falta**       | 97           |
| **Pendiente**   | 1            |
| **Provisional** | 1            |
| **En curso**    | 1            |

| **Componente**                                  | **Existe** | **Parcial** | **Falta / otros** |
| ----------------------------------------------- | ---------- | ----------- | ----------------- |
| **A. Cuenta e ingreso**                         | 4          | 1           | 4                 |
| **B. Human Stack Check (evaluación inicial)**   | 2          | 1           | 3                 |
| **C. Panel principal**                          | 2          | 1           | 2                 |
| **D. Catálogo y detalle del módulo**            | 2          | 4           | 1                 |
| **E. Servicio de Terapia Psicológica**          | 0          | 0           | 9                 |
| **F. Agenda y reprogramación**                  | 2          | 0           | 7                 |
| **G. Pago protegido**                           | 2          | 2           | 6                 |
| **H. Sesión y confirmación**                    | 2          | 4           | 4                 |
| **I. Problemas, inasistencias y cancelaciones** | 1          | 0           | 6                 |
| **J. Certificados verificables**                | 3          | 0           | 3                 |
| **K. Perfil y datos personales**                | 1          | 1           | 6                 |
| **L. Notificaciones y recordatorios**           | 0          | 0           | 10                |
| **M. Panel de la psicóloga**                    | 0          | 0           | 18                |
| **N. Panel de administración**                  | 0          | 0           | 11                |
| **O. Landing y contacto de empresas**           | 1          | 1           | 3                 |
| **P. Requerimientos transversales**             | 1          | 2           | 7                 |

### Lo más importante que falta construir

Este orden es una sugerencia según las dependencias; la prioridad final la decide el equipo.

1.  **Servidor y base de datos (R-P-01):** sin esto no hay borrador del check, disponibilidad real ni paneles.
2.  **Lenguaje sin cripto (R-P-02)** en la app y las landings.
3.  **Panel de la psicóloga (M):** disponibilidad, confirmación real y cobro en cuenta propia.
4.  **Agenda real de cada psicóloga** (F) y marca de la sesión por la psicóloga (H).
5.  **Medios de pago para Latinoamérica (G)**, cuando el equipo los defina.
6.  **Página pública de verificación de certificados (J).**
7.  **Servicio de Terapia (E)**, cuando estén definidas sus reglas.
8.  **Panel de administración y disputas (N, I)** y **notificaciones (L).**
