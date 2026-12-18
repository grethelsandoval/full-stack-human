# Full Stack Human

Plataforma de sesiones individuales para entrenar habilidades de personas que trabajan en tecnología. Hay cuatro partes: la app del builder, el panel de la profesional, administración y el sitio de pacientes.

Empieza por [`docs/README.md`](docs/README.md) si vas a programar. Los 162 casos aprobados están en [`qa/casos/`](qa/casos/README.md).

## Cómo está armada

Un repositorio, dos sitios y dos bases. El navegador no escribe en la base: todo pasa por `/api`.

```
src/  landing, builder, profesional, admin     pacientes/src/
api/  /api/*                                    pacientes/api/
servidor/                                       pacientes/servidor/
    |                                                |
Supabase: cuentas, agenda, pagos, módulos,     Supabase: check, pruebas,
certificados, avisos, accesos                  puntajes, notas
                 \____ compartido/: mensajes firmados ____/
```

| Carpeta | Qué va |
| --- | --- |
| `src/dominio/` | Reglas puras |
| `servidor/` | Casos de uso y rutas |
| `src/dapp/` | App del builder (`/app`) |
| `src/profesional/`, `src/admin/` | Paneles |
| `src/landing/` | Landing |
| `pacientes/` | Sitio de pacientes (workspace de npm) |
| `compartido/` | Firma entre los dos sitios |
| `supabase/` | Migraciones de cada base |
| `pruebas/` | Postgres en memoria y cobertura de casos |
| `qa/casos/` | Casos de prueba |

Sin `VITE_SUPABASE_URL`, `/app` sigue en el modo de prueba local y no llama a un servicio real. Ese modo no es la plataforma publicada. Los paneles y el sitio de pacientes, si no pueden atender, dicen «Disponible pronto».

## Decisiones ya tomadas

El detalle está en [`.claude/builds/plataforma.md`](.claude/builds/plataforma.md). En corto:

1. Los textos no usan palabras de cripto. Dicen «sesiones individuales» y el precio va en la moneda del alumno.
2. El pago usa un conector simulado hasta elegir proveedor. El certificado se comprueba en la página de FSH.
3. El horario se reserva 15 minutos mientras se paga.
4. El módulo completo no tiene descuento.
5. La profesional cobra un monto fijo por cada sesión cuyo pago se libera.
6. Administración puede liberar, devolver o reprogramar. No dividir.
7. Borrar la cuenta no es posible con sesiones pagadas pendientes. Los datos personales se borran y los certificados dejan de valer.
8. El sitio de pacientes pide el nombre del builder y no lo guarda.
9. Los mensajes de empresas llegan a «Por resolver», sin correo.
10. Los avisos van por la app. El correo queda apagado hasta elegir proveedor.
11. La landing nueva se publica al terminar el build.

## Desarrollo

Node 24 y npm 11.10 o superior.

```sh
npm ci
npm run dev
```

```sh
npm test
npm run lint
npm run build
```

`npm test` ejecuta las pruebas de la app y las del sitio de pacientes. No se conecta a una base ni a un servicio real.

## Antes de abrir la plataforma

Una persona tiene que probar, con cuentas de ejemplo:

- Entrar con Google de verdad (CP-A-01).
- Una videollamada en la sala fija, desde dos dispositivos (CP-H-04). La sala nueva por sesión todavía no está conectada.
- Descargar el certificado en PDF y mirar que salga completo (CP-J-06).

Todavía no se puede abrir con cobros reales, retiros, las preguntas del BESSI y del Big Five, ni un plazo para conservar la carpeta: falta elegir proveedor, la licencia y la definición legal. Terapia y cancelar con devolución no tienen casos.
