// A throwaway Postgres for the tests, laid out like the real project: same
// roles, same default grants, and the migrations run by a `postgres` that is
// not a superuser. It starts from the family tree as it is before 002.
// Nothing here ever connects to a real database.
import { execFileSync, spawn } from 'node:child_process';
import { chownSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import pg from 'pg';
import { sampleNews, samplePlaces, sampleStory, sampleTree } from './fixtures.mjs';

export const HOME = 'famiglia-principale';
export const HOME_PASSWORD = 'parola-di-prova';
export const migration = name => readFileSync(new URL(`../supabase/migrations/${name}.sql`, import.meta.url), 'utf8');
// 001 as the owner runs it: with a password in place of the placeholder
export function firstMigration(password = HOME_PASSWORD) {
  const parts = migration('001_one_family').split("'CHANGE-ME'");
  if (parts.length !== 2) throw new Error('001 must have one placeholder for the password');
  return parts.join(`'${password}'`);
}

const ROLES = `
  create role postgres login createdb createrole replication bypassrls;
  create role anon nologin noinherit;
  create role authenticated nologin noinherit;
  create role service_role nologin noinherit bypassrls;
  create role authenticator login noinherit;
  create role supabase_storage_admin nologin noinherit;
  grant anon, authenticated, service_role to authenticator, postgres;
  alter database postgres owner to postgres;
  create schema extensions authorization postgres;
  grant usage on schema public, extensions to anon, authenticated, service_role;
  alter default privileges for role postgres in schema public
    grant all on tables to anon, authenticated, service_role;
  alter default privileges for role postgres in schema public
    grant all on sequences to anon, authenticated, service_role;
  alter default privileges for role postgres in schema public
    grant all on functions to anon, authenticated, service_role;

  create schema storage authorization supabase_storage_admin;
  create table storage.buckets (
    id text primary key, name text not null, public boolean default false,
    file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (
    id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets, name text, metadata jsonb);
  alter table storage.buckets owner to supabase_storage_admin;
  alter table storage.objects owner to supabase_storage_admin;
  alter table storage.buckets enable row level security;
  alter table storage.objects enable row level security;
  grant usage on schema storage to postgres, anon, authenticated, service_role;
  grant all on all tables in schema storage to postgres, anon, authenticated, service_role;`;

const TREES = `
  create table public.trees (id text primary key, data jsonb not null, updated_at timestamptz default now());
  alter table public.trees enable row level security;`;

// the HTTP status PostgREST gives to an error raised by the database
const STATUS = [
  [/^42501$/, 401], [/^28/, 403], [/^0[LP]/, 403], [/^(23503|23505)$/, 409], [/^25006$/, 405], [/^(42883|42P01)$/, 404],
  [/^P0001$/, 400], [/^(53400|42P17)$/, 500], [/^(08|53)/, 503], [/^(09|25|2D|38|39|3B|40|54|55|57|58|F0|HV|P0|XX)/, 500],
];
const errorReply = e => ({
  status: STATUS.find(([code]) => code.test(e.code))?.[1] ?? 400,
  body: { code: e.code, details: e.detail ?? null, hint: e.hint ?? null, message: e.message },
});

function postgresPrograms() {
  if (process.env.PG_BIN) return process.env.PG_BIN;
  const base = '/usr/lib/postgresql';
  const newest = existsSync(base) && readdirSync(base).sort((a, b) => b - a).find(v => existsSync(join(base, v, 'bin/initdb')));
  if (!newest) throw new Error('Postgres is not installed: set PG_BIN to the folder with initdb');
  return join(base, newest, 'bin');
}

// `migrated: false` stops before 002, to test the migration itself; `empty: true` stops before 001
export async function startDb({ migrated = true, empty = false } = {}) {
  const bin = postgresPrograms(), dir = mkdtempSync(join(tmpdir(), 'ft-db-')), data = join(dir, 'data');
  const as = { cwd: dir, env: { PATH: process.env.PATH, LC_ALL: 'C' } };
  let server, log = '';
  const pools = [];
  const killNow = () => { server?.kill('SIGQUIT'); rmSync(dir, { recursive: true, force: true }); };

  async function stop() {
    await Promise.all(pools.map(p => p.end()));
    if (server && server.exitCode === null && server.signalCode === null) {
      const gone = new Promise(ok => server.once('exit', ok));
      server.kill('SIGINT');
      await gone;
    }
    process.off('exit', killNow);
    rmSync(dir, { recursive: true, force: true });
  }

  try {
    if (process.getuid() === 0) {   // Postgres refuses to run as root
      const id = flag => +execFileSync('id', [flag, 'postgres']);
      Object.assign(as, { uid: id('-u'), gid: id('-g') });
      chownSync(dir, as.uid, as.gid);
    }
    execFileSync(join(bin, 'initdb'), ['-D', data, '-U', 'supabase_admin', '-A', 'trust', '-E', 'UTF8', '--no-locale', '--no-sync'], { ...as, stdio: 'pipe' });
    // only a socket inside the private folder: no network port
    server = spawn(join(bin, 'postgres'), ['-D', data, '-k', dir, '-c', 'listen_addresses=', '-c', 'fsync=off'], { ...as, stdio: ['ignore', 'ignore', 'pipe'] });
    server.stderr.on('data', d => { log = (log + d).slice(-5000); });
    process.on('exit', killNow);

    const pool = (user, max) => {
      const p = new pg.Pool({ host: dir, user, database: 'postgres', max });
      p.on('error', () => {});   // an idle connection closed by stop()
      pools.push(p);
      return p;
    };
    const admin = pool('supabase_admin', 1);
    for (let left = 100; ; left--) {
      try { await admin.query('select 1'); break; } catch (e) {
        if (!left || server.exitCode !== null) throw new Error(`Postgres did not start: ${e.message}\n${log}`);
        await wait(100);
      }
    }
    await admin.query(ROLES);

    const owner = pool('postgres', 5), web = pool('authenticator', 10);
    // as the owner of the database, like the SQL editor: rows of the (last) query
    async function sql(text, params) {
      const c = await owner.connect();
      let failed;
      try {
        const r = await c.query(text, params);
        return (Array.isArray(r) ? r.at(-1) : r).rows;
      } catch (e) { failed = e; throw e; } finally { c.release(failed); }
    }

    // the same, one statement at a time on one connection, going on after an error like psql
    async function each(text) {
      const c = await owner.connect();
      let first;
      try {
        for (const part of text.replace(/--.*$/gm, '').match(/(?:\$\$[\s\S]*?\$\$|[^;])+;/g))
          await c.query(part).catch(e => { first ??= e; });
      } finally { c.release(); }
      if (first) throw first;
    }

    // as the website: one transaction as `anon`, arguments matched by name
    async function rpc(name, args = {}) {
      const c = await web.connect();
      try {
        await c.query("begin; set local role anon; set local statement_timeout = '3s'");   // Supabase's limit for anon
        const { rows } = await c.query(
          `select coalesce(p.proargnames, '{}') as names,
                  array(select format_type(t, null) from unnest(p.proargtypes) with ordinality u(t, i) order by i) as types,
                  p.pronargdefaults as defaults
             from pg_proc p where p.proname = $1 and p.pronamespace = 'public'::regnamespace`, [name]);
        const given = Object.keys(args);
        const fn = rows.find(f => given.every(a => f.names.includes(a))
          && f.names.slice(0, f.types.length - f.defaults).every(a => given.includes(a)));
        if (!fn) {
          await c.query('rollback');
          return { status: 404, body: { code: 'PGRST202', details: null, hint: null,
            message: `Could not find the function public.${name}(${given.sort().join(', ')}) in the schema cache` } };
        }
        const columns = given.map(a => `${pg.escapeIdentifier(a)} ${fn.types[fn.names.indexOf(a)]}`).join(', ');
        const call = `public.${pg.escapeIdentifier(name)}(${given.map(a => `${pg.escapeIdentifier(a)} := a.${pg.escapeIdentifier(a)}`).join(', ')})`;
        const r = given.length
          ? await c.query(`select to_json(${call}) as body from json_to_record($1::json) as a(${columns})`, [JSON.stringify(args)])
          : await c.query(`select to_json(${call}) as body`);
        await c.query('commit');
        return { status: 200, body: r.rows[0].body };
      } catch (e) {
        if (!e.code) throw e;
        await c.query('rollback');
        return errorReply(e);
      } finally { c.release(); }
    }

    await sql(TREES);
    await sql('insert into public.trees (id, data) values ($1, $2)', [HOME, sampleTree()]);
    if (empty) return { rpc, sql, each, stop, admin: text => admin.query(text) };
    await sql(firstMigration());
    await sql('insert into family_private.story (html) values ($1)', [sampleStory()]);
    await sql('insert into family_private.places (list) values ($1)', [JSON.stringify(samplePlaces())]);
    await sql(`insert into family_private.video (file, key) values ('video-di-prova.bin', 'chiave-di-prova')`);
    await sql(`insert into family_private.voices (tree_id, mime, audio) values ($1, 'audio/mp4', $2)`, [HOME, Buffer.alloc(200, 7)]);
    await sql('insert into family_private.history (tree_id, updated_at, data) values ($1, now(), $2)', [HOME, sampleTree()]);
    for (const { at, events } of sampleNews().reverse())
      await sql('insert into family_private.news (tree_id, at, events) values ($1, $2, $3)', [HOME, at, JSON.stringify(events)]);
    if (migrated) await sql(migration('002_many_families'));
    return { rpc, sql, each, stop, admin: text => admin.query(text) };   // admin: to arrange what the owner cannot
  } catch (e) {
    await stop();
    throw e;
  }
}
