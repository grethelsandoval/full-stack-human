# Formato de las tareas

El script convierte cada tarea en un issue con cinco secciones: definición, dependencias, descripción, referencias de diseño y pruebas unitarias.

```json
{
  "slug": "agenda",
  "automerge": true,
  "tareas": [
    {
      "clave": "reprogramar-24h",
      "titulo": "Reprogramar con menos de 24 h",
      "definicion": "El alumno puede reprogramar una vez una sesión pagada a menos de 24 h, y cuenta como su primera falta.",
      "riesgo": "alto",
      "dependencias": ["contrato-faltas"],
      "descripcion": "Qué cambia, dónde, qué decisiones ya están tomadas y qué queda fuera.",
      "archivos": ["src/dapp/reschedule.ts", "src/dapp/reschedule.test.ts"],
      "referencias": [
        {
          "nombre": "Agenda, versión aprobada",
          "enlace": "https://claude.ai/…",
          "detalle": "Aviso antes de confirmar, en una tarjeta con el antes y el después. Botones: «Reprogramar» y «Volver»."
        }
      ],
      "pruebas": [
        {
          "caso": "CP-F-03",
          "archivo": "src/dapp/reschedule.test.ts",
          "espera": "Dado un alumno sin faltas y una sesión a 3 h, al reprogramar se guarda la nueva fecha, se registra una falta y no se cobra."
        }
      ]
    }
  ]
}
```

| Campo | Reglas |
| --- | --- |
| `slug`, `clave` | Minúsculas, números y guiones. No los cambies después de publicar: identifican el issue |
| `automerge` | Opcional, `true` por defecto: al terminar, el build se integra solo en `main`. Con `false` deja el PR abierto |
| `definicion` | Una o dos frases con el resultado que se puede comprobar |
| `riesgo` | `normal` o `alto`. Alto: pagos, datos personales, accesos o algo difícil de deshacer |
| `dependencias` | Claves de otras tareas. `[]` se publica como **AFK**: no depende de nadie |
| `descripcion` | Lo necesario para construir sin preguntar |
| `archivos` | Rutas exactas que se crean o cambian, pruebas incluidas. Sin comodines |
| `referencias` | Artefactos de diseño. `[]` solo si la tarea no tiene interfaz |
| `pruebas` | Al menos una. `caso` es opcional; `archivo` termina en `.test.ts` o `.test.tsx` y también va en `archivos` |
| `decision` | Opcional. La pregunta que debe responder el usuario. Mientras exista, nadie toma la tarea |

## Referencias de diseño

Un artefacto puede ser privado y el agente cloud no siempre podrá abrirlo. Por eso `detalle` es obligatorio y describe lo que hace falta para construir: estructura, textos exactos, estados (vacío, cargando, error) y tokens de `src/brand/tokens.css`. El enlace es un apoyo.

## Pruebas

Describe entradas y resultado, no «funciona bien». Incluye el camino normal, los límites y los errores. Si existe un caso en `qa/casos/`, usa su regla tal cual.

## El issue es público

No incluyas claves, correos, datos de personas, nombres de profesionales ni información interna. Si la regla viene de un documento privado, escribe la regla y no el documento.
