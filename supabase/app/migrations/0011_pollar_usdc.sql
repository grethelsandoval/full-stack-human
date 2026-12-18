-- USDC, la cuenta de Pollar de cada persona y el escrow de cada pago.
-- Las columnas nuevas quedan nulas: no cambia ningún pago ya guardado.

alter table precios drop constraint precios_moneda_check;
alter table precios add constraint precios_moneda_check
  check (moneda in ('BOB', 'ARS', 'USDC'));

alter table pagos drop constraint pagos_moneda_check;
alter table pagos add constraint pagos_moneda_check
  check (moneda in ('BOB', 'ARS', 'USDC'));

alter table liberaciones drop constraint liberaciones_moneda_check;
alter table liberaciones add constraint liberaciones_moneda_check
  check (moneda in ('BOB', 'ARS', 'USDC'));

alter table pagos add column escrow text;

alter table ajustes add column comision_usdc_pct numeric
  check (comision_usdc_pct >= 0 and comision_usdc_pct < 100);

create table cuentas_pollar (
  pollar_id text primary key,
  persona_id uuid not null unique references personas (id),
  billetera text,
  actualizada_en timestamptz not null
);

alter table cuentas_pollar enable row level security;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on table cuentas_pollar from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on table cuentas_pollar from authenticated';
  end if;
end;
$$;
