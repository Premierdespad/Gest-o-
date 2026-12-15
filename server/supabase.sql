-- Haras Castro Neves: banco no Supabase.
-- Cole TUDO isto em: Supabase > SQL Editor > New query > Run. Pode rodar de novo sem problema.

-- 1) Tabela única: cada registro do sistema é um documento <col>/<id> em JSON
create table if not exists public.docs (
  col text not null,
  id text not null,
  data jsonb not null,
  atualizado_em timestamptz not null default now(),
  primary key (col, id)
);

grant select, insert, update, delete on public.docs to authenticated, service_role;
revoke all on public.docs from anon;

-- 2) Só quem está logado lê e grava (quem não tem login não vê nada)
alter table public.docs enable row level security;
drop policy if exists "logados leem" on public.docs;
drop policy if exists "logados gravam" on public.docs;
create policy "logados leem" on public.docs for select to authenticated using (true);
create policy "logados gravam" on public.docs for all to authenticated using (true) with check (true);

-- 3) Mudanças ao vivo entre aparelhos
do $$ begin
  alter publication supabase_realtime add table public.docs;
exception when duplicate_object then null; end $$;

-- 4) Anexos (boletos, PDFs, fotos): pasta privada, limite de 20 MB por arquivo
insert into storage.buckets (id, name, public, file_size_limit)
values ('anexos', 'anexos', false, 20971520)
on conflict (id) do nothing;
drop policy if exists "logados anexos ler" on storage.objects;
drop policy if exists "logados anexos enviar" on storage.objects;
drop policy if exists "logados anexos apagar" on storage.objects;
create policy "logados anexos ler" on storage.objects for select to authenticated using (bucket_id = 'anexos');
create policy "logados anexos enviar" on storage.objects for insert to authenticated with check (bucket_id = 'anexos');
create policy "logados anexos apagar" on storage.objects for delete to authenticated using (bucket_id = 'anexos');
