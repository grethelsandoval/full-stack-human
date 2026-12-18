# Traspaso: desplegar FSH con Pollar y USDC de prueba

Guía para que una persona u otro modelo de lenguaje termine el despliegue sin el contexto de la conversación en la que se construyó. Está al día al 18/12/2026, con el `main` que trae los builds `plataforma` y `pollar-usdc`.

La guía para personas, paso a paso y con capturas de pantalla en palabras, es [`puesta-en-marcha.md`](puesta-en-marcha.md). Este archivo resume el estado, el orden y las trampas conocidas. Si los dos dicen algo distinto, revisa el código: manda lo que hace el código.

## 1. Reglas para quien lo tome

- **Lee primero `AGENTS.md`.** Sus reglas valen también aquí.
- **El repositorio es público.** Ninguna clave, contraseña, token, correo ni dato de una persona va en un archivo, un commit, un issue o un chat.
- **No leas ni imprimas `~/fsh-entorno/*.env`.** Los scripts los leen por ti y nunca muestran valores. Para saber qué falta, corre el script: él lista los nombres.
- **Lo que pide una cuenta lo hace una persona:** crear proyectos en Supabase o Vercel, el token de Vercel y las claves de Pollar, Trustless Work y Google. No inicies sesión en nombre de nadie: pide el paso y espera.
- **El `main` publica en producción.** Cada unión al `main` de `grethelsandoval/full-stack-human` vuelve a desplegar los dos proyectos de Vercel.
- **Encender `VITE_SERVIDOR=si` es el último paso.** Sin esa variable, la app publicada sigue siendo la demo, con Pollar y escrow en el navegador. Con ella, la app usa el servidor y la base.

## 2. Qué hay

| Pieza | Dónde | Estado |
| --- | --- | --- |
| App (builders, profesionales y administración) | raíz del repo, `vercel.json` de la raíz | En producción como demo. Modo servidor apagado |
| Sitio de pacientes | carpeta `pacientes/`, su propio `vercel.json` | Código listo. Sin base ni variables |
| Base de la app | Supabase, migraciones en `supabase/app/migrations` (0001, 0002, 0003, 0010, 0011) | Sin crear |
| Base de pacientes | Supabase, `supabase/pacientes/migrations/0001_base.sql` | Sin crear |
| Ingreso a la app | Google por **Pollar** (`@pollar/react`), verificado en el servidor con `POLLAR_SECRET_KEY` | Código listo |
| Ingreso a pacientes | Supabase Auth con Google y segundo paso TOTP | Código listo |
| Pagos en USDC | Un escrow single-release de Trustless Work por pago de **una sesión**, en **testnet** | Código listo, sin probar contra Trustless Work real |
| USDC de prueba | Activo propio de testnet, código `USDC`, emitido por la cuenta `FSH_USDC_EMISOR` | Se crea con `scripts/stellar.mjs preparar` |

Proyectos de Vercel que ya existen en el equipo de Grethel: `fullstackhuman-app` y `full-stack-human`. Lo probable es que el primero sea la app y el segundo pacientes, pero **hay que confirmarlo con Grethel** antes de correr `configurar-vercel.mjs`. Si `full-stack-human` es la app vieja, se crea uno nuevo para pacientes (el script lo hace si el nombre no existe).

## 3. Lo que tiene que dar una persona

1. **Supabase:** dos proyectos, en organizaciones distintas, región São Paulo (`fsh-app` y `fsh-pacientes`). De cada uno, la cadena de conexión del **Transaction pooler** (`DATABASE_URL`). De pacientes, además, la dirección del proyecto y la clave anónima.
2. **Google OAuth, solo para pacientes.** Un cliente web en Google Cloud con la redirección `https://<proyecto-pacientes>.supabase.co/auth/v1/callback`, pegado en Supabase → Authentication → Providers → Google. TOTP activado en Authentication → MFA. La app **no** usa Google Cloud.
3. **Pollar (testnet):** la clave pública `pub_testnet_…` y la secreta `sec_testnet_…`.
4. **Trustless Work (testnet):** la clave de API.
5. **Vercel:** un token de <https://vercel.com/account/tokens> con acceso al equipo de Grethel, y el nombre corto del equipo (`--equipo=`).
6. **El correo de Google** de la primera persona de administración.

## 4. Orden y comandos

Desde una copia del repo, con Node 24 y npm 11.10 o superior:

```sh
git clone https://github.com/grethelsandoval/full-stack-human.git
cd full-stack-human
npm ci
```

| # | Comando | Qué hace | Necesita |
| --- | --- | --- | --- |
| 1 | `node scripts/generar-entorno.mjs --app-url=https://<app> --pacientes-url=https://<pacientes> --friendbot` | Escribe `~/fsh-entorno/app.env` y `pacientes.env` con todas las claves que se pueden generar, incluidas las tres cuentas de testnet (plataforma, resolutor y emisor). Lista lo que queda vacío | Las direcciones públicas de los dos sitios |
| 2 | (una persona) | Rellena en los archivos lo que el paso 1 dejó vacío | Sección 3 |
| 3 | `node scripts/aplicar-migraciones.mjs --admin=<correo> --simular`, y luego sin `--simular` | Aplica las migraciones que falten en las dos bases y agrega la primera persona de administración | `DATABASE_URL` de las dos |
| 4 | `node scripts/stellar.mjs preparar` y `node scripts/stellar.mjs estado` | Financia las tres cuentas con Friendbot, hace que la plataforma y el resolutor acepten el USDC de prueba y despliega el contrato del token | `app.env` |
| 5 | `VERCEL_TOKEN=… node scripts/configurar-vercel.mjs --app=<proyecto-app> --pacientes=<proyecto-pacientes> --equipo=<equipo> --simular`, y luego con `--desplegar` en vez de `--simular` | Ajusta los dos proyectos (carpeta raíz, Vite, Node 24, archivos fuera de la raíz), sube las variables a Production y publica `main` | Token, nombres confirmados |
| 6 | `node scripts/aplicar-migraciones.mjs --cron` | Activa `pg_cron` y `pg_net`, guarda `trabajos_url` y `trabajos_clave` en Vault y programa `fsh-trabajos` cada minuto en las dos bases | Los dos sitios ya responden |
| 7 | (una persona) | Comprobación del paso 11 de `puesta-en-marcha.md` | — |
| 8 | `VERCEL_TOKEN=… node scripts/configurar-vercel.mjs --app=<proyecto-app> --sitio=app --equipo=<equipo> --encender-servidor --desplegar` | Pone `VITE_SERVIDOR=si` en la app y publica | Paso 7 en verde |

Todos los scripts aceptan la carpeta de los archivos como primer argumento (por defecto `~/fsh-entorno`), y `--sitio=app` o `--sitio=pacientes` para trabajar con uno solo. Ninguno imprime valores secretos. `node scripts/comprobar-entorno.mjs app` dice qué nombres faltan en el entorno del proceso.

## 5. Variables

La fuente es `scripts/entorno-archivos.mjs` (`OBLIGATORIAS`), que usan los scripts. Lo que lee el servidor está en `api/index.ts` y `servidor/comun/pasarela-entorno.ts`.

**App:**
- **Se generan:**
  - `FSH_PASE_CLAVE_PRIVADA`, `FSH_FIRMA_APP_A_PACIENTES`, `FSH_FIRMA_PACIENTES_A_APP`, `FSH_CLAVE_TRABAJOS`, `PAGOS_AVISO_CLAVE`;
  - `STELLAR_RED`, `VITE_STELLAR_RED` (`testnet`);
  - `FSH_STELLAR_CLAVE_PLATAFORMA`, `FSH_STELLAR_CLAVE_RESOLUTOR`, `FSH_USDC_EMISOR`, `VITE_USDC_EMISOR`, `FSH_USDC_EMISOR_CLAVE`;
  - las tres direcciones de pacientes.
- **Se copian:** `DATABASE_URL`, `VITE_POLLAR_PUBLISHABLE_KEY`, `POLLAR_SECRET_KEY`, `TRUSTLESS_WORK_API_KEY`.
- **Van vacías en producción:** `PAGOS_SIMULADOS`, `ARCHIVOS_SIMULADOS`. `VITE_SERVIDOR` queda vacía hasta el paso 8.
- **Ya no usa** `VITE_SUPABASE_URL` ni `VITE_SUPABASE_ANON_KEY`. `VITE_TRUSTLESS_WORK_API_KEY` solo la usa la demo del navegador.

**Pacientes:**
- **Se generan:** `FSH_PASE_CLAVE_PUBLICA`, las dos `FSH_FIRMA_*` (iguales a las de la app), `FSH_CLAVE_TRABAJOS` (distinta de la de la app) y las tres direcciones de la app.
- **Se copian:** `DATABASE_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.

Las `VITE_` se leen al compilar: cambiarlas exige volver a publicar.

## 6. Cómo funciona el pago en USDC

- Solo por sesión. El módulo completo en USDC responde 422.
- **El servidor despliega el escrow.** Roles:
  - `receiver` = la billetera de Pollar de la profesional de esa sesión;
  - `approver`, `serviceProvider`, `releaseSigner` y `platformAddress` = la cuenta de la plataforma;
  - `disputeResolver` = la cuenta del resolutor. Trustless Work no deja que la misma cuenta abra y resuelva una disputa.
- **El builder fondea con su billetera de Pollar.** El servidor le devuelve la transacción sin firmar y ella la firma en el navegador. Un trabajo cada minuto pasa el pago a «protegido» cuando ve el escrow con fondos. Si a las 24 h no está fondeado, el pago queda «devuelto» y se libera la reserva.
- **Liberar:** aprobar y liberar, firmado por la plataforma en el servidor.
- **Devolver:** la plataforma abre la disputa y el resolutor la resuelve con todo para el builder.
- **Comisión de FSH:** un porcentaje (`ajustes.comision_usdc_pct`) que fija administración. Va como `platformFee` del escrow.
- **Requisitos:** sin precio USDC activo, sin comisión fijada o sin billetera de la profesional, USDC no se ofrece para esa sesión.
- **Saldo de prueba:** «Cargar saldo de prueba», en la pantalla de pago, envía 1.000 USDC de prueba; como mucho una vez por minuto por persona. Solo con `STELLAR_RED=testnet`.

Para destrabar a mano un escrow en testnet:
- `node scripts/stellar.mjs escrow ver <contrato C…>`
- `node scripts/stellar.mjs escrow liberar <contrato C…>`
- `node scripts/stellar.mjs escrow devolver <contrato C…> <dirección del builder>`

## 7. Comprobado y sin comprobar

**Comprobado:**
- `npm test`, `npm run lint` y `npm run build` sobre todo `main`.
- `aplicar-migraciones.mjs`, contra un Postgres local: todas las migraciones, repetir sin efecto, `--simular` sin cambios, una base con migraciones hechas a mano y una contraseña errónea sin mostrarla.
- `configurar-vercel.mjs`, contra una imitación local de la API de Vercel, hecha con los endpoints de su documentación.
- `stellar.mjs` en testnet: financiar, abrir líneas, desplegar el token y acuñar.
- `generar-entorno.mjs`: claves válidas y coherentes entre los dos archivos.

**Sin comprobar todavía:**
- El ingreso real con Pollar.
- Un pago real contra Trustless Work testnet, incluido si acepta el activo propio. Si no lo acepta, la alternativa es el USDC de prueba de Circle (emisor `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`), cambiando `FSH_USDC_EMISOR` y `VITE_USDC_EMISOR`. En ese caso no hay acuñación propia.
- `configurar-vercel.mjs` contra Vercel real.
- `aplicar-migraciones.mjs --cron` contra Supabase real.
- Los comandos `escrow` de `stellar.mjs`.
- La unidad de `platformFee`. La documentación de Trustless Work no dice si 5 es un 5 % o un 0,05. El código manda el porcentaje tal cual: compruébalo en el primer pago con comisión.

## 8. Trampas conocidas

- **Vercel y los forks.** Un PR desde un fork no despliega su vista previa hasta que alguien del equipo de Vercel lo autoriza desde el check. El check sale en rojo con «Authorization required to deploy»: no es un fallo del código.
- **Las direcciones de los sitios.** `generar-entorno.mjs` necesita las dos direcciones públicas. Si Vercel asigna otras, corrígelas en los dos archivos (`URL_PACIENTES`, `FSH_URL_PACIENTES`, `VITE_URL_PACIENTES`, `VITE_URL_APP`, `FSH_URL_APP`, `FSH_APP_ORIGEN`) y repite el paso 5.
- **Regenerar cambia las cuentas.** `generar-entorno.mjs --forzar` crea claves y cuentas de testnet nuevas. Después hay que repetir los pasos 4, 5 y 6. Las profesionales y los builders no pierden nada: sus billeteras son de Pollar.
- **El historial del 18/12.** Los PRs #75 y #76 de este repo se revirtieron en el #77. El #75 traía los prototipos, que siguen en `main` porque ya eran parte del build. El #76 traía 16 casos nuevos de administración (CP-N-28 a CP-N-43) y un cambio en CP-N-07, la baja programada. **No están en `main` ni construidos.** Si se vuelven a aprobar, van en un build aparte.
- **Contradicción abierta.** CP-Q-13 y CP-B-02: el builder ve el resultado de su Human Stack Check en la app, pero la app no guarda sus respuestas. Falta definir de dónde lo lee.
- **`.env.example` de la raíz** lista los nombres. No pongas valores reales en él.

## 9. Volver atrás

- **La app vuelve a la demo:** borra `VITE_SERVIDOR` en el proyecto de la app y vuelve a publicar.
- **Un despliegue malo:** en Vercel → Deployments, promueve el anterior.
- **El cron:** `select cron.unschedule('fsh-trabajos');` en el SQL Editor de esa base.
- **Las migraciones solo avanzan.** Para volver atrás, restaura una copia de la base; se pierde lo posterior.
