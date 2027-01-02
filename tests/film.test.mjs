// The "film" function hands out links to a private bucket: each family must reach
// only its own films. Deno, the database and the storage are stand-ins here.
import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const BASE = 'https://progetto.invalid', KEY = 'chiave-di-servizio-finta';
const HOME = 'famiglia-principale', A = 'f-00000000000000aa', B = 'f-00000000000000bb';
const ID = n => `${String(n).padStart(8, '0')}-1111-4222-8333-444444444444`;
const MB = 1_000_000;

let families, files, calls, handler, realFetch;

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
// like Supabase storage: what lies directly in a folder, and its sub-folders without size
function list(prefix, limit) {
  const dir = prefix ? prefix + '/' : '', seen = new Map();
  for (const [name, size] of files) {
    if (!name.startsWith(dir)) continue;
    const [first, ...rest] = name.slice(dir.length).split('/');
    seen.set(first, rest.length ? { name: first, id: null, metadata: null } : { name: first, id: first, metadata: { size } });
  }
  return [...seen.values()].slice(0, limit);
}
async function fakeFetch(url, init) {
  assert.ok(url.startsWith(BASE + '/'), url);
  assert.equal(init.headers.apikey, KEY);
  const path = url.slice(BASE.length), body = JSON.parse(init.body);
  calls.push(path);
  if (path === '/rest/v1/rpc/film_access') {
    const f = families[body.p_id];
    if (!f || body.p_password !== f.password) return json({ code: '28P01', message: 'wrong_password' }, 403);
    return json({ see: f.see, add: f.add, max_bytes: f.max });
  }
  if (path === '/storage/v1/object/list/ricordi') return json(list(body.prefix, body.limit));
  const sign = path.match(/^\/storage\/v1\/object\/(upload\/sign|sign)\/ricordi\/(.+)$/);
  assert.ok(sign, path);
  if (sign[1] === 'upload/sign') return json({ url: `/object/upload/sign/ricordi/${sign[2]}?token=t` });
  if (!files.has(sign[2])) return json({ message: 'not found' }, 400);
  return json({ signedURL: `/object/sign/ricordi/${sign[2]}?token=t` });
}

before(async () => {
  realFetch = globalThis.fetch;
  globalThis.fetch = fakeFetch;
  globalThis.Deno = { env: { get: name => ({ SUPABASE_URL: BASE, SUPABASE_SERVICE_ROLE_KEY: KEY })[name] }, serve: h => { handler = h; } };
  await import('../supabase/functions/film/index.ts');
});
after(() => { globalThis.fetch = realFetch; delete globalThis.Deno; });
beforeEach(() => {
  const family = (password, max) => ({ password, see: true, add: true, max });
  families = { [HOME]: family('casa-di-prova', 900 * MB), [A]: family('mulino-di-prova', 100 * MB), [B]: family('bottega-di-prova', 100 * MB) };
  files = new Map();
  calls = [];
});

async function film(p_id, args, p_password = families[p_id]?.password) {
  const r = await handler(new Request(BASE + '/functions/v1/film', { method: 'POST', body: JSON.stringify({ p_id, p_password, ...args }) }));
  return { status: r.status, body: await r.json() };
}
const upload = (id, size = MB, more) => film(id, { action: 'upload', mime: 'video/mp4', size, ...more });
const watch = (id, name) => film(id, { action: 'watch', film: name });
const signed = () => calls.filter(c => c.includes('/sign/'));
const answers = (r, status, message) => assert.deepEqual([r.status, r.body.message], [status, message]);

test('without "add" nothing is uploaded', async () => {
  families[A].add = false;
  answers(await upload(A), 403, 'not_in_plan');
  assert.deepEqual(signed(), []);
});

test('without "see" nothing is watched', async () => {
  families[A].see = false;
  files.set(`${A}/${ID(1)}.mp4`, MB);
  answers(await watch(A, `${A}/${ID(1)}.mp4`), 403, 'not_in_plan');
  assert.deepEqual(signed(), []);
});

test('an expired plan still shows the films it has', async () => {
  Object.assign(families[A], { add: false, max: 0 });
  files.set(`${A}/${ID(1)}.mp4`, MB);
  assert.equal((await watch(A, `${A}/${ID(1)}.mp4`)).status, 200);
  answers(await upload(A), 403, 'not_in_plan');
});

test('a family uploads into its own folder and watches with the name it got', async () => {
  for (const [mime, ext] of [['video/mp4', 'mp4'], ['video/quicktime', 'mov'], ['video/webm', 'webm'], ['video/3gpp', '3gp']]) {
    const up = await upload(A, MB, { mime });
    assert.equal(up.status, 200);
    assert.match(up.body.film, new RegExp(`^${A}/[0-9a-f-]{36}\\.${ext}$`));
    assert.equal(up.body.url, `${BASE}/storage/v1/object/upload/sign/ricordi/${up.body.film}?token=t`);
    files.set(up.body.film, MB);
    const seen = await watch(A, up.body.film);
    assert.equal(seen.status, 200);
    assert.equal(seen.body.url, `${BASE}/storage/v1/object/sign/ricordi/${up.body.film}?token=t`);
  }
});

test('the first family uploads and watches as before, without a folder', async () => {
  const up = await upload(HOME);
  assert.equal(up.status, 200);
  assert.match(up.body.film, /^[0-9a-f-]{36}\.mp4$/);
  files.set(up.body.film, MB);
  assert.equal((await watch(HOME, up.body.film)).status, 200);
});

test('nobody reaches the films of another family', async () => {
  const names = { [HOME]: `${ID(1)}.mp4`, [A]: `${A}/${ID(2)}.mp4`, [B]: `${B}/${ID(3)}.mp4` };
  for (const name of Object.values(names)) files.set(name, MB);
  for (const who of [HOME, A, B]) for (const [owner, name] of Object.entries(names)) {
    const r = await watch(who, name);
    if (who === owner) assert.equal(r.status, 200, `${who} ${name}`);
    else answers(r, 404, 'missing');
  }
  answers(await watch(HOME, `${HOME}/${ID(1)}.mp4`), 404, 'missing');
  assert.equal(signed().length, 3);
});

test('a film that is not there is missing', async () => {
  answers(await watch(A, `${A}/${ID(9)}.mp4`), 404, 'missing');
});

test('names that are not exactly a film are never signed', async () => {
  const good = `${ID(1)}.mp4`;
  for (const name of [`${A}/../${B}/${good}`, `${A}/../${good}`, `${A}%2F${good}`, `${A}%2f..%2f${good}`, `${A}\\${good}`,
    `${A}//${good}`, `/${A}/${good}`, `${A}/${B}/${good}`, `../${good}`, `${A}/${good}/..`, `${A}/${good}\n`, `x${good}`,
    `${good}?token=x`, `${'-'.repeat(36)}.mp4`, `${ID(1)}.exe`, `F-00000000000000AA/${good}`, `f-aa/${good}`,
    '', undefined, null, 7, [`${A}/${good}`]]) {
    answers(await watch(A, name), 400, 'invalid_film');
  }
  for (const mime of ['toString', 'constructor', '__proto__', 'image/png', undefined])
    answers(await upload(A, MB, { mime }), 400, 'invalid_film');
  assert.deepEqual(signed(), []);
});

test('a tree id of another shape is refused before anything else', async () => {
  for (const id of ['', '..', `${A}/..`, `${A}\n`, 'f-00000000000000AA', 'f-aa', `../${HOME}`, [A]]) {
    families[id] = families[A];   // even if the database were to accept it
    answers(await film(id, { action: 'upload', mime: 'video/mp4', size: 1 }, families[A].password), 401, 'wrong_password');
  }
  assert.deepEqual(calls, []);
});

test('only the family\'s own files fill its space', async () => {
  files.set(`${ID(1)}.mp4`, 800 * MB);
  files.set(`${B}/${ID(2)}.mp4`, 100 * MB);
  assert.equal((await upload(A, 50 * MB)).status, 200);
  assert.equal((await upload(HOME, 50 * MB)).status, 200);
  files.set(`${A}/${ID(3)}.mp4`, 60 * MB);
  assert.equal((await upload(A, 40 * MB)).status, 200, 'exactly full still fits');
  answers(await upload(A, 40 * MB + 1), 507, 'films_full');
  assert.equal((await upload(HOME, 50 * MB)).status, 200);
});

test('a folder never counts, whatever the listing says about it', async () => {
  globalThis.fetch = async (url, init) => url.endsWith('/object/list/ricordi')
    ? json([{ name: B, id: null, metadata: { size: 900 * MB } }]) : fakeFetch(url, init);
  try { assert.equal((await upload(HOME)).status, 200); }
  finally { globalThis.fetch = fakeFetch; }
});

test('a limit left empty is no limit', async () => {
  families[A].max = null;
  files.set(`${A}/${ID(1)}.mp4`, 2000 * MB);
  assert.equal((await upload(A)).status, 200);
});

test('a listing cut at 1000 entries refuses the upload', async () => {
  for (let n = 0; n < 999; n++) files.set(`${A}/${ID(n)}.mp4`, 1);
  assert.equal((await upload(A)).status, 200);
  files.set(`${A}/${ID(999)}.mp4`, 1);
  answers(await upload(A), 507, 'films_full');
  assert.equal((await upload(B)).status, 200);
});

test('wrong password, unknown tree, and the other refusals as before', async () => {
  answers(await film(A, { action: 'watch', film: `${A}/${ID(1)}.mp4` }, families[B].password), 401, 'wrong_password');
  answers(await film('f-0000000000000000', { action: 'upload' }, 'mulino-di-prova'), 401, 'wrong_password');
  answers(await upload(A, 50 * MB + 1), 413, 'too_big');
  answers(await upload(A, 0), 400, 'invalid_film');
  answers(await film(A, { action: 'delete' }), 400, 'action');
  assert.deepEqual(signed(), []);
});

test('a database in trouble is not a wrong password', async () => {
  globalThis.fetch = async () => json({ code: '57014', message: 'canceling statement' }, 500);
  try { answers(await upload(A), 502, 'unavailable'); }
  finally { globalThis.fetch = fakeFetch; }
});
