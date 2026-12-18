# Puesta en marcha

Esta guía es para dejar los dos sitios en internet: la app y el sitio de pacientes. No hace falta programar. Sí hace falta una cuenta en cada servicio y anotar las claves en su configuración, nunca en este repositorio.

Hay dos bases de datos y dos sitios. La de pacientes guarda el check, las pruebas y las notas. La de la app guarda cuentas, agenda, pagos y certificados. No se mezclan.

El ingreso no es el mismo en los dos sitios. La app entra con Pollar (Google): no usa Supabase Auth ni un proyecto de Google Cloud. El sitio de pacientes sí sigue con Supabase Auth, el botón de Google y el segundo paso.

Los precios cambian. Antes de crear algo de pago, confirma el plan y el costo en la página oficial. Esta guía no copia cifras.

| Servicio | Para qué | Dónde confirmar el precio |
| --- | --- | --- |
| Supabase | Las dos bases. En pacientes, también el inicio de sesión | <https://supabase.com/pricing> |
| Vercel | Los dos sitios | <https://vercel.com/pricing> |
| Google Cloud | El botón «Entrar con Google» del sitio de pacientes | <https://cloud.google.com/pricing> |
| Pollar | El ingreso de la app, en testnet | <https://docs.pollar.xyz/docs/getting-started/quickstart> |
| Trustless Work | Los pagos USDC de prueba, en testnet | <https://docs.trustlesswork.com> |

El botón de Google de pacientes no tiene una línea de precio propia en esta guía. Si Google pide una cuenta de facturación, la decisión está en esa página. Pollar y Trustless Work, en este build, se usan en testnet: confirma el plan en las páginas de la tabla.

## Versión de prueba

La primera publicación es una prueba: los pagos usan USDC de testnet, que no vale dinero, y no entran pacientes reales. Todavía no cobra en bolivianos ni en pesos argentinos (D-59): falta elegir el proveedor.

El sitio que hoy muestra la demo es el proyecto de Vercel `fullstackhuman-app`. Para conservar su dirección, usa `--app=fullstackhuman-app` y `--app-url=https://fullstackhuman-app.vercel.app` donde los ejemplos dicen `fsh-app`. Con otro nombre, el script crea un proyecto nuevo.

## Ruta rápida, desde otra computadora

Cuatro scripts hacen la parte repetitiva. Lo que pide una cuenta (crear las bases, Google, Pollar, Trustless Work y el segundo paso) sigue siendo a mano: pasos 1 y 3 a 6.

**Lo que necesitas en esa computadora:** Git, Node 24 y npm 11.10 o superior (`node -v`, `npm -v`).

```sh
git clone https://github.com/grethelsandoval/full-stack-human.git
cd full-stack-human
npm ci
```

**Antes de los comandos:**

1. Crea las dos bases de Supabase (paso 1) y haz los pasos 3 a 6: Google y segundo paso en pacientes, Pollar y Trustless Work en la app.
2. Elige los nombres de los dos proyectos de Vercel, por ejemplo `fsh-app` y `fsh-pacientes`. Su dirección será normalmente `https://` + nombre + `.vercel.app`. Si Vercel asigna otra, corrígela después en los archivos y repite el paso 4 de abajo.
3. Crea un token de Vercel en <https://vercel.com/account/tokens>. No lo pegues en un archivo ni en un chat.

**Los comandos, en orden:**

```sh
# 1. Genera las claves. Escribe ~/fsh-entorno/app.env y ~/fsh-entorno/pacientes.env
node scripts/generar-entorno.mjs --app-url=https://fsh-app.vercel.app --pacientes-url=https://fsh-pacientes.vercel.app --friendbot

# 2. Abre los dos archivos y rellena lo que quedó vacío (el script lo lista):
#    DATABASE_URL de cada base, las claves de Pollar y Trustless Work, y en pacientes VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY.

# 3. Migraciones y primera persona de administración. Primero mira qué haría:
node scripts/aplicar-migraciones.mjs --admin=administracion@ejemplo.com --simular
node scripts/aplicar-migraciones.mjs --admin=administracion@ejemplo.com

# 4. Proyectos de Vercel, variables y primera publicación (sin encender el servidor):
VERCEL_TOKEN=el-token node scripts/configurar-vercel.mjs --app=fsh-app --pacientes=fsh-pacientes --simular
VERCEL_TOKEN=el-token node scripts/configurar-vercel.mjs --app=fsh-app --pacientes=fsh-pacientes --desplegar

# 4b. Cuentas de testnet: fondos, líneas de la plataforma y el contrato del USDC de prueba:
node scripts/stellar.mjs preparar
node scripts/stellar.mjs estado

# 5. Tareas cada minuto, cuando los dos sitios ya responden en su dirección:
node scripts/aplicar-migraciones.mjs --cron

# 6. Haz la comprobación del paso 11. Luego enciende el modo servidor:
VERCEL_TOKEN=el-token node scripts/configurar-vercel.mjs --app=fsh-app --pacientes=fsh-pacientes --sitio=app --encender-servidor --desplegar
```

`administracion@ejemplo.com` y `el-token` son ejemplos: usa el correo de Google de quien administra y tu token. Para no dejar el token en el historial de la Terminal, escribe primero `read -s VERCEL_TOKEN && export VERCEL_TOKEN` y pégalo ahí.

Qué hace cada uno:

- **`generar-entorno.mjs`**: paso 9. Crea todas las claves que se pueden generar y deja vacías las que se copian.
- **`aplicar-migraciones.mjs`**: pasos 7, 8 y 10. Aplica en orden las migraciones que falten en cada base, cada una en su transacción, y anota cuáles corrió en un esquema privado (`fsh_privado`), así repetirlo no hace nada. Con `--admin` agrega a administración; con `--cron` activa `pg_cron` y `pg_net`, guarda los dos secretos en Vault y programa el minuto. Si ya corriste migraciones a mano en el SQL Editor, se detiene: pásale `--ya-aplicadas=NNNN` con el número de la última que corriste.
- **`configurar-vercel.mjs`**: pasos 2, 9 y 12. Crea cada proyecto si no existe, enlazado al repositorio, y fija la carpeta raíz (`pacientes` en el de pacientes), Vite, Node 24 y los archivos fuera de la raíz. Sube las variables a Production: las claves como *sensitive*, que Vercel no vuelve a mostrar. Con `--desplegar` publica la rama `main` y espera a que termine. Si los proyectos son de un equipo de Vercel, añade `--equipo=` y el nombre corto del equipo; para otro repositorio, `--repo=dueño/nombre`.

- **`stellar.mjs`**: operaciones de testnet con las cuentas de `app.env`. `preparar` financia las tres cuentas con Friendbot, hace que la plataforma y el resolutor acepten el USDC de prueba (la plataforma recibe la comisión) y despliega el contrato del token, que usan los escrows. `estado` muestra saldos y si el contrato existe. `acunar <dirección> <monto>` envía USDC de prueba a una cuenta que ya lo acepta. `escrow ver|liberar|devolver <contrato>` mira o destraba a mano un escrow: liberar paga a la profesional; devolver necesita además la dirección del builder. Se niega a correr fuera de testnet.

Los cuatro leen `~/fsh-entorno` (o la carpeta que les pases primero), no imprimen valores y aceptan `--sitio=app` o `--sitio=pacientes` para trabajar con uno solo. Para crear un proyecto nuevo enlazado al repositorio, la app de GitHub de Vercel tiene que tener acceso a ese repositorio. Si no lo tiene, crea el proyecto a mano (paso 2) con el mismo nombre y repite el paso 4: el script lo encuentra y solo lo ajusta.

Las secciones siguientes explican cada paso a mano, por si prefieres no usar los scripts o algo falla.

## 1. Los dos proyectos de Supabase

Crea dos proyectos, en organizaciones distintas. Al crear el segundo, elige una organización nueva, no la del primero. Así una clave o una copia de seguridad no vive en el mismo lugar que la otra.

En los dos, la región es **South America (São Paulo)**. Confirma en la página de precios si esa región y las copias de seguridad entran en el plan que elijas.

1. Entra a <https://supabase.com/dashboard> y crea la organización de la app. Crea ahí el proyecto de la app, en São Paulo.
2. Crea otra organización y, dentro, el proyecto de pacientes, también en São Paulo.
3. En el proyecto de la **app** anota solo la cadena de conexión del modo **Transaction pooler**. Esa es `DATABASE_URL`. La app no inicia sesión con Supabase: no copies a la app la dirección del proyecto ni la clave anónima.
4. En el proyecto de **pacientes** anota, sin pegarlos en el repositorio:
   - la dirección del proyecto (empieza por `https://` y termina en `.supabase.co`);
   - la clave anónima, la que Supabase llama *anon* o *publishable* (es pública a propósito: con ella el navegador inicia sesión, y la base igual no deja leer ni escribir directo);
   - la cadena de conexión del modo **Transaction pooler**. Esa es `DATABASE_URL` de pacientes. No es la clave anónima. Solo va en el servidor.

## 2. Los dos proyectos de Vercel

Los dos salen de este mismo repositorio. Confirma el plan en <https://vercel.com/pricing>. Un sitio comercial puede necesitar un plan de pago: la página lo dice.

1. Importa el repositorio. Ese proyecto es la app. No cambies la carpeta raíz: se queda en la raíz del repositorio. El archivo `vercel.json` de la raíz ya dice cómo se compila.
2. Importa el mismo repositorio otra vez. En **Root Directory** escribe `pacientes`. Ese proyecto es el sitio de pacientes. Usa el `vercel.json` de esa carpeta.
3. Todavía no publiques las variables. Van en el paso 9, cuando existan los dos sitios y las dos bases. Anota las dos direcciones públicas (`https`, sin barra al final): hacen falta para generar los secretos.

## 3. Google, solo en pacientes

La app no tiene proyecto en Google Cloud. El cliente de Google es uno, el del Supabase de pacientes.

1. En <https://console.cloud.google.com/> crea un proyecto de Google (un nombre del producto, como «FSH pacientes», no el de una persona).
2. Configura la pantalla de consentimiento que Google pide. El nombre visible puede ser «Full Stack Human». El correo de soporte es del equipo, no de un paciente.
3. En «APIs y servicios», «Credenciales», crea un **ID de cliente de OAuth** de tipo aplicación web.
4. En «URI de redirección autorizados» pega la dirección del Supabase de pacientes seguida de `/auth/v1/callback`. Queda así: `https://` + el nombre del proyecto + `.supabase.co/auth/v1/callback`.
5. Copia el identificador de cliente y el secreto al proyecto de Supabase de pacientes: **Authentication → Providers → Google**, y actívalo.
6. En **Authentication → URL Configuration** de ese Supabase, la dirección del sitio (*Site URL*) es la dirección pública de Vercel del sitio de pacientes. Añádela también a las direcciones de redirección permitidas.

El secreto de Google se pega en Supabase, no en el repositorio.

## 4. Pollar, en la app

El ingreso de la app sale de una aplicación de Pollar de **testnet**. En este build solo vale el ingreso con Google que trae un correo.

1. Abre el panel de Pollar y la aplicación de testnet. Los pasos están en <https://docs.pollar.xyz/docs/getting-started/quickstart>.
2. Copia la clave pública (empieza por `pub_testnet_`) y la clave secreta (empieza por `sec_testnet_`).
3. No las pegues en el repositorio. Van en el archivo del paso 9: `VITE_POLLAR_PUBLISHABLE_KEY` (la ve el navegador) y `POLLAR_SECRET_KEY` (solo el servidor).

## 5. Trustless Work, en la app

Los pagos USDC de este build usan la clave de testnet de Trustless Work. Confirma el plan en <https://docs.trustlesswork.com>.

Copia esa clave. No la pegues en el repositorio. Va en `TRUSTLESS_WORK_API_KEY`, solo en el servidor de la app. No es `VITE_TRUSTLESS_WORK_API_KEY`: esa otra, si aparece, es de la demo del navegador y no sustituye a la del servidor.

## 6. Segundo paso

Solo en el proyecto de Supabase de **pacientes**. La app no lo usa.

1. Abre **Authentication → Multi-Factor** (o «MFA»).
2. Activa el factor **TOTP**: el código de una app de autenticación, no un mensaje de texto.
3. La primera vez que una profesional entre, el sitio muestra un código QR para dar de alta esa app. Después le pide el código de 6 números. Sin ese código el sitio no muestra datos.

## 7. Migraciones

Con el script: `node scripts/aplicar-migraciones.mjs` (ver la ruta rápida). A mano: en cada proyecto de Supabase abre el **SQL Editor**. Pega el archivo, ejecútalo, y sigue con el siguiente. El orden importa. Si uno avisa que algo ya existe, no sigas con el próximo hasta saber por qué.

En la base de la **app**, en este orden:

1. `supabase/app/migrations/0001_base.sql`
2. `supabase/app/migrations/0002_aviso_certificado_anulado.sql`
3. `supabase/app/migrations/0003_mensajes_recibidos.sql`
4. `supabase/app/migrations/0010_empresas.sql`
5. `supabase/app/migrations/0011_pollar_usdc.sql`

En la base de **pacientes**:

1. `supabase/pacientes/migrations/0001_base.sql`

No ejecutes todavía `cron.sql`. No está en la carpeta de migraciones y las pruebas no lo corren. Va en el paso 10, cuando el sitio ya tiene dirección.

Estas migraciones solo avanzan. No hay un archivo para deshacerlas.

## 8. La primera persona de administración

Solo en la base de la **app**. Un correo tiene un solo rol: administración o profesional, no los dos.

Con el script: `node scripts/aplicar-migraciones.mjs --sitio=app --admin=` y el correo. A mano: en el SQL Editor, cambia el ejemplo por el correo de Google de quien va a administrar, todo en minúsculas, y ejecútalo:

```sql
insert into administradores (correo, agregado_en)
values ('administracion@ejemplo.com', now());
```

`administracion@ejemplo.com` es un ejemplo. Sustitúyelo. No dejes un correo real escrito en un archivo del repositorio.

Esa persona entra a la app con Google, por Pollar, con ese mismo correo. Lo compruebas en el paso 12, cuando el modo servidor ya está encendido. El sitio de pacientes no tiene esta tabla: ahí entra quien ya es profesional y vinculó su cuenta.

## 9. Secretos y variables de cada sitio

En Vercel, cada proyecto tiene **Settings → Environment Variables**. Cárgalas en **Production**.

Hay dos clases:

- Las que empiezan por `VITE_` viajan dentro del sitio. Quien abre la página puede verlas. En la app solo van ahí datos públicos: la dirección del sitio de pacientes, la clave pública de Pollar, el nombre `testnet`, la dirección pública del emisor del USDC de prueba y, al final, `VITE_SERVIDOR`.
- Las demás se quedan en el servidor. Las ve quien puede abrir la configuración de ese proyecto en Vercel. No las pongas en una variable `VITE_`, ni en el repositorio, ni en un chat.

No generes las claves a mano ni con otro programa. Desde la carpeta del repositorio, en la Terminal:

```sh
node scripts/generar-entorno.mjs ~/fsh-entorno --app-url=https://la-app.vercel.app --pacientes-url=https://los-pacientes.vercel.app --friendbot
```

Sustituye las dos direcciones por las de tus proyectos de Vercel. Tienen que ser `https`, sin camino y sin barra al final. `https://la-app.vercel.app` y `https://los-pacientes.vercel.app` son ejemplos.

Qué hace ese comando:

- Escribe `app.env` y `pacientes.env` en `~/fsh-entorno`, fuera del repositorio. Si no pasas carpeta, usa esa. No acepta una carpeta de este repositorio: es público y las claves no pueden quedar ahí.
- Los archivos los puedes leer solo tú.
- Rellena el par del pase (la privada en la app, la pública en pacientes), las dos claves de firma y las de los trabajos de cada minuto.
- Las dos claves de firma son distintas entre sí. Cada una tiene el mismo valor en los dos sitios: no las cruces.
- `FSH_CLAVE_TRABAJOS` es otra clave, distinta en cada sitio.
- Crea las tres cuentas de testnet: la de la plataforma, la que resuelve disputas (el resolutor) y la del emisor del USDC de prueba. No hace falta otro script para esas cuentas.
- Con `--friendbot` pide fondos de prueba para las tres. Solo envía las direcciones públicas, no las claves. Pásalo en esta primera ejecución.
- Si no lo pasas, no pide fondos. Para conseguirlos después, usa las direcciones públicas que imprimió en <https://lab.stellar.org>. No vuelvas a generar el archivo solo para financiar: un archivo nuevo trae claves nuevas.
- Si `app.env` o `pacientes.env` ya existen, el comando se detiene y no los pisa. Otra carpeta, o `--forzar` si de verdad quieres claves nuevas y vas a tirar las anteriores.
- Deja vacías las que se copian: en la app, `DATABASE_URL`, las dos de Pollar y `TRUSTLESS_WORK_API_KEY`; en pacientes, `DATABASE_URL`, `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`.
- Deja `STELLAR_RED` y `VITE_STELLAR_RED` en `testnet`. Otro valor apaga USDC en este build.
- Deja vacías `PAGOS_SIMULADOS`, `ARCHIVOS_SIMULADOS` y `VITE_SERVIDOR`.
- En pantalla salen las direcciones públicas y los nombres de lo que falta. No salen los valores secretos.

Si todavía no tienes las direcciones de Vercel, omite `--app-url` y `--pacientes-url` y rellena después, en los archivos, las variables de dirección antes de pegarlas en Vercel.

`URL_PACIENTES` es la dirección pública del sitio de pacientes (con `https`, sin barra al final). La app la usa para el pase de vinculación de la profesional: desde su panel pide un pase de un solo uso y el navegador abre esa dirección. La misma dirección va en `FSH_URL_PACIENTES` (el servidor de la app envía mensajes) y en `VITE_URL_PACIENTES` (el navegador). El comando, si le pasaste `--pacientes-url`, ya dejó las tres iguales.

Cuando los archivos estén rellenos, súbelos con `scripts/configurar-vercel.mjs` (ver la ruta rápida) o pégalos a mano en Vercel (**Settings → Environment Variables**). Después borra la carpeta o guárdala en tu gestor de contraseñas. No la subas al repositorio ni la pegues en un chat.

### App

La app no lleva `VITE_SUPABASE_URL` ni `VITE_SUPABASE_ANON_KEY`.

| Variable | Qué es | Quién la ve |
| --- | --- | --- |
| `DATABASE_URL` | Conexión a la base de la app (el pooler) | Solo el servidor |
| `URL_PACIENTES` | Dirección pública del sitio de pacientes, para el pase de la profesional | Solo el servidor |
| `FSH_URL_PACIENTES` | La misma dirección, para entregar mensajes | Solo el servidor |
| `VITE_URL_PACIENTES` | La misma dirección, para el navegador | El navegador |
| `FSH_PASE_CLAVE_PRIVADA` | Clave privada del pase. La pública va en pacientes | Solo el servidor |
| `FSH_FIRMA_APP_A_PACIENTES` | Clave con la que la app firma lo que envía a pacientes | Solo el servidor. El mismo valor en los dos sitios |
| `FSH_FIRMA_PACIENTES_A_APP` | Clave con la que pacientes firma lo que envía a la app | Solo el servidor. El mismo valor en los dos sitios |
| `FSH_CLAVE_TRABAJOS` | Clave de las tareas cada minuto. No es la de una persona | Solo el servidor |
| `PAGOS_AVISO_CLAVE` | Clave con la que un futuro proveedor de pagos avisa un cobro. Hoy no cobra de verdad | Solo el servidor |
| `VITE_POLLAR_PUBLISHABLE_KEY` | Clave pública de Pollar de testnet (`pub_testnet_…`) | El navegador |
| `POLLAR_SECRET_KEY` | Clave secreta de Pollar de testnet (`sec_testnet_…`) | Solo el servidor |
| `TRUSTLESS_WORK_API_KEY` | Clave de Trustless Work de testnet | Solo el servidor |
| `STELLAR_RED` | `testnet`. Otro valor apaga USDC en este build | Solo el servidor |
| `VITE_STELLAR_RED` | El mismo `testnet` | El navegador |
| `FSH_STELLAR_CLAVE_PLATAFORMA` | Clave secreta de la cuenta de la plataforma: crea, aprueba y libera los pagos, y abre las disputas | Solo el servidor |
| `FSH_STELLAR_CLAVE_RESOLUTOR` | Clave secreta de la segunda cuenta de la plataforma, la que resuelve disputas (devuelve al builder). No puede ser la misma que la abre | Solo el servidor |
| `FSH_USDC_EMISOR` | Dirección pública del emisor del USDC de prueba | Solo el servidor |
| `VITE_USDC_EMISOR` | La misma dirección pública | El navegador |
| `FSH_USDC_EMISOR_CLAVE` | Clave secreta de ese emisor. Solo testnet | Solo el servidor |
| `VITE_SERVIDOR` | Vacía hasta el paso 12. Entonces, `si` | El navegador |

`PAGOS_SIMULADOS` y `ARCHIVOS_SIMULADOS` se dejan **vacías** en el sitio publicado. El correo simulado no se enciende: en el sitio publicado el correo queda apagado hasta elegir proveedor.

### Pacientes

| Variable | Qué es | Quién la ve |
| --- | --- | --- |
| `DATABASE_URL` | Conexión a la base de pacientes | Solo el servidor |
| `VITE_SUPABASE_URL` | Dirección del Supabase de pacientes | El navegador |
| `VITE_SUPABASE_ANON_KEY` | Clave anónima de ese Supabase | El navegador |
| `VITE_URL_APP` | Dirección pública de la app | El navegador |
| `FSH_URL_APP` | La misma dirección, para enviar mensajes a la app | Solo el servidor |
| `FSH_APP_ORIGEN` | El origen de la app: `https` y el nombre, sin camino. El check solo acepta ese origen | Solo el servidor |
| `FSH_PASE_CLAVE_PUBLICA` | La clave pública del pase que generó el comando | Solo el servidor |
| `FSH_FIRMA_APP_A_PACIENTES` | La misma que en la app | Solo el servidor |
| `FSH_FIRMA_PACIENTES_A_APP` | La misma que en la app | Solo el servidor |
| `FSH_CLAVE_TRABAJOS` | Otra clave, distinta de la de la app | Solo el servidor |

Los nombres, sin valores, están en `.env.example` y en `pacientes/.env.example`.

## 10. Tareas cada minuto

Cada sitio tiene una dirección `POST /api/trabajos`. La llama Supabase cada minuto, con la clave de ese sitio. Si un trabajo falla, los demás siguen. Dos llamadas a la vez no duplican avisos ni liberaciones.

Cuando el sitio ya tiene su dirección pública y `FSH_CLAVE_TRABAJOS` está en Vercel, `node scripts/aplicar-migraciones.mjs --cron` hace los tres pasos de abajo en las dos bases. A mano:

1. En el Supabase de ese sitio, **Database → Extensions**, activa `pg_cron` y `pg_net`.
2. Crea dos secretos en Vault (la pantalla Vault del proyecto, o el SQL Editor). Sustituye los textos y no guardes este SQL con los valores reales:

```sql
select vault.create_secret('https://la-direccion-de-este-sitio', 'trabajos_url');
select vault.create_secret('la-clave-de-FSH_CLAVE_TRABAJOS', 'trabajos_clave');
```

`trabajos_url` es la dirección pública, con `https` y sin barra al final. `trabajos_clave` es exactamente `FSH_CLAVE_TRABAJOS` de ese sitio.

3. Pega y ejecuta el archivo de ese proyecto: `supabase/app/cron.sql` en la base de la app, o `supabase/pacientes/cron.sql` en la de pacientes. El archivo no contiene la clave: la lee de Vault.

Para parar el minuto: en el SQL Editor, `select cron.unschedule('fsh-trabajos');`

## 11. Comprobación, antes de encender el servidor

Publica los dos proyectos en Vercel (Production). `VITE_SERVIDOR` sigue vacía: la app publicada sigue en la demo y todavía no usa la base para el ingreso. Luego:

1. La app abre y, sin haber entrado, no pide datos de una persona real.
2. En pacientes, una profesional invitada ve que esa cuenta no tiene acceso. Una profesional activa, después de vincularse, ve el código QR la primera vez y luego el código de 6 números. Sin ese código no aparecen datos.
3. En la carpeta del repositorio puedes ejecutar `node scripts/comprobar-entorno.mjs app` o `node scripts/comprobar-entorno.mjs pacientes`. Dice los nombres que faltan en el entorno de ese proceso y, en la app, si `ARCHIVOS_SIMULADOS` o `PAGOS_SIMULADOS` tienen valor. No muestra los valores, no lee archivos `.env` y no entra a Vercel. En tu computador es normal que falten todas: las que valen son las de Vercel. Compara la lista con las variables del proyecto. En la app, `VITE_SERVIDOR` tiene que estar; vacía cuenta como faltante.
4. En el proyecto publicado de la app, `ARCHIVOS_SIMULADOS` y `PAGOS_SIMULADOS` están vacías. El correo simulado no está activo: la función publicada no lo enciende. Aunque alguien pusiera `ARCHIVOS_SIMULADOS=si`, en producción los archivos simulados siguen apagados; déjala vacía igual.
5. Primer despliegue de la app en Vercel, dos cosas que no se pudieron probar sin cuenta:
   - **La función de `/api` se prepara después de compilar.** Al compilar, el repositorio junta el servidor en un solo archivo y, en Vercel, lo deja listo porque Vercel prepara las funciones después de la compilación. En el registro del despliegue se ve el sitio compilado y, a continuación, esa preparación. Si `/api` responde, se preparó.
   - **La función recibe la dirección original.** Abre `https://` + tu sitio + `/api/avisos` sin entrar. Tiene que responder que inicies sesión, no que no encuentra la página. Si dice que no la encuentra, la función solo vio `/api` y perdió el resto de la dirección. El archivo `vercel.json` reenvía `/api/...` a la función; esta comprobación mira que el reenvío no se coma el camino.

6. Espera un minuto y, en Supabase, **Integrations → Cron** (o la tabla `cron.job`) muestra `fsh-trabajos` en los dos proyectos. Un fallo de red en una vuelta no borra la programación: al minuto siguiente vuelve a llamar.

## 12. Último paso: encender el modo servidor

Cuando lo anterior ya está, en el proyecto de Vercel de la **app** pon `VITE_SERVIDOR` en `si` y vuelve a publicar. Con el script: `configurar-vercel.mjs --sitio=app --encender-servidor --desplegar`.

Solo el valor `si` enciende el modo servidor. Vacía, ausente o con otro valor, la app sigue en la demo de hoy. No escribas `si` en el repositorio.

Después:

1. Entra con Google, por Pollar, la persona de administración del paso 8. Llega al panel de administración.
2. En Vercel, `VITE_SERVIDOR` vale `si`. El comando del paso 11 no lee esa pantalla: si lo corres en tu computador, seguirá marcando lo que ahí no esté exportado.

3. Recorre un pago completo con cuentas de prueba, antes de invitar a nadie:
   - una sesión pagada y confirmada: el pago queda liberado y llega a la profesional;
   - una sesión pagada, reportada y resuelta con «devolver»: el USDC de prueba vuelve al builder;
   - un pago que el builder firma y cierra la página: en un minuto o dos queda protegido.

   Si una liberación o una devolución falla, la tarea de cada minuto la reintenta desde donde quedó. `node scripts/stellar.mjs escrow ver` y el contrato muestran en qué estado está.

## 13. Copias de seguridad

En cada proyecto de Supabase: **Database → Backups**. Confirma en <https://supabase.com/pricing> si el plan que elegiste guarda copias y por cuántos días. Son dos copias distintas, una por proyecto.

Antes de un cambio grande, anota la hora. No hace falta descargar la base a tu computador para el día a día.

## 14. Cómo volver atrás

- **El sitio.** En Vercel, **Deployments**, elige el despliegue anterior que funcionaba y usa la acción para volver a enviarlo a producción. El nombre del botón está en la pantalla. Confirma en <https://vercel.com/docs/deployments/instant-rollback> si tu plan lo incluye. Hazlo en el proyecto que falló; el otro sitio no cambia solo.
- **La base.** Restaurar una copia la deja como en ese momento y pierde lo que se guardó después. Se hace en **Database → Backups** del proyecto que corresponda. No intentes borrar a mano una migración: en este repositorio solo avanzan.
- **El minuto.** `select cron.unschedule('fsh-trabajos');` en el SQL Editor de ese proyecto. Los sitios siguen; dejan de ejecutarse solos las tareas.
- **El modo servidor.** En Vercel, vacía `VITE_SERVIDOR` y vuelve a publicar. La app vuelve a la demo. Las claves no cambian.
- **Una variable mal puesta.** En Vercel, corrígela y vuelve a publicar. No hace falta tocar la base.

Si vuelves el sitio atrás y la base ya tiene una migración más nueva, el sitio viejo puede no entenderla. En ese caso restaura también la copia de la base de antes de esa migración, sabiendo que se pierde lo posterior.
