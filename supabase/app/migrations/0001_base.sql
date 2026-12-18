-- Base de la app: cuentas, agenda, pagos, módulos, certificados y avisos.
-- Las reglas que no pueden romperse viven aquí, no solo en el código.
-- Montos: enteros en centavos. Fechas: timestamptz. Ids: uuid.
-- Ninguna columna guarda respuestas, puntajes, informes ni notas: van en el
-- sitio de pacientes.

create extension if not exists btree_gist;

-- Una sesión ocupa de inicia_en a inicia_en + minutos. Sumar minutos no
-- depende de la zona horaria, por eso se puede declarar inmutable.
create function rango_sesion(inicia_en timestamptz, minutos integer)
returns tstzrange
language sql
immutable
parallel safe
as $$ select tstzrange(inicia_en, inicia_en + make_interval(mins => minutos), '[)') $$;

create function no_se_modifica()
returns trigger
language plpgsql
as $$
begin
  raise exception 'La tabla % no admite cambios ni borrados.', tg_table_name
    using errcode = 'P0001';
end;
$$;

-- Cuentas ----------------------------------------------------------------

create table personas (
  id uuid primary key,
  correo text check (correo = lower(correo)),
  nombre text,
  profesion text,
  edad integer check (edad between 0 and 130),
  zona text,
  terminos_version text,
  terminos_en timestamptz,
  borrada_en timestamptz,
  codigo_paciente uuid not null unique default gen_random_uuid()
);
create unique index personas_correo on personas (correo) where correo is not null;

create table administradores (
  correo text primary key check (correo = lower(correo)),
  agregado_en timestamptz not null
);

create table profesionales (
  id uuid primary key default gen_random_uuid(),
  correo text not null unique check (correo = lower(correo)),
  persona_id uuid unique references personas (id),
  estado text not null default 'invitada'
    check (estado in ('invitada', 'activa', 'baja')),
  nombre text,
  foto text,
  biografia text,
  idiomas text[] not null default '{}',
  zona text,
  sala_meet text,
  invitada_en timestamptz not null,
  activa_en timestamptz,
  baja_en timestamptz
);

-- Un correo tiene un solo rol: administración o profesional.
create function correo_con_un_rol()
returns trigger
language plpgsql
as $$
begin
  if tg_table_name = 'administradores'
     and exists (select 1 from profesionales where correo = new.correo) then
    raise exception 'El correo ya es de una profesional.' using errcode = '23505';
  end if;
  if tg_table_name = 'profesionales'
     and exists (select 1 from administradores where correo = new.correo) then
    raise exception 'El correo ya es de administración.' using errcode = '23505';
  end if;
  return new;
end;
$$;
create trigger un_rol before insert or update of correo on administradores
  for each row execute function correo_con_un_rol();
create trigger un_rol before insert or update of correo on profesionales
  for each row execute function correo_con_un_rol();

-- Módulos ----------------------------------------------------------------

create table modulos (
  id uuid primary key default gen_random_uuid(),
  profesional_id uuid not null references profesionales (id),
  creado_en timestamptz not null
);

create table versiones_modulo (
  id uuid primary key default gen_random_uuid(),
  modulo_id uuid not null references modulos (id),
  numero integer not null check (numero > 0),
  nombre text not null default '',
  sesiones integer check (sesiones > 0),
  minutos integer check (minutos > 0),
  descripcion text not null default '' check (char_length(descripcion) <= 160),
  pautas text not null default '',
  capa text check (capa in ('runtime', 'api', 'merge', 'firewall', 'fork')),
  estado text not null default 'borrador'
    check (estado in ('borrador', 'en_revision', 'devuelta', 'publicada')),
  comentario text,
  enviada_en timestamptz,
  publicada_en timestamptz,
  unique (modulo_id, numero),
  check (
    estado <> 'publicada'
    or (nombre <> '' and sesiones is not null and minutos is not null
        and capa is not null and publicada_en is not null)
  )
);

-- Una versión publicada no cambia nunca: para corregirla se crea otra.
create function version_publicada_fija()
returns trigger
language plpgsql
as $$
begin
  if old.estado = 'publicada' then
    raise exception 'Una versión publicada no se puede cambiar ni borrar.'
      using errcode = 'P0001';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;
create trigger publicada_fija before update or delete on versiones_modulo
  for each row execute function version_publicada_fija();

-- Agenda -----------------------------------------------------------------

create table casillas (
  id uuid primary key default gen_random_uuid(),
  profesional_id uuid not null references profesionales (id),
  inicia_en timestamptz not null,
  unique (profesional_id, inicia_en)
);

create table inscripciones (
  id uuid primary key default gen_random_uuid(),
  persona_id uuid not null references personas (id),
  version_id uuid not null references versiones_modulo (id),
  -- Se fija con el primer pago.
  modalidad text check (modalidad in ('sesion', 'completo')),
  estado text not null default 'en_curso'
    check (estado in ('en_curso', 'terminado', 'abandonado')),
  faltas integer not null default 0 check (faltas >= 0),
  creada_en timestamptz not null,
  unique (id, persona_id)
);

create table sesiones (
  id uuid primary key default gen_random_uuid(),
  inscripcion_id uuid not null,
  numero integer not null check (numero > 0),
  profesional_id uuid not null references profesionales (id),
  persona_id uuid not null references personas (id),
  inicia_en timestamptz not null,
  minutos integer not null check (minutos > 0),
  estado text not null default 'retenida' check (estado in (
    'retenida', 'reservada', 'iniciada', 'confirmada', 'sin_respuesta',
    'no_iniciada', 'falta', 'perdida', 'cancelada'
  )),
  retenida_hasta timestamptz,
  iniciada_en timestamptz,
  confirmada_en timestamptz,
  falta_en timestamptz,
  faltas integer not null default 0 check (faltas >= 0),
  reponer_hasta timestamptz,
  check (estado <> 'retenida' or retenida_hasta is not null),
  unique (id, inscripcion_id),
  -- El builder de la sesión es el de su inscripción.
  foreign key (inscripcion_id, persona_id) references inscripciones (id, persona_id),
  -- Ni la profesional ni el builder tienen dos sesiones activas que se crucen,
  -- aunque duren distinto. Las que ya no ocupan la hora quedan fuera.
  constraint sesiones_profesional_sin_cruce exclude using gist (
    profesional_id with =,
    rango_sesion(inicia_en, minutos) with &&
  ) where (estado in ('retenida', 'reservada', 'iniciada', 'confirmada', 'sin_respuesta')),
  constraint sesiones_builder_sin_cruce exclude using gist (
    persona_id with =,
    rango_sesion(inicia_en, minutos) with &&
  ) where (estado in ('retenida', 'reservada', 'iniciada', 'confirmada', 'sin_respuesta'))
);
-- Una sola sesión vigente por número; una perdida o cancelada se puede repetir.
create unique index sesiones_numero_vigente on sesiones (inscripcion_id, numero)
  where estado not in ('perdida', 'cancelada');

-- Dinero -----------------------------------------------------------------

create table precios (
  moneda text primary key check (moneda in ('BOB', 'ARS')),
  monto bigint check (monto > 0),
  activa boolean not null default false,
  actualizado_en timestamptz,
  check (not activa or monto is not null)
);

-- Una sola fila: lo que recibe la profesional por sesión, en centavos de Bs.
create table ajustes (
  id boolean primary key default true check (id),
  pago_profesional_bs bigint check (pago_profesional_bs >= 0),
  actualizado_en timestamptz
);

create table pagos (
  id uuid primary key default gen_random_uuid(),
  -- Nulo cuando la persona borró su cuenta: el pago queda sin nombre.
  persona_id uuid references personas (id),
  inscripcion_id uuid not null references inscripciones (id),
  sesion_id uuid,
  alcance text not null check (alcance in ('sesion', 'completo')),
  moneda text not null check (moneda in ('BOB', 'ARS')),
  monto bigint not null check (monto >= 0),
  -- Por sesión, en centavos de Bs, fijado al pagar.
  pago_profesional_bs bigint not null check (pago_profesional_bs >= 0),
  estado text not null default 'creado' check (estado in (
    'creado', 'protegido', 'parcial', 'congelado', 'liberado', 'devuelto'
  )),
  clave text not null unique,
  referencia text,
  error text,
  creado_en timestamptz not null,
  unique (id, moneda),
  -- La sesión pagada es de la inscripción del pago.
  foreign key (sesion_id, inscripcion_id) references sesiones (id, inscripcion_id),
  check ((alcance = 'sesion') = (sesion_id is not null))
);
-- Una sesión o un módulo no se cobran dos veces.
create unique index pagos_por_sesion on pagos (sesion_id)
  where alcance = 'sesion' and estado <> 'devuelto';
create unique index pagos_por_modulo on pagos (inscripcion_id)
  where alcance = 'completo' and estado <> 'devuelto';

-- Un módulo pagado completo no admite pagos por sesión, ni al revés.
-- Bloquea la inscripción para que dos pagos simultáneos no se crucen.
create function pago_sin_doble_alcance()
returns trigger
language plpgsql
as $$
begin
  if new.estado = 'devuelto' then
    return new;
  end if;
  perform 1 from inscripciones where id = new.inscripcion_id for update;
  if exists (
    select 1 from pagos
    where inscripcion_id = new.inscripcion_id
      and id <> new.id
      and alcance <> new.alcance
      and estado <> 'devuelto'
  ) then
    raise exception 'La inscripción ya tiene un pago de otro alcance.'
      using errcode = '23505';
  end if;
  return new;
end;
$$;
create trigger sin_doble_alcance before insert or update of alcance, estado, inscripcion_id
  on pagos for each row execute function pago_sin_doble_alcance();

create table liberaciones (
  id uuid primary key default gen_random_uuid(),
  pago_id uuid not null,
  sesion_id uuid not null references sesiones (id),
  -- La sesión liberada es de la inscripción del pago (disparador abajo).
  monto bigint not null check (monto >= 0),
  -- La misma moneda que su pago: nunca se mezclan.
  moneda text not null check (moneda in ('BOB', 'ARS')),
  pago_profesional_bs bigint not null check (pago_profesional_bs >= 0),
  motivo text not null,
  estado text not null default 'pendiente'
    check (estado in ('pendiente', 'liberada', 'fallida')),
  intentos integer not null default 0 check (intentos >= 0),
  creada_en timestamptz not null,
  liberada_en timestamptz,
  foreign key (pago_id, moneda) references pagos (id, moneda),
  unique (pago_id, sesion_id)
);

create function liberacion_de_su_pago()
returns trigger
language plpgsql
as $$
begin
  if not exists (
    select 1 from pagos p join sesiones s on s.inscripcion_id = p.inscripcion_id
    where p.id = new.pago_id and s.id = new.sesion_id
      and (p.sesion_id is null or p.sesion_id = new.sesion_id)
  ) then
    raise exception 'La sesión no corresponde a ese pago.' using errcode = '23503';
  end if;
  return new;
end;
$$;
create trigger de_su_pago before insert or update of pago_id, sesion_id on liberaciones
  for each row execute function liberacion_de_su_pago();

-- Reportes ---------------------------------------------------------------

create table casos (
  id uuid primary key default gen_random_uuid(),
  sesion_id uuid not null references sesiones (id),
  motivo text not null,
  comentario text,
  estado text not null default 'abierto'
    check (estado in ('abierto', 'en_revision', 'cerrado')),
  decision text check (decision in ('liberar', 'devolver', 'reprogramar')),
  motivo_decision text,
  decidido_por text,
  abierto_en timestamptz not null,
  decidido_en timestamptz,
  check ((estado = 'cerrado') = (decision is not null)),
  check ((decision is null) = (decidido_en is null))
);
create unique index casos_uno_abierto on casos (sesion_id) where estado <> 'cerrado';

-- Certificados -----------------------------------------------------------

create table certificados (
  id uuid primary key default gen_random_uuid(),
  numero integer not null check (numero > 0),
  anio integer not null check (anio between 2000 and 9999),
  codigo text not null unique,
  persona_id uuid references personas (id),
  inscripcion_id uuid not null unique references inscripciones (id),
  nombre text not null,
  habilidad text not null,
  capa text not null check (capa in ('runtime', 'api', 'merge', 'firewall', 'fork')),
  profesional text not null,
  emitido_en timestamptz not null,
  anulado_en timestamptz,
  motivo text,
  unique (anio, numero)
);

-- Avisos -----------------------------------------------------------------

create table avisos (
  id uuid primary key default gen_random_uuid(),
  persona_id uuid not null references personas (id) on delete cascade,
  tipo text not null check (tipo in (
    'check_incompleto', 'sesion_pagada', 'sesion_proxima', 'hora_de_entrar',
    'confirmar_sesion', 'liberacion_proxima', 'certificado_listo',
    'respuesta_reporte', 'sesion_no_realizada', 'falta_reponible',
    'nueva_reserva', 'modulo_devuelto'
  )),
  datos jsonb not null default '{}',
  -- Evita repetir el mismo aviso si un trabajo corre dos veces.
  clave text not null unique,
  creado_en timestamptz not null,
  programado_para timestamptz not null,
  enviado_en timestamptz,
  descartado_en timestamptz,
  correo_en timestamptz,
  intentos_correo integer not null default 0 check (intentos_correo >= 0),
  leido_en timestamptz
);
create index avisos_por_enviar on avisos (programado_para)
  where enviado_en is null and descartado_en is null;

create table preferencias_aviso (
  persona_id uuid not null references personas (id) on delete cascade,
  categoria text not null
    check (categoria in ('cambios', 'recordatorios', 'pagos', 'certificados', 'modulos')),
  correo boolean not null,
  primary key (persona_id, categoria)
);

-- Registros que no se tocan ----------------------------------------------

create table cambios (
  id uuid primary key default gen_random_uuid(),
  quien text,
  rol text,
  accion text not null,
  objeto text not null,
  antes jsonb,
  despues jsonb,
  en timestamptz not null
);
create trigger cambios_fijos before update or delete on cambios
  for each row execute function no_se_modifica();
create trigger cambios_fijos_truncate before truncate on cambios
  for each statement execute function no_se_modifica();

create table accesos_pacientes (
  id uuid primary key default gen_random_uuid(),
  profesional_id uuid not null references profesionales (id),
  codigo_paciente uuid not null,
  accion text not null,
  en timestamptz not null
);
create trigger accesos_fijos before update or delete on accesos_pacientes
  for each row execute function no_se_modifica();
create trigger accesos_fijos_truncate before truncate on accesos_pacientes
  for each statement execute function no_se_modifica();

-- Sitio de pacientes -----------------------------------------------------

-- Solo el estado y la fecha: nunca respuestas ni puntajes.
create table estado_pruebas (
  persona_id uuid not null references personas (id) on delete cascade,
  prueba text not null check (prueba in ('check', 'bessi', 'bigfive')),
  estado text not null check (estado in ('sin_empezar', 'en_curso', 'completada')),
  completada_en timestamptz,
  primary key (persona_id, prueba),
  check ((estado = 'completada') = (completada_en is not null))
);

create table mensajes_salida (
  id uuid primary key default gen_random_uuid(),
  destino text not null check (destino in ('pacientes')),
  tipo text not null,
  datos jsonb not null,
  clave text unique,
  creado_en timestamptz not null,
  intentos integer not null default 0 check (intentos >= 0),
  entregado_en timestamptz
);
create index mensajes_por_entregar on mensajes_salida (creado_en)
  where entregado_en is null;

-- Formularios ------------------------------------------------------------

create table contactos_empresa (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  empresa text not null,
  correo text not null,
  mensaje text not null,
  creado_en timestamptz not null,
  resuelto_en timestamptz
);

create table avisame (
  id uuid primary key default gen_random_uuid(),
  persona_id uuid not null references personas (id) on delete cascade,
  habilidad text not null,
  creado_en timestamptz not null,
  unique (persona_id, habilidad)
);

-- Nadie entra con la clave pública ---------------------------------------
-- RLS activado y sin políticas en todas las tablas, y sin permisos para los
-- roles de Supabase que usa el navegador. Los permisos por defecto también
-- quedan cerrados para tablas futuras, pero el RLS no: cada migración que
-- cree una tabla debe activarlo (la prueba del esquema lo comprueba).

do $$
declare
  tabla record;
begin
  for tabla in
    select c.relname from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p')
  loop
    execute format('alter table public.%I enable row level security', tabla.relname);
  end loop;
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on all tables in schema public from anon';
    execute 'revoke all on all sequences in schema public from anon';
    execute 'revoke all on all functions in schema public from anon';
    execute 'alter default privileges in schema public revoke all on tables from anon';
    execute 'alter default privileges in schema public revoke all on sequences from anon';
    execute 'alter default privileges in schema public revoke all on functions from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on all tables in schema public from authenticated';
    execute 'revoke all on all sequences in schema public from authenticated';
    execute 'revoke all on all functions in schema public from authenticated';
    execute 'alter default privileges in schema public revoke all on tables from authenticated';
    execute 'alter default privileges in schema public revoke all on sequences from authenticated';
    execute 'alter default privileges in schema public revoke all on functions from authenticated';
  end if;
end;
$$;
