-- Family password: only people who know it can see or save the tree.
-- ONLY for a brand-new project, once, in Supabase → SQL Editor, then 002_many_families.sql.
-- A database that already has a password runs only 002: this file stops there, changing nothing.
-- First make public.trees and its first row (README, "Database changes"). Then, in the editor
-- and never in the repository, put the real password in place of CHANGE-ME below; an
-- apostrophe in it must be doubled, and it must not contain $$. To change the password later, see 002.
begin;
-- One statement checks and writes the password, so nothing can be written without the check.
do $$
declare
  v_password text := 'CHANGE-ME';
begin
  if pg_catalog.to_regclass('family_private.families') is not null then
    raise exception 'refused: 002_many_families.sql has already run, and this file would undo it';
  end if;
  if pg_catalog.btrim(v_password) in ('', 'CHANGE' || '-ME') then  -- in two parts, or replacing it everywhere would change this too
    raise exception 'refused: first put the real password in this file, here in the editor';
  end if;
  if pg_catalog.to_regclass('family_private.secret') is not null then
    if exists (select from family_private.secret) then
      raise exception 'refused: this database already has a password, run only 002_many_families.sql';
    end if;
  end if;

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
  values (extensions.crypt(v_password, extensions.gen_salt('bf', 10)));
end
$$;

-- The family story: page text shown only after the password.
create table if not exists family_private.story (
  only_row boolean primary key default true check (only_row),
  html text not null
);
revoke all on family_private.story from public, anon, authenticated;

-- The family video: the file on the website is encrypted (AES-256-GCM, first 12
-- bytes = IV). Its key is only here; add it by hand and never commit it.
create table if not exists family_private.video (
  only_row boolean primary key default true check (only_row),
  file text not null,
  key text not null
);
revoke all on family_private.video from public, anon, authenticated;

-- Recorded memories. The tree only holds the id, so saving it stays quick.
create table if not exists family_private.voices (
  id uuid primary key default gen_random_uuid(),
  tree_id text not null,
  at timestamptz not null default now(),
  mime text not null,
  audio bytea not null
);
revoke all on family_private.voices from public, anon, authenticated;

-- Filmed memories: a private bucket without policies, so only the "film" function
-- (supabase/functions/film, deployed without JWT verification) can open it.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ricordi', 'ricordi', false, 50000000,
        array['video/mp4', 'video/quicktime', 'video/webm', 'video/3gpp'])
on conflict (id) do nothing;

-- Private backups: each save first keeps the version it replaces (last 300).
create table if not exists family_private.history (
  n bigint generated always as identity primary key,
  tree_id text not null,
  updated_at timestamptz,
  data jsonb not null
);
revoke all on family_private.history from public, anon, authenticated;

-- Places on the map, with their story: a json list added by hand.
create table if not exists family_private.places (
  only_row boolean primary key default true check (only_row),
  list jsonb not null
);
revoke all on family_private.places from public, anon, authenticated;

-- What each save changed, for the page Novità (last 300 saves with a change).
create table if not exists family_private.news (
  n bigint generated always as identity primary key,
  tree_id text not null,
  at timestamptz not null,
  events jsonb not null
);
revoke all on family_private.news from public, anon, authenticated;

create or replace function family_private.tree_changes(p_old jsonb, p_new jsonb)
returns jsonb
language sql immutable set search_path = ''
as $$
  with pair as (
    select coalesce(n.key, o.key) as id, o.value as was, n.value as now
      from pg_catalog.jsonb_each(p_old->'persons') o
      full join pg_catalog.jsonb_each(p_new->'persons') n on n.key = o.key
  ), event as (
    select id, 'new' as k, null::text as name from pair where was is null
    union all select id, 'gone', was->>'name' from pair where now is null
    union all select p.id, f.k, null from pair p
      cross join (values ('name'),('birth'),('death'),('note'),('photo')) f(k)
      where p.was is not null and p.now is not null
        and p.now->f.k is not null and p.now->f.k is distinct from p.was->f.k
    union all select id, 'mem', null from pair
      where pg_catalog.jsonb_array_length(coalesce(now->'mem','[]'::jsonb))
          > pg_catalog.jsonb_array_length(coalesce(was->'mem','[]'::jsonb))
  )
  select pg_catalog.jsonb_agg(pg_catalog.jsonb_strip_nulls(
           pg_catalog.jsonb_build_object('k', k, 'id', id, 'name', name))) from event
$$;
revoke all on function family_private.tree_changes(jsonb, jsonb) from public, anon, authenticated;

create or replace function family_private.check_password(p_password text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_hash text;
begin
  select hash into v_hash from family_private.secret;
  if v_hash is null or p_password is null
     or extensions.crypt(p_password, v_hash) is distinct from v_hash then
    perform pg_catalog.pg_sleep(1);  -- slows down guessing
    raise exception 'wrong_password' using errcode = '28P01';
  end if;
end
$$;
revoke all on function family_private.check_password(text) from public, anon, authenticated;

create or replace function public.get_tree(p_id text, p_password text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  perform family_private.check_password(p_password);
  return (select pg_catalog.jsonb_build_object('data', t.data, 'updated_at', t.updated_at,
                 'story', (select html from family_private.story),
                 'places', (select list from family_private.places),
                 'news_at', (select max(w.at) from family_private.news w where w.tree_id = p_id))
            from public.trees t where t.id = p_id);
end
$$;

create or replace function public.get_tree_version(p_id text, p_password text)
returns timestamptz
language plpgsql security definer set search_path = ''
as $$
begin
  perform family_private.check_password(p_password);
  return (select updated_at from public.trees where id = p_id);
end
$$;

create or replace function public.get_video(p_id text, p_password text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  perform family_private.check_password(p_password);
  return (select pg_catalog.jsonb_build_object('file', v.file, 'key', v.key)
            from family_private.video v);
end
$$;

create or replace function public.get_news(p_id text, p_password text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  perform family_private.check_password(p_password);
  return pg_catalog.jsonb_build_object('news', coalesce((
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('at', w.at, 'events', w.events) order by w.n desc)
      from (select * from family_private.news where tree_id = p_id order by n desc limit 100) w), '[]'::jsonb));
end
$$;

create or replace function public.save_voice(p_id text, p_password text, p_mime text, p_audio text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_audio bytea;
  v_id uuid;
begin
  perform family_private.check_password(p_password);
  if p_mime is null or p_mime !~ '^audio/[a-z0-9.+-]{1,40}$' or p_audio is null
     or pg_catalog.length(p_audio) not between 100 and 11000000 then
    raise exception 'invalid_voice' using errcode = '22023';
  end if;
  if not exists (select from public.trees where id = p_id) then
    raise exception 'unknown_tree' using errcode = '22023';
  end if;
  if (select coalesce(sum(pg_catalog.octet_length(audio)), 0) from family_private.voices) > 300000000 then
    raise exception 'voices_full' using errcode = '53100';
  end if;
  v_audio := pg_catalog.decode(p_audio, 'base64');
  insert into family_private.voices (tree_id, mime, audio) values (p_id, p_mime, v_audio) returning id into v_id;
  return v_id;
end
$$;

create or replace function public.get_voice(p_id text, p_password text, p_voice text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  perform family_private.check_password(p_password);
  return (select pg_catalog.jsonb_build_object('mime', v.mime, 'audio',
                 pg_catalog.translate(pg_catalog.encode(v.audio, 'base64'), E'\n', ''))
            from family_private.voices v where v.tree_id = p_id and v.id::text = p_voice);
end
$$;

create or replace function public.save_tree(p_id text, p_password text, p_data jsonb)
returns timestamptz
language plpgsql security definer set search_path = ''
as $$
declare
  v_saved timestamptz;
  v_old jsonb;
  v_events jsonb;
begin
  perform family_private.check_password(p_password);
  if pg_catalog.jsonb_typeof(p_data->'persons') is distinct from 'object'
     or pg_catalog.jsonb_typeof(p_data->'unions') is distinct from 'array'
     or p_data->'persons' = '{}'::jsonb then
    raise exception 'invalid_tree' using errcode = '22023';
  end if;
  select t.data into v_old from public.trees t where t.id = p_id for update;
  insert into family_private.history (tree_id, updated_at, data)
    select t.id, t.updated_at, t.data from public.trees t
     where t.id = p_id and t.data is distinct from p_data;
  delete from family_private.history h where h.n <=
    (select max(n) - 300 from family_private.history);
  update public.trees
     set data = p_data, updated_at = pg_catalog.clock_timestamp()
   where id = p_id
  returning updated_at into v_saved;
  if v_saved is null then
    raise exception 'unknown_tree' using errcode = '22023';
  end if;
  begin  -- a problem here must never stop a save
    v_events := family_private.tree_changes(v_old, p_data);
    if v_events is not null then
      insert into family_private.news (tree_id, at, events) values (p_id, v_saved, v_events);
      delete from family_private.news w where w.n <=
        (select max(n) - 300 from family_private.news);
    end if;
  exception when others then
    raise warning 'news not recorded: %', sqlerrm;
  end;
  return v_saved;
end
$$;
revoke all on function public.save_tree(text, text, jsonb), public.get_tree(text, text),
  public.get_tree_version(text, text), public.get_video(text, text),
  public.get_news(text, text), public.save_voice(text, text, text, text),
  public.get_voice(text, text, text) from public;
grant execute on function public.save_tree(text, text, jsonb), public.get_tree(text, text),
  public.get_tree_version(text, text), public.get_video(text, text),
  public.get_news(text, text), public.save_voice(text, text, text, text),
  public.get_voice(text, text, text) to anon, authenticated;

-- The website never touches the table itself.
revoke all on public.trees from public, anon, authenticated;

commit;
notify pgrst, 'reload schema';
