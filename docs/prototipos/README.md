# Prototipos aprobados

30 tableros: 29 pantallas o flujos y un índice. Aprobados el 17 de diciembre de 2026. Son la referencia de diseño; las reglas las definen los casos de `qa/casos/`.

## Cómo verlos

| Forma                               | Dónde                                                                                  |
| ----------------------------------- | -------------------------------------------------------------------------------------- |
| Capturas de cada paso y alternativa | [`capturas/`](capturas/). Sirven para revisar sin permisos                             |
| Código de cada tablero              | [`tableros/`](tableros/). Para copiar textos, medidas, colores y estados               |
| Versión que se puede clicar         | <https://claude.ai/artifact/FhTrXXZzPGaLghpufU52Pg>. Es privada: pide acceso al equipo |

Los tableros miden 1440 × 900. A la izquierda están los pasos y «Si algo sale distinto». A la derecha está la pantalla de la app. **El panel izquierdo explica el flujo: no se programa.**

Las capturas están al 80 % del tamaño real. Se llaman `<orden>_<tablero>_<paso o alternativa>-<número>.webp`. El número de alternativa es el orden en «Si algo sale distinto».

## Cómo leer un `.dc.html`

No se abren directamente en el navegador: necesitan el visor del lienzo, que no está en este repositorio.

- `this.state.s` es el estado que se está mostrando.
- `STEPS` es el recorrido normal y `ALTS`, lo que puede salir distinto.
- `<sc-if>` muestra un bloque según el estado y `<sc-for>` repite una lista. `{{ }}` escribe un valor.
- `/_blob/<id>` es la imagen `imagenes-carita/<id>.svg`.
- Algunos tableros se pasan datos con `sessionStorage`. Es solo para la demostración: no lo copies a la app.

Los nombres, correos y fechas son de ejemplo.

## Estilo

| Elemento                    | Valor                                                                                                                         |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Fondo                       | `#FBF6EC`, tarjetas `#FFFFFF`, bordes `#EADFC9`                                                                               |
| Botón principal             | `#C2410C` con texto blanco. No se usan botones negros                                                                         |
| Botón secundario y detalles | Café `#6B3A1E`                                                                                                                |
| Texto                       | `#0A0F1E`, secundario `#3A3F4E` y `#4A4F5E`                                                                                   |
| Títulos                     | Bricolage Grotesque. Cuerpo: Inter. Símbolos y etiquetas: JetBrains Mono                                                      |
| Adornos                     | Franja de 5 colores de capa, montañas con camino punteado, nubes y símbolos de código. Máximo 2 con movimiento por pantalla   |
| Movimiento                  | Todo se detiene si la persona activa «reducir movimiento». El confeti aparece solo en logros                                  |
| Estados de la sesión        | Programada: amarillo. Iniciada: naranja. Confirmada: verde. No realizada: rojo. Disponible: celeste, solo para la profesional |

El estado siempre lleva texto, no solo color.

## Carita, la mascota

Es el logo hecho personaje: una cara naranja con brazos en forma de `<` y `>`.

- El brazo `<` es azul y va a la izquierda de la imagen. El brazo `>` es verde y va a la derecha.
- Borde de la cabeza `#D24A17`, nunca negro. Contorno blanco y sombra suave.
- Con un objeto adelante va sin botitas. Con el objeto al costado, las conserva.
- Nada tapa los ojos. Ancho mínimo: 120 px, salvo los adornos pequeños.
- Cada imagen lleva un texto alternativo con la emoción y la acción. Si es solo un adorno, `alt` vacío.
- Usa las imágenes que ya existen antes de hacer una nueva.

## Tableros

| Letra     | Archivo                                                                                                                   |
| --------- | ------------------------------------------------------------------------------------------------------------------------- |
| Índice    | `Main`                                                                                                                    |
| A a L     | App del builder. C2 es Mi módulo; F2, el cambio de la profesional; K2 a K6, calendario, ayuda, pagos, avisos y privacidad |
| M, M2, M3 | Profesional: cuenta y cobros, módulos, agenda                                                                             |
| N, N2, N3 | Administración: acceso, precios y módulos, métricas y pendientes                                                          |
| O, O2     | Landing en computadora y en celular                                                                                       |
| Q, Q2     | Sitio de pacientes y pruebas por enlace                                                                                   |

La relación con los casos y el código está en [`../pantallas-y-casos.md`](../pantallas-y-casos.md).
