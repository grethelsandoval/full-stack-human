-- Ids de los mensajes del sitio de pacientes ya aplicados. Un repetido se
-- ignora, igual que en la base de pacientes. No cambia datos guardados.

create table mensajes_recibidos (
  id text primary key check (length(id) between 1 and 200),
  en timestamptz not null
);

alter table mensajes_recibidos enable row level security;
revoke all on table mensajes_recibidos from public, anon, authenticated;
