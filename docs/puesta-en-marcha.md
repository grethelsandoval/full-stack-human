# Puesta en marcha

Esta guía es para dejar los dos sitios en internet: la app y el sitio de pacientes. No hace falta programar. Sí hace falta una cuenta en cada servicio y anotar las claves en su configuración, nunca en este repositorio.

Hay dos bases de datos y dos sitios. La de pacientes guarda el check, las pruebas y las notas. La de la app guarda cuentas, agenda, pagos y certificados. No se mezclan.

Los precios cambian. Antes de crear algo de pago, confirma el plan y el costo en la página oficial. Esta guía no copia cifras.

| Servicio | Para qué | Dónde confirmar el precio |
| --- | --- | --- |
| Supabase | Las dos bases y el inicio de sesión | <https://supabase.com/pricing> |
| Vercel | Los dos sitios | <https://vercel.com/pricing> |
| Google Cloud | El botón «Entrar con Google» | <https://cloud.google.com/pricing> |

El inicio de sesión con Google no tiene una línea de precio propia en esta guía. Si Google pide una cuenta de facturación, la decisión está en esa página.

## 1. Los dos proyectos de Supabase

Crea dos proyectos, en organizaciones distintas. Al crear el segundo, elige una organización nueva, no la del primero. Así una clave o una copia de seguridad no vive en el mismo lugar que la otra.

En los dos, la región es **South America (São Paulo)**. Confirma en la página de precios si esa región y las copias de seguridad entran en el plan que elijas.

1. Entra a <https://supabase.com/dashboard> y crea la organización de la app. Crea ahí el proyecto de la app, en São Paulo.
2. Crea otra organización y, dentro, el proyecto de pacientes, también en São Paulo.
3. En cada proyecto anota, sin pegarlos en el repositorio:
   - la dirección del proyecto (empieza por `https://` y termina en `.supabase.co`);
   - la clave anónima, la que Supabase llama *anon* o *publishable* (es pública a propósito: con ella el navegador inicia sesión, y la base igual no deja leer ni escribir directo);
   - la cadena de conexión del modo **Transaction pooler**. Esa es `DATABASE_URL`. No es la clave anónima. Solo va en el servidor.

## 2. Los dos proyectos de Vercel

Los dos salen de este mismo repositorio. Confirma el plan en <https://vercel.com/pricing>. Un sitio comercial puede necesitar un plan de pago: la página lo dice.

1. Importa el repositorio. Ese proyecto es la app. No cambies la carpeta raíz: se queda en la raíz del repositorio. El archivo `vercel.json` de la raíz ya dice cómo se compila.
2. Importa el mismo repositorio otra vez. En **Root Directory** escribe `pacientes`. Ese proyecto es el sitio de pacientes. Usa el `vercel.json` de esa carpeta.
3. Todavía no publiques las variables. Van en el paso 7, cuando existan los dos sitios y las dos bases.

## 3. Google

Cada proyecto de Supabase tiene su propio inicio con Google. Conviene un cliente de Google por sitio, para que el secreto de uno no esté en el otro.

Haz esto una vez por proyecto de Supabase:

1. En <https://console.cloud.google.com/> crea un proyecto de Google (un nombre del producto, como «FSH app» o «FSH pacientes», no el de una persona).
2. Configura la pantalla de consentimiento que Google pide. El nombre visible puede ser «Full Stack Human». El correo de soporte es del equipo, no de un paciente.
3. En «APIs y servicios», «Credenciales», crea un **ID de cliente de OAuth** de tipo aplicación web.
4. En «URI de redirección autorizados» pega la dirección de ese Supabase seguida de `/auth/v1/callback`. Queda así: `https://` + el nombre del proyecto + `.supabase.co/auth/v1/callback`.
5. Copia el identificador de cliente y el secreto al proyecto de Supabase: **Authentication → Providers → Google**, y actívalo.
6. En **Authentication → URL Configuration** de ese Supabase, la dirección del sitio (*Site URL*) es la dirección pública de Vercel de ese mismo sitio (la app o pacientes). Añádela también a las direcciones de redirección permitidas.

Repite con el otro Supabase y el otro cliente de Google. El secreto de Google se pega en Supabase, no en el repositorio.

## 4. Segundo paso

Solo en el proyecto de Supabase de **pacientes**. La app no lo usa.

1. Abre **Authentication → Multi-Factor** (o «MFA»).
2. Activa el factor **TOTP**: el código de una app de autenticación, no un mensaje de texto.
3. La primera vez que una profesional entre, el sitio muestra un código QR para dar de alta esa app. Después le pide el código de 6 números. Sin ese código el sitio no muestra datos.

## 5. Migraciones

En cada proyecto de Supabase abre el **SQL Editor**. Pega el archivo, ejecútalo, y sigue con el siguiente. El orden importa. Si uno avisa que algo ya existe, no sigas con el próximo hasta saber por qué.

En la base de la **app**, en este orden:

1. `supabase/app/migrations/0001_base.sql`
2. `supabase/app/migrations/0002_aviso_certificado_anulado.sql`
3. `supabase/app/migrations/0003_mensajes_recibidos.sql`
4. `supabase/app/migrations/0010_empresas.sql`

En la base de **pacientes**:

1. `supabase/pacientes/migrations/0001_base.sql`

No ejecutes todavía `cron.sql`. No está en la carpeta de migraciones y las pruebas no lo corren. Va en el paso 8, cuando el sitio ya tiene dirección.

Estas migraciones solo avanzan. No hay un archivo para deshacerlas.

## 6. La primera persona de administración

Solo en la base de la **app**. Un correo tiene un solo rol: administración o profesional, no los dos.

En el SQL Editor, cambia el ejemplo por el correo de Google de quien va a administrar, todo en minúsculas, y ejecútalo:

```sql
insert into administradores (correo, agregado_en)
values ('administracion@ejemplo.com', now());
```

`administracion@ejemplo.com` es un ejemplo. Sustitúyelo. No dejes un correo real escrito en un archivo del repositorio.

Esa persona entra a la app con Google, con ese mismo correo. El sitio de pacientes no tiene esta tabla: ahí entra quien ya es profesional y vinculó su cuenta.

## 7. Variables de cada sitio, y quién las ve

En Vercel, cada proyecto tiene **Settings → Environment Variables**. Cárgalas en **Production**.

Hay dos clases:

- Las que empiezan por `VITE_` viajan dentro del sitio. Quien abre la página puede verlas. Solo van ahí datos públicos: la dirección de Supabase, la clave anónima y la dirección del otro sitio.
- Las demás se quedan en el servidor. Las ve quien puede abrir la configuración de ese proyecto en Vercel. No las pongas en una variable `VITE_`, ni en el repositorio, ni en un chat.

`URL_PACIENTES` es la dirección pública del sitio de pacientes (con `https`, sin barra al final). La app la usa para el pase de vinculación de la profesional: desde su panel pide un pase de un solo uso y el navegador abre esa dirección. La misma dirección va en `FSH_URL_PACIENTES` (el servidor de la app envía mensajes) y en `VITE_URL_PACIENTES` (el navegador).

### App

| Variable | Qué es | Quién la ve |
| --- | --- | --- |
| `DATABASE_URL` | Conexión a la base de la app (el pooler) | Solo el servidor |
| `VITE_SUPABASE_URL` | Dirección del Supabase de la app | El navegador |
| `VITE_SUPABASE_ANON_KEY` | Clave anónima de ese Supabase | El navegador |
| `URL_PACIENTES` | Dirección pública del sitio de pacientes, para el pase de la profesional | Solo el servidor |
| `FSH_URL_PACIENTES` | La misma dirección, para entregar mensajes | Solo el servidor |
| `VITE_URL_PACIENTES` | La misma dirección, para el navegador | El navegador |
| `FSH_PASE_CLAVE_PRIVADA` | Clave privada del pase. La pública va en pacientes | Solo el servidor |
| `FSH_FIRMA_APP_A_PACIENTES` | Clave con la que la app firma lo que envía a pacientes | Solo el servidor. El mismo valor en los dos sitios |
| `FSH_FIRMA_PACIENTES_A_APP` | Clave con la que pacientes firma lo que envía a la app | Solo el servidor. El mismo valor en los dos sitios |
| `FSH_CLAVE_TRABAJOS` | Clave de las tareas cada minuto. No es la de una persona | Solo el servidor |
| `PAGOS_AVISO_CLAVE` | Clave con la que un futuro proveedor de pagos avisa un cobro. Hoy no cobra de verdad: inventa una clave larga y guárdala | Solo el servidor |

`PAGOS_SIMULADOS` y `ARCHIVOS_SIMULADOS` se dejan **vacías** en el sitio publicado. El correo simulado no se enciende: en el sitio publicado el correo queda apagado hasta elegir proveedor.

Para el par del pase, en la Terminal (no guardes la salida en el repositorio):

```sh
openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256
openssl pkey -pubout
```

El primer texto, el que dice `PRIVATE KEY`, va en `FSH_PASE_CLAVE_PRIVADA` de la app. El segundo, el que dice `PUBLIC KEY`, va en `FSH_PASE_CLAVE_PUBLICA` de pacientes. Puedes pegarlos con sus saltos de línea.

Las dos claves de firma son contraseñas distintas, de al menos 32 caracteres, inventadas por ti. No uses la misma para las dos direcciones. `FSH_CLAVE_TRABAJOS` es otra contraseña larga, distinta en cada sitio.

### Pacientes

| Variable | Qué es | Quién la ve |
| --- | --- | --- |
| `DATABASE_URL` | Conexión a la base de pacientes | Solo el servidor |
| `VITE_SUPABASE_URL` | Dirección del Supabase de pacientes | El navegador |
| `VITE_SUPABASE_ANON_KEY` | Clave anónima de ese Supabase | El navegador |
| `VITE_URL_APP` | Dirección pública de la app | El navegador |
| `FSH_URL_APP` | La misma dirección, para enviar mensajes a la app | Solo el servidor |
| `FSH_APP_ORIGEN` | El origen de la app: `https` y el nombre, sin camino. El check solo acepta ese origen | Solo el servidor |
| `FSH_PASE_CLAVE_PUBLICA` | La clave pública del paso anterior | Solo el servidor |
| `FSH_FIRMA_APP_A_PACIENTES` | La misma que en la app | Solo el servidor |
| `FSH_FIRMA_PACIENTES_A_APP` | La misma que en la app | Solo el servidor |
| `FSH_CLAVE_TRABAJOS` | Otra clave, distinta de la de la app | Solo el servidor |

Los nombres, sin valores, están en `.env.example` y en `pacientes/.env.example`.

## 8. Tareas cada minuto

Cada sitio tiene una dirección `POST /api/trabajos`. La llama Supabase cada minuto, con la clave de ese sitio. Si un trabajo falla, los demás siguen. Dos llamadas a la vez no duplican avisos ni liberaciones.

Cuando el sitio ya tiene su dirección pública y `FSH_CLAVE_TRABAJOS` está en Vercel:

1. En el Supabase de ese sitio, **Database → Extensions**, activa `pg_cron` y `pg_net`.
2. Crea dos secretos en Vault (la pantalla Vault del proyecto, o el SQL Editor). Sustituye los textos y no guardes este SQL con los valores reales:

```sql
select vault.create_secret('https://la-direccion-de-este-sitio', 'trabajos_url');
select vault.create_secret('la-clave-de-FSH_CLAVE_TRABAJOS', 'trabajos_clave');
```

`trabajos_url` es la dirección pública, con `https` y sin barra al final. `trabajos_clave` es exactamente `FSH_CLAVE_TRABAJOS` de ese sitio.

3. Pega y ejecuta el archivo de ese proyecto: `supabase/app/cron.sql` en la base de la app, o `supabase/pacientes/cron.sql` en la de pacientes. El archivo no contiene la clave: la lee de Vault.

Para parar el minuto: en el SQL Editor, `select cron.unschedule('fsh-trabajos');`

## 9. Comprobación final

Publica los dos proyectos en Vercel (Production). Luego:

1. La app abre y, sin haber entrado, no pide datos de una persona real.
2. Entra con Google la persona de administración del paso 6. Llega al panel de administración.
3. En pacientes, una profesional invitada ve que esa cuenta no tiene acceso. Una profesional activa, después de vincularse, ve el código QR la primera vez y luego el código de 6 números. Sin ese código no aparecen datos.
4. En la carpeta del repositorio puedes ejecutar `node scripts/comprobar-entorno.mjs app` o `node scripts/comprobar-entorno.mjs pacientes`. Dice los nombres que faltan en ese entorno y, en la app, si `ARCHIVOS_SIMULADOS` o `PAGOS_SIMULADOS` tienen valor. No muestra los valores y no lee archivos `.env`. En tu computador es normal que falten todas: las que valen son las de Vercel. Compara la lista con las variables del proyecto.
5. En el proyecto publicado de la app, `ARCHIVOS_SIMULADOS` y `PAGOS_SIMULADOS` están vacías. El correo simulado no está activo: la función publicada no lo enciende. Aunque alguien pusiera `ARCHIVOS_SIMULADOS=si`, en producción los archivos simulados siguen apagados; déjala vacía igual.
6. Primer despliegue de la app en Vercel, dos cosas que no se pudieron probar sin cuenta:
   - **La función de `/api` se prepara después de compilar.** Al compilar, el repositorio junta el servidor en un solo archivo y, en Vercel, lo deja listo porque Vercel prepara las funciones después de la compilación. En el registro del despliegue se ve el sitio compilado y, a continuación, esa preparación. Si `/api` responde, se preparó.
   - **La función recibe la dirección original.** Abre `https://` + tu sitio + `/api/avisos` sin entrar. Tiene que responder que inicies sesión, no que no encuentra la página. Si dice que no la encuentra, la función solo vio `/api` y perdió el resto de la dirección. El archivo `vercel.json` reenvía `/api/...` a la función; esta comprobación mira que el reenvío no se coma el camino.

7. Espera un minuto y, en Supabase, **Integrations → Cron** (o la tabla `cron.job`) muestra `fsh-trabajos` en los dos proyectos. Un fallo de red en una vuelta no borra la programación: al minuto siguiente vuelve a llamar.

## 10. Copias de seguridad

En cada proyecto de Supabase: **Database → Backups**. Confirma en <https://supabase.com/pricing> si el plan que elegiste guarda copias y por cuántos días. Son dos copias distintas, una por proyecto.

Antes de un cambio grande, anota la hora. No hace falta descargar la base a tu computador para el día a día.

## 11. Cómo volver atrás

- **El sitio.** En Vercel, **Deployments**, elige el despliegue anterior que funcionaba y usa la acción para volver a enviarlo a producción. El nombre del botón está en la pantalla. Confirma en <https://vercel.com/docs/deployments/instant-rollback> si tu plan lo incluye. Hazlo en el proyecto que falló; el otro sitio no cambia solo.
- **La base.** Restaurar una copia la deja como en ese momento y pierde lo que se guardó después. Se hace en **Database → Backups** del proyecto que corresponda. No intentes borrar a mano una migración: en este repositorio solo avanzan.
- **El minuto.** `select cron.unschedule('fsh-trabajos');` en el SQL Editor de ese proyecto. Los sitios siguen; dejan de ejecutarse solos las tareas.
- **Una variable mal puesta.** En Vercel, corrígela y vuelve a publicar. No hace falta tocar la base.

Si vuelves el sitio atrás y la base ya tiene una migración más nueva, el sitio viejo puede no entenderla. En ese caso restaura también la copia de la base de antes de esa migración, sabiendo que se pierde lo posterior.
