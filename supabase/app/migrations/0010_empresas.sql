-- Mensajes del formulario público de empresas. Llegan a «Por resolver».
-- No se guarda la dirección de quien escribe: el cupo usa solo una huella.
-- El tope de 5 envíos por hora está en `empresas_cupo.envios` y en el código.

create table empresas (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (char_length(nombre) between 1 and 120),
  organizacion text not null check (char_length(organizacion) between 1 and 120),
  correo text not null check (
    correo = lower(correo) and char_length(correo) between 1 and 254
  ),
  tamano text not null check (
    tamano in ('1 a 10', '11 a 50', '51 a 200', 'más de 200')
  ),
  necesidad text check (
    necesidad is null or char_length(necesidad) between 1 and 600
  ),
  creado_en timestamptz not null,
  respondido_en timestamptz,
  respondido_por text
);

create index empresas_pendientes on empresas (creado_en, id)
  where respondido_en is null;

-- El texto del mensaje no cambia. Solo se puede marcar como respondido, una vez.
create function empresa_solo_se_responde()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Un mensaje de empresa no se borra.' using errcode = 'P0001';
  end if;
  if old.respondido_en is not null then
    raise exception 'Este mensaje ya fue respondido.' using errcode = 'P0001';
  end if;
  if new.id is distinct from old.id
     or new.nombre is distinct from old.nombre
     or new.organizacion is distinct from old.organizacion
     or new.correo is distinct from old.correo
     or new.tamano is distinct from old.tamano
     or new.necesidad is distinct from old.necesidad
     or new.creado_en is distinct from old.creado_en then
    raise exception 'Un mensaje de empresa no se modifica.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger empresa_solo_se_responde
  before update or delete on empresas
  for each row execute function empresa_solo_se_responde();

create table empresas_cupo (
  huella text primary key check (char_length(huella) = 64),
  ventana_en timestamptz not null,
  envios integer not null check (envios between 0 and 5)
);

alter table empresas enable row level security;
alter table empresas_cupo enable row level security;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on table empresas from anon';
    execute 'revoke all on table empresas_cupo from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on table empresas from authenticated';
    execute 'revoke all on table empresas_cupo from authenticated';
  end if;
end;
$$;
