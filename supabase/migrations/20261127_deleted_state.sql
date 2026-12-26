-- Elo Diário v0.3.0: carimbo próprio de apagar/restaurar.
-- Execute no Supabase SQL Editor antes de instalar a v0.3.0 nos aparelhos.
begin;

alter table public.notes add column if not exists deleted_state_at timestamptz;
update public.notes
set deleted_state_at = updated_at
where deleted_state_at is null;
alter table public.notes alter column deleted_state_at set default now();
alter table public.notes alter column deleted_state_at set not null;

create or replace function public.guard_note_deleted_state()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'INSERT' then
    new.deleted_state_at := coalesce(new.deleted_state_at, new.updated_at, now());
  elsif new.deleted is distinct from old.deleted
        and (new.deleted_state_at is null or new.deleted_state_at <= old.deleted_state_at) then
    -- Cliente antigo ou carimbo atrasado: mantém o estado do servidor, mas aceita conteúdo.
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

commit;
