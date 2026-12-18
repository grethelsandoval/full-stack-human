# Build pollar-usdc: ingreso con Pollar y pagos en USDC

Fases 1 y 2 del plan aprobado el 18/12/2026. La fase 3 (red principal) no es código y queda fuera.

## Qué cambia

- **Ingreso a la app con Pollar** (Google), para builders, profesionales y administración. La app deja de usar Supabase Auth. El sitio de pacientes **no cambia**: sigue con Supabase Auth y el segundo paso TOTP.
- **Pago por sesión en USDC** con un escrow de Trustless Work en **testnet**. El builder lo fondea desde su billetera de Pollar; el servidor libera o devuelve con la clave de la plataforma.
- **Fondos de prueba:** un token de prueba que la plataforma acuña en testnet para que el builder pruebe el pago sin conseguir USDC.

## Decisiones aprobadas

| # | Decisión |
| --- | --- |
| D1 | Pacientes sigue con Supabase Auth + TOTP. Pollar solo en la app. |
| D2 | Liberar, devolver y resolver disputas lo firma una clave Stellar de la plataforma, guardada solo en el servidor. |
| D3 | Cada profesional recibe el pago en su propia billetera de Pollar: es el `receiver` del escrow. |
| D4 | Un escrow por pago. |
| D5 | Solo testnet en este build. |
| D6 | La palabra «USDC» aparece solo en el flujo de pago (elegir moneda, pagar, recibo e historial de ese pago). En ningún lugar «billetera», «blockchain», «Stellar», «cripto» ni «token». |
| D7 | Fondos de prueba acuñables en testnet, generosos, para recorrer la experiencia. |

## Cómo encaja

- **Modo servidor:** la app usa el servidor cuando `VITE_SERVIDOR=si`. Sin esa variable sigue la demo local de hoy (Pollar y escrow en el navegador). Así el sitio publicado no cambia hasta encenderla.
- **Identidad:** el navegador manda el token de Pollar en `Authorization: Bearer`. El servidor lo comprueba con `POST https://server.api.pollar.xyz/v3/tokens/verify` y la clave secreta (`POLLAR_SECRET_KEY`, cabecera `x-pollar-api-key`). Solo vale `authProvider` Google con correo. La tabla `cuentas_pollar` une el id de Pollar con `personas.id` (uuid propio) y guarda la dirección de su billetera. Los roles siguen por correo, como hoy.
- **Escrow (single-release):** roles `approver`, `serviceProvider`, `releaseSigner`, `disputeResolver` y `platformAddress` = cuenta de la plataforma; `receiver` = billetera de la profesional de esa sesión. Al pagar, el servidor despliega el escrow (firma la plataforma) y devuelve al navegador la transacción de fondeo, que firma el builder con Pollar. El pago queda `creado` hasta que el servidor ve el escrow fondeado; entonces pasa a `protegido`. Liberar = aprobar + liberar (firma la plataforma). Devolver = la plataforma abre la disputa y la resuelve una segunda cuenta suya, el resolutor (`disputeResolver`), con todo al builder.
- **Moneda:** `USDC` se suma a `BOB` y `ARS`, en centavos. En testnet el activo es el token de prueba de la plataforma, con código `USDC` y emisor propio (`FSH_USDC_EMISOR`).
- **Lo que la profesional cobra en USDC** lo recibe en su billetera al liberarse el escrow: esos pagos guardan `pago_profesional_bs = 0`, porque FSH no le debe nada en Bs por esa sesión.

## Variables nuevas

| Variable | Dónde | Qué es |
| --- | --- | --- |
| `VITE_SERVIDOR` | App (navegador) | `si` enciende el modo servidor |
| `VITE_POLLAR_PUBLISHABLE_KEY` | App (navegador) | Ya existe. Clave pública de Pollar (`pub_testnet_…`) |
| `POLLAR_SECRET_KEY` | App (servidor) | Clave secreta de Pollar (`sec_testnet_…`) |
| `STELLAR_RED` / `VITE_STELLAR_RED` | App | `testnet`. Otro valor apaga USDC en este build |
| `TRUSTLESS_WORK_API_KEY` | App (servidor) | Clave de la API de Trustless Work (testnet) |
| `FSH_STELLAR_CLAVE_PLATAFORMA` | App (servidor) | Clave secreta de la cuenta de la plataforma |
| `FSH_STELLAR_CLAVE_RESOLUTOR` | App (servidor) | Clave secreta de la segunda cuenta, la que resuelve disputas |
| `FSH_USDC_EMISOR` / `VITE_USDC_EMISOR` | App | Dirección pública del emisor del token de prueba |
| `FSH_USDC_EMISOR_CLAVE` | App (servidor) | Clave secreta del emisor. Solo testnet |

`VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` dejan de hacer falta en la app.

## Fuera de este build

Red principal, rampas de dinero, pago de módulo completo en USDC y cualquier cambio en el sitio de pacientes.
