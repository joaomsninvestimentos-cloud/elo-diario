-- Elo Diário — esquema de nuvem (Supabase / Postgres)
-- Rode este arquivo no Supabase → SQL Editor → New query → Run.
-- Depois de rodar, cada conta enxerga apenas as próprias páginas.

create table if not exists public.notes (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null default '',
  body text not null default '',
  ink jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  title_at timestamptz not null default now(),
  body_at timestamptz not null default now(),
  ink_at timestamptz,
  deleted boolean not null default false,
  deleted_state_at timestamptz not null default now()
);

-- Migração idempotente: versões antigas continuam atualizando o conteúdo, mas
-- não conseguem reverter uma ação de lixeira mais nova sem enviar este carimbo.
alter table public.notes add column if not exists deleted_state_at timestamptz;
update public.notes set deleted_state_at = updated_at where deleted_state_at is null;
alter table public.notes alter column deleted_state_at set default now();
alter table public.notes alter column deleted_state_at set not null;

create index if not exists notes_user_updated_idx
  on public.notes (user_id, updated_at desc);

-- Isolamento por conta: ligar Row Level Security e negar tudo por padrão.
alter table public.notes enable row level security;
alter table public.notes force row level security;

-- Permissões de tabela (sem isto, a API responde "permission denied" mesmo
-- com as políticas certas). O RLS continua limitando linha por linha.
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.notes to authenticated;
-- papéis de 2025+ (chaves publishable/secret): o PostgREST usa estes papéis
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'authenticator') then
    execute 'grant select, insert, update, delete on public.notes to authenticator';
  end if;
end
$$;

drop policy if exists "notes_select_own" on public.notes;
create policy "notes_select_own" on public.notes
  for select using (auth.uid() = user_id);

drop policy if exists "notes_insert_own" on public.notes;
create policy "notes_insert_own" on public.notes
  for insert with check (auth.uid() = user_id);

drop policy if exists "notes_update_own" on public.notes;
create policy "notes_update_own" on public.notes
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "notes_delete_own" on public.notes;
create policy "notes_delete_own" on public.notes
  for delete using (auth.uid() = user_id);

-- O id da página é gerado no aparelho (uuid v4), então o mesmo id pode ser
-- enviado por dois aparelhos sem colidir com páginas de outra conta.
-- A chave primária é global, mas a policy garante que ninguém escreve na conta alheia.

-- Funções auxiliares usadas nas políticas devem ser executáveis pelo usuário logado.
grant execute on function auth.uid() to authenticated;

-- Confira as políticas criadas (deve listar 4 linhas: select, insert, update, delete):
-- select policyname, cmd from pg_policies where tablename = 'notes';

-- Confira as permissões de tabela (deve aparecer "authenticated=arwd"):
-- select grantee, privilege_type from information_schema.role_table_grants
--   where table_name = 'notes';

-- Verificação rápida (deve retornar 0 linhas antes do primeiro uso):
-- select count(*) from public.notes;


-- Impede um cliente antigo (que não envia deleted_state_at) de desfazer
-- silenciosamente uma exclusão/restauração mais nova. Novos clientes sempre
-- enviam o carimbo próprio junto com a mudança de deleted.
create or replace function public.guard_note_deleted_state()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'INSERT' then
    new.deleted_state_at := coalesce(new.deleted_state_at, new.updated_at, now());
  elsif new.deleted is distinct from old.deleted
        and (new.deleted_state_at is null or new.deleted_state_at <= old.deleted_state_at) then
    new.deleted := old.deleted;
    new.deleted_state_at := old.deleted_state_at;
  end if;
  if new.deleted_state_at is null then
    new.deleted_state_at := coalesce(old.deleted_state_at, new.updated_at, now());
  end if;
  return new;
end;
$$;

drop trigger if exists notes_guard_deleted_state on public.notes;
create trigger notes_guard_deleted_state
before insert or update on public.notes
for each row execute function public.guard_note_deleted_state();

-- ---------------------------------------------------------------------------
-- Imagens anexadas às páginas
-- Guardadas aqui (e não dentro de notes) para a sincronização do texto não
-- arrastar imagens grandes. Rode este trecho no SQL Editor do Supabase.
-- ---------------------------------------------------------------------------
create table if not exists public.attachments (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  note_id uuid not null,
  data_url text not null,
  width integer not null default 0,
  height integer not null default 0,
  caption text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  caption_at timestamptz not null default now(),
  deleted boolean not null default false
);

create index if not exists attachments_user_idx on public.attachments (user_id);
create index if not exists attachments_note_idx on public.attachments (note_id);

alter table public.attachments enable row level security;

drop policy if exists "attachments_owner_all" on public.attachments;
create policy "attachments_owner_all" on public.attachments
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.attachments to authenticated;
grant execute on function auth.uid() to authenticated;
