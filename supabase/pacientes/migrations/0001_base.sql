-- Base del sitio de pacientes.
--
-- Solo información del paciente, por el código del builder: check, pruebas,
-- puntajes y notas. Nada de nombre ni correo del builder, pagos, precios,
-- agenda ni certificados (CP-Q-12). Esos datos viven en la base de la app.
--
-- Nadie lee ni escribe con la clave pública: RLS activado sin políticas y
-- sin permisos para `anon` ni `authenticated`. El servidor entra con su
-- propia conexión.

-- Profesionales, con el mismo id que en la app. Las altas y bajas llegan
-- con los mensajes `profesional_activa` y `profesional_baja`, que traen solo
-- el id: el correo y la cuenta se completan cuando entra por primera vez.
create table profesionales (
  id uuid primary key,
  cuenta_id uuid unique,
  correo text unique check (correo = lower(correo) and correo like '%_@_%'),
  estado text not null check (estado in ('activa', 'baja')),
  actualizada_en timestamptz not null default now()
);

-- Qué profesional atiende a qué builder. Sin referencia a `profesionales`:
-- una asignación puede llegar antes que el alta y no debe perderse.
create table asignaciones (
  codigo uuid not null,
  profesional_id uuid not null,
  desde timestamptz not null default now(),
  primary key (codigo, profesional_id)
);
create index asignaciones_profesional on asignaciones (profesional_id);

-- Human Stack Check: uno por builder. Repetirlo reemplaza el anterior.
create table checks (
  codigo uuid primary key,
  version text not null check (version <> ''),
  respuestas jsonb not null,
  resultado jsonb not null,
  completado_en timestamptz not null
);

-- Enlace de pruebas. Se guarda solo su huella, nunca el enlace.
create table enlaces (
  id uuid primary key default gen_random_uuid(),
  codigo uuid not null,
  profesional_id uuid not null references profesionales (id),
  huella text not null unique check (huella <> ''),
  -- Sin valor por defecto: se guarda la hora del reloj del servidor.
  creado_en timestamptz not null,
  vence_en timestamptz not null,
  usado_en timestamptz,
  anulado_en timestamptz,
  check (vence_en > creado_en)
);
create index enlaces_codigo on enlaces (codigo);

-- BESSI y Big Five. Una fila por builder y prueba.
create table pruebas (
  codigo uuid not null,
  prueba text not null check (prueba in ('bessi', 'bigfive')),
  estado text not null check (estado in ('pendiente', 'completado')),
  respuestas jsonb,
  puntajes jsonb,
  completada_en timestamptz,
  primary key (codigo, prueba),
  check ((estado = 'completado') = (completada_en is not null))
);

-- Una nota sabe de quién es, quién la escribió y de qué sesión de la app.
-- Su texto está en `versiones_nota`.
create table notas (
  id uuid primary key default gen_random_uuid(),
  codigo uuid not null,
  profesional_id uuid not null references profesionales (id),
  sesion_id uuid not null,
  creada_en timestamptz not null default now()
);
create index notas_codigo on notas (codigo);

-- Cada corrección es una versión nueva. Ninguna se edita ni se borra, salvo
-- al borrar la carpeta completa con `borrar_carpeta`.
create table versiones_nota (
  nota_id uuid not null references notas (id) on delete cascade,
  numero integer not null check (numero > 0),
  texto text not null check (texto <> ''),
  creada_en timestamptz not null default now(),
  primary key (nota_id, numero)
);

-- Mensajes de la app ya aplicados, por su id: uno repetido se ignora.
create table mensajes_recibidos (
  id text primary key check (length(id) between 1 and 200),
  en timestamptz not null default now()
);

-- Cola de mensajes hacia la app: estados de pruebas y accesos.
create table mensajes_salida (
  id bigint generated always as identity primary key,
  tipo text not null check (tipo <> ''),
  datos jsonb not null,
  intentos integer not null default 0 check (intentos >= 0),
  creado_en timestamptz not null default now(),
  entregado_en timestamptz
);
create index mensajes_salida_pendientes on mensajes_salida (id)
  where entregado_en is null;

-- Notas y versiones protegidas -------------------------------------------

create function versiones_nota_no_cambian() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    raise exception 'Una versión de una nota no se edita.'
      using errcode = 'object_not_in_prerequisite_state';
  end if;
  -- Solo al borrar su nota, y una nota solo se borra con la carpeta.
  if exists (select 1 from notas where id = old.nota_id) then
    raise exception 'Una versión de una nota no se borra.'
      using errcode = 'object_not_in_prerequisite_state';
  end if;
  return old;
end $$;

create trigger versiones_nota_no_cambian
  before update or delete on versiones_nota
  for each row execute function versiones_nota_no_cambian();

create function notas_no_cambian() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    raise exception 'Una nota no cambia de builder, autora ni sesión.'
      using errcode = 'object_not_in_prerequisite_state';
  end if;
  if current_setting('fsh.borrando_carpeta', true) is distinct from old.codigo::text then
    raise exception 'Una nota solo se borra con la carpeta completa.'
      using errcode = 'object_not_in_prerequisite_state';
  end if;
  return old;
end $$;

create trigger notas_no_cambian
  before update or delete on notas
  for each row execute function notas_no_cambian();

-- `truncate` no pasa por los triggers de cada fila: se prohíbe aparte.
create function notas_no_se_vacian() returns trigger
language plpgsql set search_path = public as $$
begin
  raise exception 'Las notas solo se borran con la carpeta completa.'
    using errcode = 'object_not_in_prerequisite_state';
end $$;

create trigger notas_no_se_vacian
  before truncate on notas
  for each statement execute function notas_no_se_vacian();
create trigger versiones_nota_no_se_vacian
  before truncate on versiones_nota
  for each statement execute function notas_no_se_vacian();

-- Borra todo lo de un builder: check, pruebas, enlaces, notas y asignaciones.
create function borrar_carpeta(p_codigo uuid) returns void
language plpgsql set search_path = public as $$
begin
  perform set_config('fsh.borrando_carpeta', p_codigo::text, true);
  delete from notas where codigo = p_codigo;
  perform set_config('fsh.borrando_carpeta', '', true);
  delete from pruebas where codigo = p_codigo;
  delete from enlaces where codigo = p_codigo;
  delete from checks where codigo = p_codigo;
  delete from asignaciones where codigo = p_codigo;
end $$;

-- Nadie con la clave pública -------------------------------------------------

alter table profesionales enable row level security;
alter table asignaciones enable row level security;
alter table checks enable row level security;
alter table enlaces enable row level security;
alter table pruebas enable row level security;
alter table notas enable row level security;
alter table versiones_nota enable row level security;
alter table mensajes_recibidos enable row level security;
alter table mensajes_salida enable row level security;

revoke all on all tables in schema public from public, anon, authenticated;
revoke all on all sequences in schema public from public, anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;

-- Lo que creen las migraciones siguientes tampoco queda abierto. Postgres da
-- `execute` a `public` en toda función nueva, en cualquier esquema: eso se
-- quita sin `in schema`.
alter default privileges revoke execute on functions from public;
alter default privileges in schema public
  revoke all on tables from public, anon, authenticated;
alter default privileges in schema public
  revoke all on sequences from public, anon, authenticated;
alter default privileges in schema public
  revoke all on functions from public, anon, authenticated;
