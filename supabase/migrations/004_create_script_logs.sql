create table if not exists public.script_logs (
  id uuid not null default gen_random_uuid(),
  service_name text not null,
  status text not null,
  error_details text null,
  run_by text null,
  created_at timestamp without time zone null default now(),
  constraint script_logs_pkey primary key (id)
) tablespace pg_default;

create index if not exists idx_script_logs_service_created_at
  on public.script_logs (service_name, created_at desc);
