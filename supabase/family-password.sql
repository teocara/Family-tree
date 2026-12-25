-- Family password: everyone can read the tree, only people who know the
-- password can save it. Run once in Supabase → SQL Editor.
-- Put the real password in place of CHANGE-ME below. Never commit it here.
-- To change the password later, run the file again with the new one.
begin;

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- Only a bcrypt hash is stored, in a schema the web API does not expose.
create schema if not exists family_private;
revoke all on schema family_private from public, anon, authenticated;
create table if not exists family_private.secret (
  only_row boolean primary key default true check (only_row),
  hash text not null
);
revoke all on family_private.secret from public, anon, authenticated;

insert into family_private.secret (hash)
values (extensions.crypt('CHANGE-ME', extensions.gen_salt('bf', 10)))
on conflict (only_row) do update set hash = excluded.hash;

create or replace function public.save_tree(p_id text, p_password text, p_data jsonb)
returns timestamptz
language plpgsql security definer set search_path = ''
as $$
declare
  v_hash text;
  v_saved timestamptz;
begin
  select hash into v_hash from family_private.secret;
  if v_hash is null or p_password is null
     or extensions.crypt(p_password, v_hash) is distinct from v_hash then
    perform pg_catalog.pg_sleep(1);  -- slows down guessing
    raise exception 'wrong_password' using errcode = '28P01';
  end if;
  if pg_catalog.jsonb_typeof(p_data->'persons') is distinct from 'object'
     or pg_catalog.jsonb_typeof(p_data->'unions') is distinct from 'array'
     or p_data->'persons' = '{}'::jsonb then
    raise exception 'invalid_tree' using errcode = '22023';
  end if;
  update public.trees
     set data = p_data, updated_at = pg_catalog.clock_timestamp()
   where id = p_id
  returning updated_at into v_saved;
  if v_saved is null then
    raise exception 'unknown_tree' using errcode = '22023';
  end if;
  return v_saved;
end
$$;
revoke all on function public.save_tree(text, text, jsonb) from public;
grant execute on function public.save_tree(text, text, jsonb) to anon, authenticated;

-- From here on the table itself is read-only for the website.
revoke all on public.trees from public, anon, authenticated;
grant select on public.trees to anon, authenticated;

commit;
notify pgrst, 'reload schema';
