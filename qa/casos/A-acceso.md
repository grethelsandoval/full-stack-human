# A · Acceso

El ingreso a la app (builder, profesional y administración) es con Google por Pollar. El sitio de pacientes no cambia: sigue con Supabase Auth y el segundo paso TOTP.

Qué significa cada estado: [README](README.md).

## CP-A-01 · Crear cuenta con Google

- Estado: manual
- Motivo: Necesita una cuenta real de Google
- Prioridad: alta
- Sección del recorrido: 1. Crear cuenta / entrar
- Relacionado: CC-1, R-A-01
- Origen: plan de QA (doc. 13)

**Dado** una persona sin cuenta en la app,
**cuando** entra con Google por Pollar,
**entonces** se crea su cuenta y llega al panel o al check. El sitio de pacientes no usa este ingreso: sigue con Supabase Auth y TOTP.

## CP-A-02 · Cerrar sesión

- Estado: automático
- Resultado hoy: pasa
- Prueba: `flujo/cuenta.test.tsx`
- Prioridad: alta
- Sección del recorrido: 1. Crear cuenta / entrar
- Relacionado: Plan de QA, sección 4
- Origen: plan de QA (doc. 13)

**Dado** una persona con sesión iniciada,
**cuando** cierra sesión y vuelve atrás en el navegador,
**entonces** no ve datos de su cuenta.

## CP-A-03 · Entrar a una cuenta que ya existe

- Estado: automático
- Resultado hoy: pasa
- Prueba: `flujo/cuenta.test.tsx`
- Prioridad: alta
- Sección del recorrido: 1. Crear cuenta / entrar
- Relacionado: CC-1
- Origen: nuevo, 15/12/2026

**Dado** una persona que ya guardó su nombre e hizo el check,
**cuando** entra a la app,
**entonces** llega directo al panel, sin repetir esos pasos.

## CP-A-04 · Primer ingreso

- Estado: automático
- Resultado hoy: pasa
- Prueba: `flujo/cuenta.test.tsx`
- Prioridad: alta
- Sección del recorrido: 1. Crear cuenta / entrar
- Relacionado: R-A-03
- Origen: nuevo, 15/12/2026

**Dado** una persona que entra por primera vez,
**cuando** escribe su nombre (mínimo 2 letras),
**entonces** el nombre queda guardado y pasa al check.

## CP-A-05 · El ingreso falla

- Estado: automático
- Resultado hoy: pasa. Cancelar y perder la conexión se prueban con Google simulado en `paginas/acceso.test.tsx`; con la ventana real de Google se prueba a mano junto con CP-A-01
- Prueba: `flujo/cuenta.test.tsx`
- Prioridad: media
- Sección del recorrido: 1. Crear cuenta / entrar
- Relacionado: R-A-04
- Origen: nuevo, 15/12/2026

**Dado** un error al abrir Google,
**cuando** la persona intenta entrar,
**entonces** ve un mensaje y puede reintentar.

## CP-A-06 · Dos cuentas en el mismo navegador

- Estado: automático
- Resultado hoy: pasa
- Prueba: `flujo/cuenta.test.tsx`
- Prioridad: alta
- Sección del recorrido: 1. Crear cuenta / entrar
- Relacionado: SE-02
- Origen: nuevo, 15/12/2026

**Dado** dos personas que usan el mismo computador,
**cuando** la segunda entra y abre la dirección de una sesión de la primera,
**entonces** no ve ningún dato de la otra persona.

## CP-A-07 · Entra a la app una cuenta de administración o profesional

- Estado: automático
- Resultado hoy: pasa
- Prueba: `src/dapp/datos/servidor.test.tsx`
- Prioridad: alta
- Sección del recorrido: 1. Crear cuenta / entrar
- Origen: nuevo, 18/12/2026, por un error visto en el sitio publicado

**Dado** una cuenta registrada como administración o profesional,
**cuando** abre la app del builder,
**entonces** ve con qué correo entró, un enlace a su panel y «Usar otra cuenta», que cierra la sesión. La app no pide datos de builder.
