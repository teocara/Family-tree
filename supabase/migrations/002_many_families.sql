-- Many families in one app: each tree has its own password, plan and limits.
-- Run once, after 001, in Supabase → SQL Editor. It is one transaction: if anything
-- fails, nothing changes. The first family keeps its password, moved as a hash.
--
-- By hand, in the SQL Editor:
--   invite a family     select family_private.new_invite('a note for me');
--   give a plan         select family_private.set_plan('f-...', 'premium', '2028-01-01');
--   first family's password (it has no recovery code; never commit the real one; double an
--   apostrophe; left as it is, this is refused because it is too short):
--     update family_private.families set hash = family_private.password_hash('CHANGE-ME')
--      where tree_id = 'famiglia-principale';
begin;
set local lock_timeout = '10s';  -- give up rather than keep the page waiting
-- Wait for the calls in progress and hold the new ones. Every old function reads the
-- password first and the tree later: locking in the same order cannot deadlock.
lock table family_private.secret in access exclusive mode;
lock table public.trees in access exclusive mode;

-- ── Tables ──────────────────────────────────────────────────────
-- What a family may use. A limit left null means no limit.
-- The check on the features refuses unknown names and nulls.
create table family_private.plans (
  id text primary key,
  name text not null,
  features text[] not null default '{}'
    check (features <@ '{story,places,video,voice,film}'::text[]),
  max_tree_bytes bigint check (max_tree_bytes > 0),
  max_versions integer check (max_versions > 0),
  max_voice_bytes bigint check (max_voice_bytes >= 0),
  max_film_bytes bigint check (max_film_bytes >= 0)
);
insert into family_private.plans values
  ('base',      'Base',      '{}', 3145728, 30, 0, 0),
  ('premium',   'Premium',   '{}', 3145728, 30, 0, 0),  -- to be filled in; nobody has it yet
  ('fondatori', 'Fondatori', '{story,places,video,voice,film}', null, 300, 300000000, 900000000);

create table family_private.families (
  tree_id text primary key references public.trees (id),
  name text not null,
  hash text not null,              -- bcrypt of the password
  recovery_hash bytea,             -- sha256 of the recovery code, which is random
  plan text not null default 'base' references family_private.plans (id),
  plan_until timestamptz,          -- null: no end
  features text[] not null default '{}'  -- given on their own, whatever the plan
    check (features <@ '{story,places,video,voice,film}'::text[]),
  notice_version text,             -- the privacy notice accepted
  created_at timestamptz not null default now()
);

create table family_private.invites (
  hash bytea primary key,          -- sha256 of the code in the link
  note text not null,
  expires_at timestamptz not null,
  used_at timestamptz,
  tree_id text references public.trees (id) on delete set null
);

-- The first family moves here with the password it has.
do $$
begin
  insert into family_private.families (tree_id, name, hash, plan)
    select 'famiglia-principale', 'Caramaschi', s.hash, 'fondatori' from family_private.secret s;
  if not found then
    raise exception 'there is no password to move: run 001 first';
  end if;
end
$$;
drop table family_private.secret;
-- One password for every tree: it must not survive.
drop function family_private.check_password(text);
-- Copies of 001 saved before this file would bring it back. They all write into
-- "secret" before anything else that matters: this view, which cannot be written,
-- stops them. Reading it is an error too: an old call still running must not find it
-- empty and answer that the password is wrong.
create function family_private.secret_moved()
returns text
language plpgsql security definer set search_path = ''
as $$
begin
  raise exception 'the password is now in family_private.families';
end
$$;
create view family_private.secret as
  select true as only_row, family_private.secret_moved() as hash;

-- What stays of a deleted tree: enough to tell whoever has its code that it is gone, and
-- never to give its id to another family.
create table family_private.deleted_families (
  tree_id text primary key,
  recovery_hash bytea not null,
  deleted_at timestamptz not null default now()
);
-- These three held one row, for the only family. Now each row says whose it is.
alter table family_private.story  add column tree_id text not null default 'famiglia-principale' references public.trees (id);
alter table family_private.places add column tree_id text not null default 'famiglia-principale' references public.trees (id);
alter table family_private.video  add column tree_id text not null default 'famiglia-principale' references public.trees (id);
alter table family_private.story  alter column tree_id drop default, drop column only_row, add primary key (tree_id);
alter table family_private.places alter column tree_id drop default, drop column only_row, add primary key (tree_id);
alter table family_private.video  alter column tree_id drop default, drop column only_row, add primary key (tree_id);

create index history_tree on family_private.history (tree_id, n);
create index news_tree on family_private.news (tree_id, n);
create index voices_tree on family_private.voices (tree_id);

-- Closed twice: no grants, and row level security without policies. The functions
-- below belong to the owner of the tables, so they still read them.
revoke all on all tables in schema family_private from public, anon, authenticated;
alter table family_private.plans    enable row level security;
alter table family_private.families enable row level security;
alter table family_private.invites  enable row level security;
alter table family_private.deleted_families enable row level security;
alter table family_private.story    enable row level security;
alter table family_private.places   enable row level security;
alter table family_private.video    enable row level security;
alter table family_private.voices   enable row level security;
alter table family_private.history  enable row level security;
alter table family_private.news     enable row level security;

-- ── Private functions ───────────────────────────────────────────
-- A tree that does not exist takes the same steps and time as a wrong password.
create function family_private.check_password(p_id text, p_password text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_hash text;
  v_known boolean;
  v_same boolean;
begin
  select f.hash into v_hash from family_private.families f where f.tree_id = p_id;
  v_known := found;
  v_hash := coalesce(v_hash, '$2a$10$abcdefghijklmnopqrstuu');
  v_same := extensions.crypt(coalesce(p_password, ''), v_hash) = v_hash;
  if v_known and v_same and p_password <> '' then
    return;
  end if;
  perform pg_catalog.pg_sleep(1);  -- slows down guessing
  raise exception 'wrong_password' using errcode = '28P01';
end
$$;

-- Does this code belong to a tree that was deleted?
create function family_private.is_deleted(p_id text, p_recovery text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select from family_private.deleted_families d where d.tree_id = p_id
    and d.recovery_hash = pg_catalog.sha256(pg_catalog.convert_to(p_recovery, 'UTF8')));
$$;

create function family_private.check_recovery(p_id text, p_recovery text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if exists (select from family_private.families f where f.tree_id = p_id
      and f.recovery_hash = pg_catalog.sha256(pg_catalog.convert_to(p_recovery, 'UTF8'))) then
    return;
  end if;
  if family_private.is_deleted(p_id, p_recovery) then
    raise exception 'tree_deleted' using errcode = '22023';
  end if;
  perform pg_catalog.pg_sleep(1);
  raise exception 'wrong_recovery' using errcode = '28P01';
end
$$;

-- bcrypt ignores what comes after 72 bytes, so a longer password is refused.
create function family_private.password_hash(p_password text)
returns text
language plpgsql security definer set search_path = ''
as $$
begin
  if p_password is null or pg_catalog.char_length(p_password) < 10
     or pg_catalog.octet_length(p_password) > 72 then
    raise exception 'invalid_password' using errcode = '22023';
  end if;
  return extensions.crypt(p_password, extensions.gen_salt('bf', 10));
end
$$;

-- Refuses control characters, line separators, marks that turn the text around or
-- cannot be seen, and a name made only of blanks. The two joiners (U+200C, U+200D)
-- cannot be seen either, but Persian names and joined emoji need them: they count
-- as blanks.
create function family_private.family_name(p_name text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_name text := pg_catalog.btrim(p_name);
begin
  if v_name is null or pg_catalog.char_length(v_name) not between 1 and 60
     or v_name ~ '[\u0001-\u001f\u007f-\u009f\u061c\u200b\u200e\u200f\u2028-\u202e\u2060-\u206f\ufeff]'
     or v_name !~ '[^ \u00a0\u00ad\u034f\u115f\u1160\u1680\u17b4\u17b5\u180b-\u180f\u2000-\u200a\u200c\u200d\u202f\u205f\u2800\u3000\u3164\ufe00-\ufe0f\uffa0\U000e0000-\U000e0fff]' then
    raise exception 'invalid_family' using errcode = '22023';
  end if;
  return v_name;
end
$$;

create function family_private.check_tree(p_data jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if pg_catalog.jsonb_typeof(p_data->'persons') is distinct from 'object'
     or pg_catalog.jsonb_typeof(p_data->'unions') is distinct from 'array'
     or p_data->'persons' = '{}'::jsonb then
    raise exception 'invalid_tree' using errcode = '22023';
  end if;
end
$$;

-- Is it over the limit? Its text counts, and so does the room it takes: a list of digits
-- takes four times its text. Ordinary trees stay below one and a third.
create function family_private.too_big(p_data jsonb, p_max bigint)
returns boolean
language sql immutable security definer set search_path = ''
as $$
  select pg_catalog.octet_length(p_data::text) > p_max or pg_catalog.pg_column_size(p_data) > p_max * 1.5
$$;

-- The same changes as in 001, but never more than about 100 KB for one save: after the first
-- ones that fit, {"k": "more", "n": how many are not listed}. The page as it was before 002
-- ignores that last one. The shortest change is 24 bytes, so 5000 are enough to fill the room.
create or replace function family_private.tree_changes(p_old jsonb, p_new jsonb)
returns jsonb
language sql immutable set search_path = ''
as $$
  with pair as (
    select coalesce(n.key, o.key) as id, o.value as was, n.value as now
      from pg_catalog.jsonb_each(p_old->'persons') o
      full join pg_catalog.jsonb_each(p_new->'persons') n on n.key = o.key
  ), event as materialized (
    select id, 'new' as k, null::text as name from pair where was is null
    union all select id, 'gone', was->>'name' from pair where now is null
    union all select p.id, f.k, null from pair p
      cross join (values ('name'),('birth'),('death'),('note'),('photo')) f(k)
      where p.was is not null and p.now is not null
        and p.now->f.k is not null and p.now->f.k is distinct from p.was->f.k
    union all select id, 'mem', null from pair
      where pg_catalog.jsonb_array_length(coalesce(now->'mem','[]'::jsonb))
          > pg_catalog.jsonb_array_length(coalesce(was->'mem','[]'::jsonb))
  ), first as (
    select pg_catalog.row_number() over () as i, pg_catalog.jsonb_strip_nulls(
             pg_catalog.jsonb_build_object('k', k, 'id', id, 'name', name)) as e
      from event limit 5000
  ), sized as (
    select i, e, sum(pg_catalog.octet_length(e::text) + 2) over (order by i) as bytes from first
  ), fits as (
    select count(*) as n, coalesce(pg_catalog.jsonb_agg(e order by i), '[]'::jsonb) as list
      from sized where bytes <= 100000
  ), total as (select count(*) as n from event)
  select case when t.n = 0 then null
              when t.n = f.n then f.list
              else f.list || pg_catalog.jsonb_build_object('k', 'more', 'n', t.n - f.n) end
    from fits f, total t
$$;

-- May this family see what belongs to a feature? Also after its plan has expired.
create function family_private.can_see(p_id text, p_feature text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select from family_private.families f join family_private.plans p on p.id = f.plan
    where f.tree_id = p_id and (p_feature = any (f.features) or p_feature = any (p.features)))
$$;

-- May it add more? Not after the plan has expired.
create function family_private.can_add(p_id text, p_feature text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select from family_private.families f join family_private.plans p on p.id = f.plan
    where f.tree_id = p_id and (p_feature = any (f.features)
      or p_feature = any (p.features) and (f.plan_until is null or f.plan_until > pg_catalog.now())))
$$;

-- After the plan has expired the basic limits apply, except for the number of
-- versions: lowering it would delete copies.
create function family_private.limits(p_id text)
returns family_private.plans
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_plan family_private.plans;
  v_versions integer;
  v_expired boolean;
begin
  select p.* into v_plan from family_private.families f
    join family_private.plans p on p.id = f.plan where f.tree_id = p_id;
  if not found then  -- never an empty row, which would mean no limits
    raise exception 'unknown_tree' using errcode = '22023';
  end if;
  select coalesce(f.plan_until <= pg_catalog.now(), false) into v_expired
    from family_private.families f where f.tree_id = p_id;
  if v_expired then
    v_versions := v_plan.max_versions;
    select p.* into strict v_plan from family_private.plans p where p.id = 'base';
    v_plan.max_versions := v_versions;
  end if;
  return v_plan;
end
$$;

-- Returns the link to send. Only the hash of its code is kept, so it cannot be read again.
create function family_private.new_invite(p_note text, p_site text default 'https://teocara.github.io/Family-tree/')
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_code text := pg_catalog.encode(extensions.gen_random_bytes(16), 'hex');
begin
  if coalesce(pg_catalog.btrim(p_note), '') = '' or coalesce(p_site, '') = '' then
    raise exception 'an invite needs a note and the address of the site' using errcode = '22023';
  end if;
  insert into family_private.invites (hash, note, expires_at)
    values (pg_catalog.sha256(pg_catalog.convert_to(v_code, 'UTF8')), p_note, pg_catalog.now() + interval '30 days');
  return p_site || '?invito=' || v_code;
end
$$;

create function family_private.set_plan(p_id text, p_plan text, p_until timestamptz default null)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select from family_private.plans p where p.id = p_plan) then
    raise exception 'unknown_plan' using errcode = '22023';
  end if;
  update family_private.families set plan = p_plan, plan_until = p_until where tree_id = p_id;
  if not found then
    raise exception 'unknown_tree' using errcode = '22023';
  end if;
end
$$;

-- ── Functions of the page, same names and arguments as before ───
create or replace function public.get_tree(p_id text, p_password text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  perform family_private.check_password(p_id, p_password);
  return (
    select pg_catalog.jsonb_build_object('data', t.data, 'updated_at', t.updated_at, 'name', f.name,
             'features', has.see, 'adds', has.add,
             'max_tree_bytes', (family_private.limits(p_id)).max_tree_bytes,
             'story', case when family_private.can_see(p_id, 'story') then
               (select s.html from family_private.story s where s.tree_id = p_id) end,
             'places', case when family_private.can_see(p_id, 'places') then
               (select l.list from family_private.places l where l.tree_id = p_id) end,
             'news_at', (select max(w.at) from family_private.news w where w.tree_id = p_id))
      from public.trees t
      join family_private.families f on f.tree_id = t.id
      join family_private.plans p on p.id = f.plan
      cross join lateral (
        select coalesce(pg_catalog.jsonb_agg(x.id order by x.id) filter (where family_private.can_see(p_id, x.id)), '[]'::jsonb) as see,
               coalesce(pg_catalog.jsonb_agg(x.id order by x.id) filter (where family_private.can_add(p_id, x.id)), '[]'::jsonb) as add
          from (select distinct u.id from pg_catalog.unnest(p.features || f.features) u(id)) x) has
     where t.id = p_id);
end
$$;

create or replace function public.get_tree_version(p_id text, p_password text)
returns timestamptz
language plpgsql security definer set search_path = ''
as $$
begin
  perform family_private.check_password(p_id, p_password);
  return (select t.updated_at from public.trees t where t.id = p_id);
end
$$;

create or replace function public.get_video(p_id text, p_password text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  perform family_private.check_password(p_id, p_password);
  return (select pg_catalog.jsonb_build_object('file', v.file, 'key', v.key)
            from family_private.video v
           where v.tree_id = p_id and family_private.can_see(p_id, 'video'));
end
$$;

create or replace function public.get_news(p_id text, p_password text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  perform family_private.check_password(p_id, p_password);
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
  perform family_private.check_password(p_id, p_password);
  if not family_private.can_add(p_id, 'voice') then
    raise exception 'not_in_plan' using errcode = '22023';
  end if;
  if p_mime is null or p_mime !~ '^audio/[a-z0-9.+-]{1,40}$' or p_audio is null
     or pg_catalog.length(p_audio) not between 100 and 11000000 then
    raise exception 'invalid_voice' using errcode = '22023';
  end if;
  v_audio := pg_catalog.decode(p_audio, 'base64');
  -- one recording at a time, and never into a family being deleted
  perform from family_private.families f where f.tree_id = p_id for update;
  if not found then
    raise exception 'unknown_tree' using errcode = '22023';
  end if;
  if (select coalesce(sum(pg_catalog.octet_length(v.audio)), 0) from family_private.voices v where v.tree_id = p_id)
     + pg_catalog.octet_length(v_audio) > (family_private.limits(p_id)).max_voice_bytes then
    raise exception 'voices_full' using errcode = '53100';
  end if;
  insert into family_private.voices (tree_id, mime, audio) values (p_id, p_mime, v_audio) returning id into v_id;
  return v_id;
end
$$;

create or replace function public.get_voice(p_id text, p_password text, p_voice text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  perform family_private.check_password(p_id, p_password);
  return (select pg_catalog.jsonb_build_object('mime', v.mime, 'audio',
                 pg_catalog.translate(pg_catalog.encode(v.audio, 'base64'), E'\n', ''))
            from family_private.voices v
           where v.tree_id = p_id and v.id::text = p_voice and family_private.can_see(p_id, 'voice'));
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
  v_limits family_private.plans;
begin
  perform family_private.check_password(p_id, p_password);
  perform family_private.check_tree(p_data);
  select t.data into v_old from public.trees t where t.id = p_id for update;
  if not found then
    raise exception 'unknown_tree' using errcode = '22023';
  end if;
  v_limits := family_private.limits(p_id);
  -- a tree already over the limit can still be corrected and made lighter
  if family_private.too_big(p_data, v_limits.max_tree_bytes)
     and family_private.too_big(p_data, pg_catalog.octet_length(v_old::text)) then
    raise exception 'tree_too_big' using errcode = '22023';
  end if;
  insert into family_private.history (tree_id, updated_at, data)
    select t.id, t.updated_at, t.data from public.trees t
     where t.id = p_id and t.data is distinct from p_data;
  if v_limits.max_versions is not null then
    delete from family_private.history h where h.tree_id = p_id and h.n <=
      (select k.n from family_private.history k where k.tree_id = p_id
        order by k.n desc offset v_limits.max_versions limit 1);
  end if;
  update public.trees
     set data = p_data, updated_at = pg_catalog.clock_timestamp()
   where id = p_id
  returning updated_at into v_saved;
  begin  -- a problem here must never stop a save
    v_events := family_private.tree_changes(v_old, p_data);
    if v_events is not null then
      insert into family_private.news (tree_id, at, events) values (p_id, v_saved, v_events);
      delete from family_private.news w where w.tree_id = p_id and w.n <=
        (select k.n from family_private.news k where k.tree_id = p_id order by k.n desc offset 300 limit 1);
    end if;
  exception when others then
    raise warning 'news not recorded: %', sqlerrm;
  end;
  return v_saved;
end
$$;

-- ── New functions of the page ───────────────────────────────────
create function public.check_invite(p_invite text)
returns text
language plpgsql security definer set search_path = ''
as $$
begin
  return coalesce((
    select case when i.used_at is not null then 'used'
                when i.expires_at <= pg_catalog.now() then 'expired'
                else 'ok' end
      from family_private.invites i
     where i.hash = pg_catalog.sha256(pg_catalog.convert_to(p_invite, 'UTF8'))), 'unknown');
end
$$;

-- The recovery code is made in the page, so the same request sent again after a
-- lost answer returns the same tree instead of being refused.
create function public.create_family(p_invite text, p_name text, p_password text, p_recovery text, p_data jsonb, p_notice text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_invite family_private.invites;
  v_recovery bytea := pg_catalog.sha256(pg_catalog.convert_to(p_recovery, 'UTF8'));
  v_name text;
  v_hash text;
  v_id text;
begin
  select i.* into v_invite from family_private.invites i
   where i.hash = pg_catalog.sha256(pg_catalog.convert_to(p_invite, 'UTF8')) for update;
  if not found then
    raise exception 'invite_invalid' using errcode = '22023';
  end if;
  if v_invite.used_at is not null then
    select f.tree_id, f.hash into v_id, v_hash from family_private.families f
     where f.tree_id = v_invite.tree_id and f.recovery_hash = v_recovery;
    if found and extensions.crypt(p_password, v_hash) = v_hash then
      return v_id;
    end if;
    raise exception 'invite_invalid' using errcode = '22023';
  end if;
  if v_invite.expires_at <= pg_catalog.now() then
    raise exception 'invite_invalid' using errcode = '22023';
  end if;

  v_name := family_private.family_name(p_name);
  if p_recovery is null or p_recovery !~ '^[A-HJ-NP-Z2-9]{20}$'
     or p_notice is null or pg_catalog.char_length(p_notice) not between 1 and 40 then
    raise exception 'invalid_family' using errcode = '22023';
  end if;
  perform family_private.check_tree(p_data);
  if family_private.too_big(p_data, (select p.max_tree_bytes from family_private.plans p where p.id = 'base')) then
    raise exception 'tree_too_big' using errcode = '22023';
  end if;
  v_hash := family_private.password_hash(p_password);

  loop
    v_id := 'f-' || pg_catalog.encode(extensions.gen_random_bytes(8), 'hex');
    exit when not exists (select from family_private.deleted_families d where d.tree_id = v_id);
  end loop;
  insert into public.trees (id, data, updated_at) values (v_id, p_data, pg_catalog.clock_timestamp());
  insert into family_private.families (tree_id, name, hash, recovery_hash, notice_version)
    values (v_id, v_name, v_hash, v_recovery, p_notice);
  update family_private.invites set used_at = pg_catalog.now(), tree_id = v_id where hash = v_invite.hash;
  return v_id;
end
$$;

-- These three ask for the recovery code, not the password.
create function public.reset_password(p_id text, p_recovery text, p_password text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  perform family_private.check_recovery(p_id, p_recovery);
  update family_private.families set hash = family_private.password_hash(p_password) where tree_id = p_id;
  if not found then  -- deleted while this call waited
    raise exception 'tree_deleted' using errcode = '22023';
  end if;
  return true;
end
$$;

create function public.rename_family(p_id text, p_recovery text, p_name text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_name text;
begin
  perform family_private.check_recovery(p_id, p_recovery);
  v_name := family_private.family_name(p_name);
  update family_private.families set name = v_name where tree_id = p_id;
  if not found then
    raise exception 'tree_deleted' using errcode = '22023';
  end if;
  return v_name;
end
$$;

-- Sent again after a lost answer, it says yes again.
create function public.delete_family(p_id text, p_recovery text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  if p_id = 'famiglia-principale' then
    raise exception 'protected_tree' using errcode = '22023';
  end if;
  if family_private.is_deleted(p_id, p_recovery) then
    return true;
  end if;
  perform family_private.check_recovery(p_id, p_recovery);
  -- first stop whoever is saving, or a version could stay behind
  perform from public.trees t where t.id = p_id for update;
  perform from family_private.families f where f.tree_id = p_id for update;
  if exists (select from storage.objects o where pg_catalog.starts_with(o.name, p_id || '/')) then
    raise exception 'has_films' using errcode = '22023';
  end if;
  delete from family_private.history where tree_id = p_id;
  delete from family_private.news where tree_id = p_id;
  delete from family_private.voices where tree_id = p_id;
  delete from family_private.story where tree_id = p_id;
  delete from family_private.places where tree_id = p_id;
  delete from family_private.video where tree_id = p_id;
  delete from family_private.families where tree_id = p_id;
  update family_private.invites set note = '' where tree_id = p_id;
  insert into family_private.deleted_families (tree_id, recovery_hash)
    values (p_id, pg_catalog.sha256(pg_catalog.convert_to(p_recovery, 'UTF8')))
    on conflict do nothing;  -- two calls at the same moment
  delete from public.trees where id = p_id;  -- the invite stays, used, without its note
  return true;
end
$$;

-- For the "film" function: may this family watch and add films, and how much fits?
create function public.film_access(p_id text, p_password text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  perform family_private.check_password(p_id, p_password);
  return pg_catalog.jsonb_build_object('see', family_private.can_see(p_id, 'film'),
    'add', family_private.can_add(p_id, 'film'),
    'max_bytes', (family_private.limits(p_id)).max_film_bytes);
end
$$;

-- ── Who may call what ───────────────────────────────────────────
-- New functions are open to everyone until this is taken away.
revoke all on all functions in schema family_private from public, anon, authenticated;
revoke all on function public.save_tree(text, text, jsonb), public.get_tree(text, text),
  public.get_tree_version(text, text), public.get_video(text, text),
  public.get_news(text, text), public.save_voice(text, text, text, text),
  public.get_voice(text, text, text), public.film_access(text, text),
  public.check_invite(text), public.create_family(text, text, text, text, jsonb, text),
  public.reset_password(text, text, text), public.rename_family(text, text, text),
  public.delete_family(text, text) from public, anon, authenticated;
grant execute on function public.save_tree(text, text, jsonb), public.get_tree(text, text),
  public.get_tree_version(text, text), public.get_video(text, text),
  public.get_news(text, text), public.save_voice(text, text, text, text),
  public.get_voice(text, text, text), public.film_access(text, text),
  public.check_invite(text), public.create_family(text, text, text, text, jsonb, text),
  public.reset_password(text, text, text), public.rename_family(text, text, text),
  public.delete_family(text, text) to anon, authenticated;
grant execute on function public.film_access(text, text) to service_role;  -- the "film" function
revoke all on public.trees from public, anon, authenticated;

commit;
notify pgrst, 'reload schema';
