-- Account-owned bookmarks shared by both forms of an official exam.
create table public.grading_bookmarks (
  user_id uuid not null references auth.users(id) on delete cascade,
  year text not null check (year = '09예비' or year ~ '^20[0-9]{2}$'),
  subject text not null check (subject in ('verbal', 'reasoning')),
  question_id text not null check (char_length(question_id) between 1 and 100),
  origin_timestamp bigint not null check (origin_timestamp > 0),
  primary key (user_id, year, subject, question_id)
);

alter table public.grading_bookmarks enable row level security;
revoke all on public.grading_bookmarks from public, anon, authenticated;
grant select, insert, delete on public.grading_bookmarks to authenticated;
create policy grading_bookmarks_select on public.grading_bookmarks for select to authenticated
  using (user_id = (select auth.uid()) and (select private.user_data_active_actor()));
create policy grading_bookmarks_insert on public.grading_bookmarks for insert to authenticated
  with check (user_id = (select auth.uid()) and (select private.user_data_active_actor()));
create policy grading_bookmarks_delete on public.grading_bookmarks for delete to authenticated
  using (user_id = (select auth.uid()) and (select private.user_data_active_actor()));

-- Validation needs the owner's private KV history. Lock in the same order as history writes.
create function private.validate_grading_bookmark() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  history_key text := 'history:' || new.user_id::text;
  question_number integer;
  expected_prefix text;
begin
  if new.user_id is distinct from auth.uid() or not private.user_data_active_actor() then
    raise exception 'INVALID_OWNER' using errcode = '42501';
  end if;
  expected_prefix := case when new.year = '09예비' then '2009-preliminary' else new.year end
    || ':' || new.subject || ':' || case when new.year = '2027' then '' else 'E' end;
  if pg_catalog.left(new.question_id, pg_catalog.length(expected_prefix)) <> expected_prefix
    or (case when new.year = '2027' then pg_catalog.substr(new.question_id, pg_catalog.length(expected_prefix) + 1) !~ '^[1-9][0-9]?$'
         else pg_catalog.substr(new.question_id, pg_catalog.length(expected_prefix) + 1) !~ '^[0-9]{2}$' end) then
    raise exception 'INVALID_QUESTION' using errcode = '23514';
  end if;
  question_number := pg_catalog.substr(new.question_id, pg_catalog.length(expected_prefix) + 1)::integer;
  if question_number not between 1 and 40 then
    raise exception 'INVALID_QUESTION' using errcode = '23514';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(history_key, 0));
  if not exists (
    select 1 from public.kv_store_cd835c22 k
    cross join lateral pg_catalog.jsonb_array_elements(
      case when pg_catalog.jsonb_typeof(k.value) = 'array' then k.value else '[]'::jsonb end
    ) as r
    where k.key = history_key and r->>'year' = new.year and r->>'subject' = new.subject
      and r->>'timestamp' = new.origin_timestamp::text
      and case when r->>'total' ~ '^[0-9]{1,2}$' then (r->>'total')::integer >= question_number else false end
  ) then
    raise exception 'MISSING_GRADING_RECORD' using errcode = '23514';
  end if;
  return new;
end
$$;
revoke all on function private.validate_grading_bookmark() from public, anon, authenticated;
create trigger validate_grading_bookmark before insert on public.grading_bookmarks
for each row execute function private.validate_grading_bookmark();

-- Keep the bookmark when another attempt for that exam and subject still exists.
-- The browser can then open that attempt using the same canonical question.
create function private.prune_grading_bookmarks() returns trigger
language plpgsql security definer set search_path = '' as $$
declare remaining jsonb;
begin
  if old.key !~ '^history:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return null; end if;
  if tg_op = 'UPDATE' and pg_catalog.jsonb_typeof(new.value) = 'array' then
    remaining := new.value;
  else
    remaining := '[]'::jsonb;
  end if;
  delete from public.grading_bookmarks b
  where b.user_id = pg_catalog.substr(old.key, 9)::uuid
    and not exists (
      select 1 from pg_catalog.jsonb_array_elements(remaining) as r
      where r->>'year' = b.year and r->>'subject' = b.subject
    );
  return null;
end
$$;
revoke all on function private.prune_grading_bookmarks() from public, anon, authenticated;
create trigger prune_grading_bookmarks after update of value or delete on public.kv_store_cd835c22
for each row execute function private.prune_grading_bookmarks();

-- Supabase soft deletion keeps the auth row, so the foreign key alone cannot prune it.
create function private.clear_deleted_account_bookmarks() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.grading_bookmarks where user_id = new.id;
  return null;
end
$$;
revoke all on function private.clear_deleted_account_bookmarks() from public, anon, authenticated;
create trigger clear_deleted_account_bookmarks after update of deleted_at on auth.users
for each row when (old.deleted_at is null and new.deleted_at is not null)
execute function private.clear_deleted_account_bookmarks();
