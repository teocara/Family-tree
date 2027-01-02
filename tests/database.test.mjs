// The rules that keep families apart live in the database: these tests call it
// the way the website does, and look at the tables as their owner.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { firstMigration, HOME, HOME_PASSWORD, migration, startDb } from './db.mjs';
import { samplePlaces, sampleStory, sampleTree } from './fixtures.mjs';

const A = { p_name: 'Provetti', p_password: 'mulino-di-prova', p_recovery: 'AAAABBBBCCCCDDDDEEEE' };
const B = { p_name: 'D\'Esempio <b>', p_password: 'bottega-di-prova', p_recovery: 'ZZZZYYYYXXXXWWWW9999' };
const AUDIO = Buffer.alloc(300, 1).toString('base64');
const LIMIT = 3145728;
const TABLES = ['plans', 'families', 'invites', 'deleted_families', 'story', 'places', 'video', 'voices', 'history', 'news'];

let db;
before(async () => { db = await startDb(); });
after(async () => { await db?.stop(); });

const one = async (text, params) => Object.values((await db.sql(text, params))[0])[0];
const invite = async () => new URL(await one(`select family_private.new_invite('prova')`)).searchParams.get('invito');
const create = (p_invite, family, more) => db.rpc('create_family', { p_invite, p_data: sampleTree(), p_notice: '2027-01', ...family, ...more });
async function ok(name, args) {
  const r = await db.rpc(name, args);
  assert.equal(r.status, 200, `${name}: ${JSON.stringify(r.body)}`);
  return r.body;
}
async function refused(message, name, args) {
  const r = await db.rpc(name, args);
  assert.ok(r.status >= 400, `${name} was not refused`);
  assert.equal(r.body.message, message, name);
  return r;
}
async function family(who) {
  const r = await create(await invite(), who);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return { ...who, id: r.body, key: { p_id: r.body, p_password: who.p_password } };
}
const home = { p_id: HOME, p_password: HOME_PASSWORD };
// everything stored about one tree
const stored = id => one(`select jsonb_build_object(
  'tree', (select to_jsonb(t) from public.trees t where id = $1),
  'family', (select to_jsonb(f) from family_private.families f where tree_id = $1),
  'history', (select jsonb_agg(h order by n) from family_private.history h where tree_id = $1),
  'news', (select jsonb_agg(w order by n) from family_private.news w where tree_id = $1),
  'story', (select to_jsonb(s) from family_private.story s where tree_id = $1),
  'places', (select to_jsonb(p) from family_private.places p where tree_id = $1),
  'video', (select to_jsonb(v) from family_private.video v where tree_id = $1),
  'voices', (select jsonb_agg(v order by id) from family_private.voices v where tree_id = $1))`, [id]);
// a tree whose text, as the database writes it, is exactly this long
async function treeOf(bytes) {
  const tree = sampleTree();
  tree.pad = '';
  const empty = await one('select octet_length($1::jsonb::text)', [tree]);
  return { ...tree, pad: 'x'.repeat(bytes - empty) };
}

test('the first family keeps its password and all it had', async () => {
  const tree = await ok('get_tree', home);
  assert.deepEqual(tree.data, sampleTree());
  assert.equal(tree.story, sampleStory());
  assert.deepEqual(tree.places, samplePlaces());
  assert.equal(tree.name, 'Caramaschi');
  assert.deepEqual(tree.features, ['film', 'places', 'story', 'video', 'voice']);
  assert.deepEqual(tree.adds, tree.features);
  assert.equal(tree.max_tree_bytes, null);
  assert.ok(tree.news_at);
  assert.deepEqual(await ok('get_video', home), { file: 'video-di-prova.bin', key: 'chiave-di-prova' });
  assert.equal((await ok('get_news', home)).news.length, 2);
  const voice = await ok('save_voice', { ...home, p_mime: 'audio/mp4', p_audio: AUDIO });
  assert.deepEqual(await ok('get_voice', { ...home, p_voice: voice }), { mime: 'audio/mp4', audio: AUDIO });
  assert.deepEqual(await ok('film_access', home), { see: true, add: true, max_bytes: 900000000 });
  const saved = await ok('save_tree', { ...home, p_data: { ...sampleTree(), nextP: 16 } });
  assert.equal(await ok('get_tree_version', home), saved);
  assert.equal(await one(`select to_regprocedure('family_private.check_password(text)') is null`), true);
});

test('running 002 twice changes nothing', async () => {
  const before = await stored(HOME);
  await assert.rejects(db.sql(migration('002_many_families')));
  assert.deepEqual(await stored(HOME), before);
  await ok('get_tree', home);
});

// Everything 001 makes or could change
const madeBy001 = async d => JSON.stringify([
  await d.sql(`select nspname from pg_namespace where nspname !~ '^pg_(temp|toast)' order by 1`),
  await d.sql(`select c.oid::regclass::text as name, c.relacl::text from pg_class c where relnamespace::regnamespace::text in ('public', 'family_private') order by 1`),
  await d.sql(`select oid::regprocedure::text as name, prosrc, proacl::text from pg_proc where pronamespace::regnamespace::text in ('public', 'family_private') order by 1`),
  await d.sql('select extname from pg_extension order by 1'), await d.sql('select * from storage.buckets'), await d.sql('select * from public.trees')]);
// the two ways an editor may send a file: whole, or one statement after another even after an error
const WAYS = {
  'in one go': (d, text) => d.sql(text),
  'statement by statement': (d, text) => d.each(text),
};
for (const [way, run] of Object.entries(WAYS)) {
  test(`001 with its placeholder changes nothing (${way})`, async () => {
    const fresh = await startDb({ empty: true });
    try {
      const before = await madeBy001(fresh);
      for (const text of [migration('001_one_family'), migration('001_one_family').replaceAll('CHANGE-ME', ' ')])
        await assert.rejects(run(fresh, text), /refused: first put the real password/);
      assert.equal(await madeBy001(fresh), before);
      await run(fresh, migration('001_one_family').replaceAll('CHANGE-ME', HOME_PASSWORD));   // also where it is only mentioned
      await ok001(fresh);
    } finally { await fresh.stop(); }
  });
  test(`001 again before 002 leaves the password as it is (${way})`, async () => {
    const old = await startDb({ migrated: false });
    try {
      const before = await madeBy001(old), hash = await old.sql('select hash from family_private.secret');
      await assert.rejects(run(old, migration('001_one_family')), /refused: first put the real password/);
      await assert.rejects(run(old, firstMigration('un-altra-di-prova')), /refused: this database already has a password/);
      assert.equal(await madeBy001(old), before);
      assert.deepEqual(await old.sql('select hash from family_private.secret'), hash);
      await ok001(old);
      await old.sql(migration('002_many_families'));
      await ok001(old);
    } finally { await old.stop(); }
  });
}
async function ok001(d) {
  const open = async p_password => (await d.rpc('get_tree', { p_id: HOME, p_password })).status;
  assert.deepEqual([await open(HOME_PASSWORD), await open('CHANGE-ME'), await open('un-altra-di-prova')], [200, 403, 403]);
}

test('the placeholder in the command for the first password is refused', async () => {
  const line = migration('002_many_families').match(/family_private\.password_hash\('[^']*'\)/)[0];
  await assert.rejects(db.sql('select ' + line), /invalid_password/);
});

// 001 as it is now, and the copy that may still be saved in the SQL editor
const OLD_001 = {
  'today\'s 001': () => migration('001_one_family'),
  // what that copy does first with the password
  'the 001 from before': () => `
    begin;
    create table if not exists family_private.secret (
      only_row boolean primary key default true check (only_row),
      hash text not null
    );
    revoke all on family_private.secret from public, anon, authenticated;
    insert into family_private.secret (hash)
    values (extensions.crypt('CHANGE-ME', extensions.gen_salt('bf', 10)))
    on conflict (only_row) do update set hash = excluded.hash;
    commit;`,
};
for (const [name, text] of Object.entries(OLD_001)) test(`${name} cannot run after 002`, async () => {
  const a = await family(A), b = await family(B);
  const all = async () => [await stored(HOME), await stored(a.id), await stored(b.id),
    await db.sql(`select oid::regprocedure::text, prosrc, proacl::text from pg_proc where pronamespace in ('public'::regnamespace, 'family_private'::regnamespace) order by 1`)];
  const before = await all();
  const script = text();
  assert.match(script, /'CHANGE-ME'/);
  await assert.rejects(db.sql(script.replace("'CHANGE-ME'", `'${HOME_PASSWORD}'`)), name === 'today\'s 001' ? /002/ : /secret/);
  assert.deepEqual(await all(), before);
  assert.equal(await one(`select to_regprocedure('family_private.check_password(text)') is null`), true);
  await refused('wrong_password', 'get_tree', { ...b.key, p_password: HOME_PASSWORD });
  for (const key of [home, a.key, b.key]) await ok('get_tree', key);
});

test('002 waits for a save in progress, and nobody is told their password is wrong', async () => {
  const old = await startDb({ migrated: false });
  const pause = ms => new Promise(r => setTimeout(r, ms));
  try {
    // an old save stopped between checking the password and reaching the tree
    const saving = old.sql(`begin; select family_private.check_password('${HOME_PASSWORD}'); select pg_sleep(0.6);
      select public.save_tree('${HOME}', '${HOME_PASSWORD}', '${JSON.stringify({ ...sampleTree(), nextP: 77 })}'); commit`);
    await pause(200);
    const migrating = old.sql(migration('002_many_families'));
    await pause(200);
    const [, , late] = await Promise.all([saving, migrating, old.rpc('get_tree_version', home)]);
    assert.ok(!JSON.stringify(late.body).includes('wrong_password'), JSON.stringify(late));
    const tree = await old.rpc('get_tree', home);
    assert.equal(tree.body.data.nextP, 77);
  } finally { await old.stop(); }
});

test('a family only opens with its own password', async () => {
  const a = await family(A), b = await family(B);
  const beforeB = await stored(b.id), beforeHome = await stored(HOME);
  const rest = { p_data: sampleTree(), p_mime: 'audio/mp4', p_audio: AUDIO, p_voice: 'x' };
  // every function that checks a password, including ones added later
  const functions = await db.sql(`select proname as name, proargnames as args from pg_proc
    where pronamespace = 'public'::regnamespace and 'p_password' = any(proargnames) and not 'p_recovery' = any(proargnames)`);
  assert.deepEqual(functions.map(f => f.name).sort(), ['film_access', 'get_news', 'get_tree', 'get_tree_version', 'get_video', 'get_voice', 'save_tree', 'save_voice']);
  const tries = [[b.id, A.p_password], [HOME, A.p_password], [a.id, HOME_PASSWORD], [b.id, ''], [b.id, null], [null, A.p_password], ['', A.p_password], ['f-0000000000000000', A.p_password]];
  await Promise.all(functions.flatMap(({ name, args }) => tries.map(async ([p_id, p_password]) => {
    const all = { ...rest, p_id, p_password };
    const r = await refused('wrong_password', name, Object.fromEntries(args.map(x => { assert.ok(x in all, x); return [x, all[x]]; })));
    assert.equal(r.status, 403);
  })));
  assert.deepEqual(await stored(b.id), beforeB);
  assert.deepEqual(await stored(HOME), beforeHome);
  assert.equal((await ok('get_tree', b.key)).name, B.p_name);
});

test('a wrong password and a tree that does not exist look the same', async () => {
  const b = await family(B);
  const times = [], bodies = [];
  for (const p_id of [b.id, 'f-0123456789abcdef']) {
    const from = performance.now();
    bodies.push((await db.rpc('get_tree', { p_id, p_password: 'parola-sbagliata' })).body);
    times.push(performance.now() - from);
  }
  assert.deepEqual(bodies[0], bodies[1]);
  assert.ok(times.every(t => t >= 1000), String(times));
  // the same bcrypt work, without measuring it: the cost is in the hash
  const source = await one(`select prosrc from pg_proc where oid = 'family_private.check_password(text, text)'::regprocedure`);
  const standIn = source.match(/\$2a\$\d\d\$/g);
  assert.equal(standIn?.length, 1);
  await ok('reset_password', { p_id: b.id, p_recovery: B.p_recovery, p_password: B.p_password });
  assert.deepEqual(await db.sql('select distinct left(hash, 7) as cost from family_private.families'), [{ cost: standIn[0] }]);
});

test('a new family gets the basic plan', async () => {
  const a = await family(A);
  assert.match(a.id, /^f-[0-9a-f]{16}$/);
  const tree = await ok('get_tree', a.key);
  assert.deepEqual(tree.data, sampleTree());
  assert.deepEqual([tree.name, tree.features, tree.adds, tree.max_tree_bytes, tree.story, tree.places], [A.p_name, [], [], LIMIT, null, null]);
  assert.equal(await ok('get_video', a.key), null);
  assert.deepEqual(await ok('film_access', a.key), { see: false, add: false, max_bytes: 0 });
  await refused('not_in_plan', 'save_voice', { ...a.key, p_mime: 'audio/mp4', p_audio: AUDIO });
  const row = (await db.sql('select * from family_private.families where tree_id = $1', [a.id]))[0];
  assert.equal(row.notice_version, '2027-01');
  assert.ok(!JSON.stringify(row).includes(A.p_password) && !JSON.stringify(row).includes(A.p_recovery));
});

test('the story, places and video of one family never reach another', async () => {
  const a = await family(A);
  await db.sql(`select family_private.set_plan($1, 'fondatori')`, [a.id]);
  const tree = await ok('get_tree', a.key);
  assert.ok(tree.features.includes('story'));
  assert.deepEqual([tree.story, tree.places], [null, null]);
  assert.equal(await ok('get_video', a.key), null);
  const voice = await one('select id from family_private.voices where tree_id = $1 limit 1', [HOME]);
  assert.equal(await ok('get_voice', { ...a.key, p_voice: voice }), null);
});

test('an invite works once, for 30 days', async () => {
  const code = await invite();
  assert.match(code, /^[0-9a-f]{32}$/);
  assert.equal(await one(`select count(*)::int from family_private.invites i where i::text like '%' || $1 || '%'`, [code]), 0);
  assert.equal(await one(`select expires_at between now() + interval '29 days 23 hours' and now() + interval '30 days' from family_private.invites order by expires_at desc limit 1`), true);
  assert.equal(await ok('check_invite', { p_invite: code }), 'ok');
  assert.equal((await create(code, A)).status, 200);
  assert.equal(await ok('check_invite', { p_invite: code }), 'used');
  const trees = await one('select count(*) from public.trees');
  await refused('invite_invalid', 'create_family', { p_invite: code, ...B, p_data: sampleTree(), p_notice: '2027-01' });

  const old = await invite();
  await db.sql(`update family_private.invites set expires_at = now() where hash = sha256(convert_to($1, 'UTF8'))`, [old]);
  assert.equal(await ok('check_invite', { p_invite: old }), 'expired');
  for (const p_invite of [old, '0'.repeat(32), '', null])
    await refused('invite_invalid', 'create_family', { p_invite, ...A, p_data: sampleTree(), p_notice: '2027-01' });
  for (const p_invite of ['0'.repeat(32), '', null]) assert.equal(await ok('check_invite', { p_invite }), 'unknown');
  assert.equal(await one('select count(*) from public.trees'), trees);
});

test('the same request sent again gives the same tree', async () => {
  const code = await invite();
  const first = await create(code, A);
  assert.equal(first.status, 200);
  assert.deepEqual(await create(code, A), first);
  for (const change of [{ p_password: 'un-altra-parola' }, { p_recovery: B.p_recovery }, { p_password: null }, { p_recovery: null }])
    assert.equal((await create(code, A, change)).body.message, 'invite_invalid');
});

// holds rows for a moment, so that two other connections wait on them together
async function together(lock, ...calls) {
  const held = db.sql(`begin; ${lock} for update; select pg_sleep(1); commit`);
  await new Promise(r => setTimeout(r, 200));
  const answers = Promise.all(calls.map(async (call, i) => { await new Promise(r => setTimeout(r, i * 150)); return call(); }));
  await new Promise(r => setTimeout(r, 500));
  const waiting = await one(`select count(distinct pid)::int from pg_locks where not granted`);
  await held;
  assert.equal(waiting, calls.length, 'the calls did not overlap');
  return answers;
}

test('two people using one invite at the same moment create one tree', async () => {
  const code = await invite();
  const trees = await one('select count(*)::int from public.trees');
  const lock = c => `select 1 from family_private.invites where hash = sha256('${c}')`;
  const r = await together(lock(code), () => create(code, A), () => create(code, B));
  assert.deepEqual(r.map(x => x.status).sort(), [200, 400]);
  assert.equal(r.find(x => x.status === 400).body.message, 'invite_invalid');
  assert.equal(await one('select count(*)::int from public.trees'), trees + 1);

  const again = await invite();
  const same = await together(lock(again), () => create(again, A), () => create(again, A));
  assert.equal(same[0].status, 200);
  assert.deepEqual(same[0], same[1]);
});

test('passwords: 10 characters to 72 bytes', async () => {
  const code = await invite();
  const euro = '€'.repeat(24);   // 72 bytes
  for (const p_password of ['123456789', 'x'.repeat(73), euro + 'x', '', null])
    assert.equal((await create(code, A, { p_password })).body.message, 'invalid_password', String(p_password));
  assert.equal(await ok('check_invite', { p_invite: code }), 'ok');
  for (const p_password of ['1234567890', 'x'.repeat(72), euro]) {
    const a = await family({ ...A, p_password });
    await ok('get_tree_version', a.key);
  }
});

test('names, codes and trees that are not valid create nothing', async () => {
  const code = await invite();
  const wrong = async (message, change) => assert.equal((await create(code, A, change)).body.message, message, JSON.stringify(change).slice(0, 80));
  for (const p_name of ['', '   ', null, 'x'.repeat(61), 'Pro\nvetti', 'Pro\u0085vetti', 'Pro\u202evetti',
    '\u200b', '\u00a0', '\u3164', '\u2800', '\u00ad', ' \u00a0\u3000 ', 'Pro\u200bvetti', 'Pro\u200fvetti', 'Pro\u061cvetti', '\ufeffProvetti',
    '\u200c', '\u200d', '\u200c\u200d', ' \u200d \u200c ']) await wrong('invalid_family', { p_name });
  for (const p_recovery of ['', null, 'AAAABBBBCCCCDDDDEEE', 'AAAABBBBCCCCDDDDEEE0', A.p_recovery.toLowerCase(), A.p_recovery + '\n']) await wrong('invalid_family', { p_recovery });
  for (const p_notice of ['', null]) await wrong('invalid_family', { p_notice });
  for (const p_data of [null, {}, [], 'x', { persons: {}, unions: [] }, { persons: { p1: {} } }]) await wrong('invalid_tree', { p_data });
  await wrong('tree_too_big', { p_data: await treeOf(LIMIT + 1) });
  assert.equal(await ok('check_invite', { p_invite: code }), 'ok');
  const long = await create(code, A, { p_name: `  ${'è'.repeat(60)} `, p_data: await treeOf(LIMIT) });
  assert.equal(long.status, 200);
  assert.equal(await one('select name from family_private.families where tree_id = $1', [long.body]), 'è'.repeat(60));
});

test('ordinary names are kept as written', async () => {
  const a = await family(A);
  for (const p_name of ['Dall\'Òglio-Prövetti', 'D’Este', 'De\u00a0Prova', 'Provètti e Campioni', '李', 'Μοντέλο', 'Примеров', 'عائلة', 'e\u0301', '<b>',
    'حسین\u200cزاده', '👨\u200d👩\u200d👧 Rossi'])
    assert.equal(await ok('rename_family', { p_id: a.id, p_recovery: A.p_recovery, p_name }), p_name);
});

test('only features that exist can be given', async () => {
  const a = await family(A);
  const give = features => db.sql('update family_private.families set features = $2 where tree_id = $1', [a.id, features]);
  for (const wrong of [['voices'], ['Story'], ['story', null], [null], null]) {
    await assert.rejects(give(wrong), /constraint/, JSON.stringify(wrong));
    await assert.rejects(db.sql(`update family_private.plans set features = $1 where id = 'premium'`, [wrong]), /constraint/, JSON.stringify(wrong));
  }
  await give(['story', 'places', 'video', 'voice', 'film']);
  await give([]);
});

test('the recovery code changes password and name, of its own family only', async () => {
  const a = await family(A), b = await family(B);
  const beforeB = await stored(b.id), beforeHome = await stored(HOME);
  const calls = { reset_password: { p_password: 'parola-tutta-nuova' }, rename_family: { p_name: 'Rubata' }, delete_family: {} };
  await Promise.all(Object.entries(calls).flatMap(([name, more]) =>
    [[b.id, A.p_recovery], [b.id, ''], [b.id, null], ['f-0123456789abcdef', A.p_recovery], [null, A.p_recovery], [null, null], ...name === 'delete_family' ? [] : [[HOME, A.p_recovery], [HOME, null]]]
      .map(async ([p_id, p_recovery]) => {
        const from = performance.now();
        await refused('wrong_recovery', name, { p_id, p_recovery, ...more });
        assert.ok(performance.now() - from >= 1000);
      })));
  assert.deepEqual(await stored(b.id), beforeB);
  assert.deepEqual(await stored(HOME), beforeHome);

  const code = { p_id: a.id, p_recovery: A.p_recovery };
  for (const p_password of ['123456789', 'x'.repeat(73), null]) await refused('invalid_password', 'reset_password', { ...code, p_password });
  await ok('get_tree_version', a.key);
  await ok('reset_password', { ...code, p_password: 'parola-tutta-nuova' });
  await refused('wrong_password', 'get_tree', a.key);
  await ok('get_tree', { p_id: a.id, p_password: 'parola-tutta-nuova' });
  await refused('invalid_family', 'rename_family', { ...code, p_name: ' ' });
  assert.equal(await ok('rename_family', { ...code, p_name: ' Campioni ' }), 'Campioni');
  assert.equal((await ok('get_tree', { p_id: a.id, p_password: 'parola-tutta-nuova' })).name, 'Campioni');
});

test('the owner can change the first password by hand, as 002 explains', async () => {
  const change = pw => db.sql(`update family_private.families set hash = family_private.password_hash($2) where tree_id = $1`, [HOME, pw]);
  await change('parola-cambiata-a-mano');
  await refused('wrong_password', 'get_tree_version', home);
  await ok('get_tree_version', { ...home, p_password: 'parola-cambiata-a-mano' });
  await change(HOME_PASSWORD);
});

test('deleting a family removes all of it and nothing else', async () => {
  const code = await invite();
  const id = (await create(code, A)).body, a = { p_id: id, p_password: A.p_password }, b = await family(B);
  await db.sql(`select family_private.set_plan(x, 'fondatori') from unnest($1::text[]) x`, [[id, b.id]]);
  for (const key of [a, b.key]) {
    await ok('save_voice', { ...key, p_mime: 'audio/mp4', p_audio: AUDIO });
    await ok('save_tree', { ...key, p_data: { ...sampleTree(), persons: { p1: { id: 'p1', name: 'Solo Uno' } } } });
  }
  await db.sql(`insert into family_private.story (tree_id, html) values ($1, 'x')`, [id]);
  const beforeB = await stored(b.id), beforeHome = await stored(HOME);
  const remove = { p_id: id, p_recovery: A.p_recovery };

  await db.sql(`insert into storage.objects (bucket_id, name) values ('ricordi', $1)`, [id + '/film.mp4']);
  await refused('has_films', 'delete_family', remove);
  await db.sql(`delete from storage.objects where name = $1`, [id + '/film.mp4']);
  await db.sql(`insert into storage.objects (bucket_id, name) values ('ricordi', $1)`, [b.id + '/film.mp4']);
  await ok('delete_family', remove);

  for (const [table, column] of [['public.trees', 'id'], ...['history', 'news', 'voices', 'families', 'story', 'places', 'video', 'invites'].map(t => ['family_private.' + t, 'tree_id'])])
    assert.equal(await one(`select count(*)::int from ${table} where ${column} = $1`, [id]), 0, table);
  assert.equal(beforeB.voices.length, 1);
  assert.deepEqual(await stored(b.id), beforeB);
  await refused('wrong_password', 'get_tree', a);
  // the spent invite does not come back to life, and its note goes away
  assert.deepEqual(await db.sql(`select note, used_at is not null as used from family_private.invites where hash = sha256(convert_to($1, 'UTF8'))`, [code]), [{ note: '', used: true }]);
  assert.equal(await ok('check_invite', { p_invite: code }), 'used');
  assert.equal((await create(code, A)).body.message, 'invite_invalid');

  for (const p_recovery of [A.p_recovery, '', null]) await refused('protected_tree', 'delete_family', { p_id: HOME, p_recovery });
  await db.sql(`update family_private.families set recovery_hash = sha256('AAAABBBBCCCCDDDDEEEE') where tree_id = $1`, [HOME]);
  await refused('protected_tree', 'delete_family', { p_id: HOME, p_recovery: A.p_recovery });
  await db.sql(`update family_private.families set recovery_hash = null where tree_id = $1`, [HOME]);
  assert.deepEqual(await stored(HOME), beforeHome);
});

test('a deleted tree is remembered by its code alone', async () => {
  const a = await family(A), b = await family(B), key = { p_id: a.id, p_recovery: A.p_recovery };
  assert.equal(await ok('delete_family', key), true);
  assert.equal(await ok('delete_family', key), true);
  await refused('tree_deleted', 'reset_password', { ...key, p_password: 'parola-tutta-nuova' });
  await refused('tree_deleted', 'rename_family', { ...key, p_name: 'Rubata' });
  await Promise.all([B.p_recovery, '', null].flatMap(p_recovery => [['delete_family', {}], ['reset_password', { p_password: 'parola-tutta-nuova' }], ['rename_family', { p_name: 'X' }]]
    .map(([name, more]) => refused('wrong_recovery', name, { p_id: a.id, p_recovery, ...more }))));
  await refused('wrong_password', 'get_tree', a.key);
  const rows = await db.sql('select * from family_private.deleted_families where tree_id = $1', [a.id]);
  assert.deepEqual([rows.length, Object.keys(rows[0]).sort()], [1, ['deleted_at', 'recovery_hash', 'tree_id']]);
  assert.ok(!JSON.stringify(rows).includes(A.p_recovery));
  await ok('get_tree', b.key);
});

test('a change waiting for a deletion learns that the tree is gone', async () => {
  for (const [name, more] of [['reset_password', { p_password: 'parola-tutta-nuova' }], ['rename_family', { p_name: 'Tardi' }], ['delete_family', {}]]) {
    const a = await family(A), key = { p_id: a.id, p_recovery: A.p_recovery };
    const [gone, late] = await together(`select 1 from family_private.families where tree_id = '${a.id}'`, () => db.rpc('delete_family', key), () => db.rpc(name, { ...key, ...more }));
    assert.equal(gone.status, 200);
    if (name === 'delete_family') assert.deepEqual(late, gone); else assert.equal(late.body.message, 'tree_deleted', name);
  }
});

test('the id of a deleted tree is never given out again', async () => {
  const other = await startDb();
  try {
    const make = async () => {
      const [{ link }] = await other.sql(`select family_private.new_invite('prova') as link`);
      return (await other.rpc('create_family', { p_invite: link.split('invito=')[1], ...A, p_data: sampleTree(), p_notice: 'x' })).body;
    };
    const id = await make();
    assert.equal((await other.rpc('delete_family', { p_id: id, p_recovery: A.p_recovery })).status, 200);
    // chance, arranged: the next id drawn is the same one
    await other.admin(`create table public.draws (n serial, b bytea); insert into public.draws (b) values (decode('${id.slice(2)}', 'hex')), (decode('00000000000000aa', 'hex'));
      create or replace function extensions.gen_random_bytes(p int) returns bytea language plpgsql security definer as $$
      declare v bytea; begin
        if p <> 8 then return decode(repeat('ab', p), 'hex'); end if;
        delete from public.draws where n = (select min(n) from public.draws) returning b into v; return v; end $$`);
    assert.equal(await make(), 'f-00000000000000aa');
  } finally { await other.stop(); }
});

test('something saved while a family is deleted does not stay behind', async () => {
  const a = await family(A);
  await db.sql(`select family_private.set_plan($1, 'fondatori')`, [a.id]);
  const left = () => one(`select (select count(*) from family_private.voices where tree_id = $1)::int + (select count(*) from family_private.history where tree_id = $1)::int
    + (select count(*) from public.trees where id = $1)::int`, [a.id]);
  const r = await together(`select 1 from public.trees t, family_private.families f where t.id = '${a.id}' and f.tree_id = t.id`,
    () => db.rpc('save_voice', { ...a.key, p_mime: 'audio/mp4', p_audio: AUDIO }),
    () => db.rpc('delete_family', { p_id: a.id, p_recovery: A.p_recovery }),
    () => db.rpc('save_tree', { ...a.key, p_data: { ...sampleTree(), nextP: 99 } }));
  assert.equal(r[1].status, 200, JSON.stringify(r));
  assert.equal(await left(), 0);
});

test('each family keeps its own earlier versions', async () => {
  const a = await family(A), b = await family(B);
  const save = (who, n) => ok('save_tree', { ...who.key, p_data: { ...sampleTree(), persons: { p1: { id: 'p1', name: 'Versione ' + n } } } });
  for (let n = 1; n <= 5; n++) await save(b, n);
  const beforeB = await stored(b.id), beforeHome = await stored(HOME);
  for (let n = 1; n <= 35; n++) await save(a, n);
  const names = (await stored(a.id)).history.map(h => h.data.persons.p1.name);
  assert.deepEqual(names, Array.from({ length: 30 }, (_, i) => 'Versione ' + (i + 5)));
  assert.equal(beforeB.history.length, 5);
  assert.deepEqual(await stored(b.id), beforeB);
  assert.deepEqual(await stored(HOME), beforeHome);

  // after a richer plan has expired, its copies stay
  await db.sql(`select family_private.set_plan($1, 'fondatori', now() - interval '1 day')`, [a.id]);
  for (let n = 36; n <= 40; n++) await save(a, n);
  assert.equal((await stored(a.id)).history.length, 35);

  // a great many changes in one family do not push out the news of another
  await db.sql(`insert into family_private.news (tree_id, at, events) select $1, now(), '[]' from generate_series(1, 400)`, [a.id]);
  await save(a, 41);
  assert.equal((await stored(a.id)).news.length, 300);
  assert.deepEqual(await stored(b.id), beforeB);
});

test('the news of a save stay short, and ordinary ones are as before', async () => {
  // the function as 001 wrote it, beside the one in use
  const before = migration('001_one_family').match(/create or replace function family_private\.tree_changes[\s\S]*?\$\$;/)[0];
  await db.sql(before.replace('tree_changes', 'changes_of_001'));
  const crowd = (n, tag, more) => ({ persons: Object.fromEntries(Array.from({ length: n }, (_, i) => [tag + i, { id: tag + i, name: 'Nome ' + tag + i, ...more }])), unions: [] });
  const sample = sampleTree(), changed = sampleTree();
  delete changed.persons.p3; changed.persons.p1.name = 'Altro'; changed.persons.p2.note = 'x'; changed.persons.p4.mem = [{ id: 'm', t: 'x' }]; changed.persons.nuovo = { name: 'Nuovo' };
  for (const [was, now] of [[sample, sample], [sample, changed], [changed, sample], [sample, crowd(2000, 'p')], [crowd(600, 'a', { birth: '1900' }), crowd(700, 'a', { birth: '1901', photo: 'x' })]]) {
    const [r] = await db.sql('select family_private.tree_changes($1, $2) as now, family_private.changes_of_001($1, $2) as before', [was, now]);
    assert.deepEqual(r.now, r.before);
  }
  await db.sql('drop function family_private.changes_of_001(jsonb, jsonb)');

  const a = await family(A);
  const last = async () => (await ok('get_news', a.key)).news[0].events;
  await ok('save_tree', { ...a.key, p_data: crowd(1500, 'p') });   // a first save with many people
  assert.equal((await last()).filter(e => e.k === 'new').length, 1500 - Object.keys(sample.persons).filter(i => /^p\d+$/.test(i) && +i.slice(1) < 1500).length);
  assert.ok((await last()).every(e => e.k !== 'more'));

  await ok('save_tree', { ...a.key, p_data: crowd(20000, 'q') });
  const events = await last(), more = events.pop();
  assert.ok(events.length > 1000 && events.every(e => e.k === 'new' && e.id), 'the first changes are still listed');
  assert.deepEqual(more, { k: 'more', n: 21500 - events.length });
  const longest = () => one(`select max(octet_length(events::text))::int from family_private.news where tree_id = $1`, [a.id]);
  assert.ok(await longest() < 101000, 'bytes: ' + await longest());

  // one change that is long by itself
  await ok('save_tree', { ...a.key, p_data: { persons: { z: { name: 'x'.repeat(1e6) } }, unions: [] } });
  await ok('save_tree', { ...a.key, p_data: { persons: { y: { name: 'Anna' } }, unions: [] } });
  assert.deepEqual(await last(), [{ k: 'new', id: 'y' }, { k: 'more', n: 1 }]);
  assert.ok(await longest() < 101000);
});

test('a tree that takes much more room than its text is refused', async () => {
  // a list of digits takes four times its text, and a start that cannot be shortened stops the compression
  const start = randomBytes(6000).toString('base64');
  const heavy = n => ({ a: start, persons: { p1: { id: 'p1', name: 'Anna' } }, unions: [], bcdefghij: Array.from(randomBytes(n), b => b % 10) });
  const a = await family(A), before = await stored(a.id);
  await refused('tree_too_big', 'save_tree', { ...a.key, p_data: heavy(600000) });
  assert.deepEqual(await stored(a.id), before);
  await refused('tree_too_big', 'create_family', { p_invite: await invite(), p_notice: 'x', ...B, p_data: heavy(600000) });
  await ok('save_tree', { ...a.key, p_data: heavy(300000) });
  await ok('save_tree', { ...home, p_data: heavy(600000) });   // no limit for the first family
});

test('a tree too big can shrink but not grow', async () => {
  const a = await family(A);
  const save = async (bytes, more) => db.rpc('save_tree', { ...a.key, p_data: { ...await treeOf(bytes), ...more } });
  const before = await stored(a.id);
  assert.equal((await save(LIMIT + 1)).body.message, 'tree_too_big');
  assert.deepEqual(await stored(a.id), before);
  assert.equal((await save(LIMIT)).status, 200);
  await db.sql('update public.trees set data = $2 where id = $1', [a.id, await treeOf(LIMIT + 1000)]);
  assert.equal((await save(LIMIT + 1001)).body.message, 'tree_too_big');
  assert.equal((await save(LIMIT + 1000, { nextP: 99 })).status, 200);
  assert.equal((await save(LIMIT + 500)).status, 200);
  assert.equal((await save(LIMIT + 501)).body.message, 'tree_too_big');
  for (const p_data of [null, {}, { persons: {}, unions: [] }]) await refused('invalid_tree', 'save_tree', { ...a.key, p_data });
  await ok('save_tree', { ...home, p_data: await treeOf(LIMIT * 2) });   // no limit for the first family
});

test('an expired plan still shows what was added, but nothing new', async () => {
  const a = await family(A);
  const plan = (name, until) => db.sql('select family_private.set_plan($1, $2, $3)', [a.id, name, until]);
  const add = () => db.rpc('save_voice', { ...a.key, p_mime: 'audio/mp4', p_audio: AUDIO });
  await plan('fondatori', new Date(Date.now() + 3600e3));
  const p_voice = (await add()).body;
  assert.equal((await ok('get_tree', a.key)).max_tree_bytes, null);

  await plan('fondatori', new Date(Date.now() - 1000));
  const tree = await ok('get_tree', a.key);
  assert.deepEqual([tree.features.length, tree.adds, tree.max_tree_bytes], [5, [], LIMIT]);
  assert.equal((await ok('get_voice', { ...a.key, p_voice })).audio, AUDIO);
  assert.equal((await add()).body.message, 'not_in_plan');
  assert.deepEqual(await ok('film_access', a.key), { see: true, add: false, max_bytes: 0 });
  assert.equal((await db.sql('select (family_private.limits($1)).*', [a.id]))[0].max_versions, 300);

  // a feature given on its own does not expire, but it needs the space of a plan
  await db.sql(`update family_private.families set features = '{voice}' where tree_id = $1`, [a.id]);
  assert.deepEqual((await ok('get_tree', a.key)).adds, ['voice']);
  assert.equal((await add()).body.message, 'voices_full');

  await plan('base', null);
  for (const args of [[a.id, 'inventato'], [a.id, null], ['f-0123456789abcdef', 'base'], [null, 'base']])
    await assert.rejects(db.sql('select family_private.set_plan($1, $2)', args), /unknown_(plan|tree)/);
  await assert.rejects(db.sql(`select family_private.limits('f-0123456789abcdef')`), /unknown_tree/);
});

test('the space for recordings is counted for each family', async () => {
  const a = await family(A);
  await db.sql(`select family_private.set_plan($1, 'fondatori')`, [a.id]);
  const add = key => db.rpc('save_voice', { ...key, p_mime: 'audio/mp4', p_audio: AUDIO });
  await db.sql(`insert into family_private.voices (tree_id, mime, audio) values ($1, 'audio/mp4', convert_to(repeat('x', 299999800), 'UTF8'))`, [HOME]);
  assert.equal((await add(home)).body.message, 'voices_full');
  assert.equal((await add(a.key)).status, 200);
  await db.sql(`delete from family_private.voices where tree_id = $1 and octet_length(audio) > 1000000`, [HOME]);
  await refused('invalid_voice', 'save_voice', { ...a.key, p_mime: null, p_audio: AUDIO });
  await refused('invalid_voice', 'save_voice', { ...a.key, p_mime: 'audio/mp4', p_audio: null });
});

test('the heaviest requests fit in the 3 seconds the web has', async t => {
  const a = await family(A);
  const heavy = async n => { const tree = await treeOf(LIMIT); return { ...tree, pad: randomBytes(LIMIT).toString('base64').slice(0, tree.pad.length - 1) + n }; };   // photos do not compress
  const time = async (name, args) => { const from = performance.now(); await ok(name, args); return Math.round(performance.now() - from); };
  const save = [];
  for (let n = 1; n <= 3; n++) save.push(await time('save_tree', { ...a.key, p_data: await heavy(n) }));
  // as many people as fit, all of them replaced: nothing makes more news
  const crowd = tag => ({ persons: Object.fromEntries(Array.from({ length: 240000 }, (_, i) => [tag + i.toString(36).padStart(4, '0'), {}])), unions: [] });
  const many = [];
  for (const tag of ['a', 'b', 'c']) many.push(await time('save_tree', { ...a.key, p_data: crowd(tag) }));
  const voice = await time('save_voice', { ...home, p_mime: 'audio/mp4', p_audio: randomBytes(8250000).toString('base64') });
  t.diagnostic(`save of 3 MB: ${save} ms; of 240,000 people: ${many} ms; recording of 8 MB: ${voice} ms`);
  await db.sql('delete from family_private.voices where octet_length(audio) = 8250000');
});

test('the web key reaches nothing but the public functions', async () => {
  for (const role of ['anon', 'authenticated']) {
    for (const table of ['public.trees', ...[...TABLES, 'secret'].map(t => 'family_private.' + t)])
      for (const todo of [`select from ${table}`, `delete from ${table}`])
        await assert.rejects(db.sql(`begin; set local role ${role}; ${todo}; commit`), /permission denied/, `${role}: ${todo}`);
    await assert.rejects(db.sql(`begin; set local role ${role}; select family_private.new_invite('x'); commit`), /permission denied/);
  }
  // also without the closed schema in the way
  const open = await db.sql(`
    select r.role, c.oid::regclass::text as what from pg_class c, (values ('anon'), ('authenticated')) r(role)
     where (c.relnamespace = 'family_private'::regnamespace or c.oid = 'public.trees'::regclass) and c.relkind in ('r', 'v', 'S')
       and case when c.relkind = 'S' then has_sequence_privilege(r.role, c.oid, 'usage, select, update')
                else has_table_privilege(r.role, c.oid, 'select, insert, update, delete, truncate, references, trigger') end
    union all
    select r.role, p.oid::regprocedure::text from pg_proc p, (values ('anon'), ('authenticated')) r(role)
     where p.pronamespace = 'family_private'::regnamespace and has_function_privilege(r.role, p.oid, 'execute')`);
  assert.deepEqual(open, []);
  const tables = await db.sql(`select relname, relrowsecurity from pg_class where relnamespace = 'family_private'::regnamespace and relkind = 'r'`);
  assert.deepEqual(tables.map(t => t.relname).sort(), [...TABLES].sort());
  assert.ok(tables.every(t => t.relrowsecurity), JSON.stringify(tables));
  const functions = await db.sql(`select proname, prosecdef, proconfig, proacl::text as acl from pg_proc where pronamespace = 'public'::regnamespace`);
  assert.deepEqual(functions.map(f => f.proname).sort(), ['check_invite', 'create_family', 'delete_family', 'film_access', 'get_news', 'get_tree',
    'get_tree_version', 'get_video', 'get_voice', 'rename_family', 'reset_password', 'save_tree', 'save_voice']);
  for (const f of functions) {
    assert.ok(f.prosecdef && f.proconfig?.includes('search_path=""'), f.proname);
    assert.ok(!/[{,]=X/.test(f.acl), `${f.proname} is open to everyone: ${f.acl}`);
  }
});

test('calls are answered like the real web API', async () => {
  const r = await db.rpc('get_tree', { p_id: HOME, p_password: '' });
  assert.equal(r.status, 403);
  assert.deepEqual(Object.keys(r.body).sort(), ['code', 'details', 'hint', 'message']);
  assert.equal((await db.rpc('not_a_function', {})).status, 404);
  assert.equal((await db.rpc('check_invite', { p_invite: 'x', p_password: 'x' })).status, 404);
  assert.equal((await db.rpc('new_invite', { p_note: 'x' })).status, 404);
  assert.equal((await db.rpc('save_tree', { ...home, p_data: {} })).status, 400);
  // a call that takes too long is stopped
  const held = db.sql(`begin; select 1 from public.trees where id = '${HOME}' for update; select pg_sleep(4); commit`);
  await new Promise(r => setTimeout(r, 200));
  const slow = await db.rpc('save_tree', { ...home, p_data: sampleTree() });
  await held;
  assert.deepEqual([slow.status, slow.body.code], [500, '57014']);
});
