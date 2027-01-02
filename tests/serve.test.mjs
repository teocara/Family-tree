// The test server must never hand out a page that would call the real database.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from './serve.mjs';

const REAL = 'https://example-project.supabase.co';
let root, site, log;
const files = {
  'js/config.js': `const SUPABASE_URL = '${REAL}';\n`,                  // quotes the server does not expect
  'js/moved.js': `let SUPABASE_URL=new URL("${REAL}");\n`,                        // the address written in another file
  'js/renamed.js': `const DB = "${REAL}";\n`,                            // and under another name
  'js/storage.js': `const FILES = "https://example-project.storage.supabase.co";\n`,
  'js/old.js': `const DB = "https://example-project.supabase.in";\n`,
  'js/good.js': `const SUPABASE_URL = "${REAL}";\n`,
  'js/links.js': '// https://www.supabase.com and https://supabase.com/docs\n',
  'js/uses.js': 'fetch(`${SUPABASE_URL}/rest/v1/`);\n',
};

before(async () => {
  root = mkdtempSync(join(tmpdir(), 'albero-serve-'));
  mkdirSync(join(root, 'js'));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(root, name), text);
  site = await serve({ root });
  log = console.error; console.error = () => {};
});
after(async () => { console.error = log; await site.close(); rmSync(root, { recursive: true, force: true }); });

const get = async path => { const r = await fetch(site.url + path); return { status: r.status, text: await r.text() }; };

for (const name of ['js/config.js', 'js/moved.js', 'js/renamed.js', 'js/storage.js', 'js/old.js']) {
  test(name + ' is refused when its address cannot be rewritten', async () => {
    const { status, text } = await get('/' + name);
    assert.equal(status, 500);
    assert.match(text, /address of the database was not rewritten/);
    assert.ok(text.includes(name) && !text.includes('example-project'));
  });
}

test('the address is rewritten wherever it is written as expected', async () => {
  assert.deepEqual(await get('/js/good.js'), { status: 200, text: `const SUPABASE_URL = "${site.url}";\n` });
});

test('files that only use the address are served as they are', async () => {
  assert.deepEqual(await get('/js/uses.js'), { status: 200, text: files['js/uses.js'] });
});

test('a link to the Supabase website is not the address of a database', async () => {
  assert.deepEqual(await get('/js/links.js'), { status: 200, text: files['js/links.js'] });
});

test('a config file without any address is refused too', async () => {
  const empty = mkdtempSync(join(tmpdir(), 'albero-serve-'));
  mkdirSync(join(empty, 'js')); writeFileSync(join(empty, 'js/config.js'), 'const NAME = "x";\n');
  const other = await serve({ root: empty });
  try { assert.equal((await fetch(other.url + '/js/config.js')).status, 500); }
  finally { await other.close(); rmSync(empty, { recursive: true, force: true }); }
});

test('the real site is served with the local address', async () => {
  const real = await serve({ root: fileURLToPath(new URL('..', import.meta.url)) });
  try {
    const r = await fetch(real.url + '/js/config.js'), text = await r.text();
    assert.equal(r.status, 200);
    assert.ok(text.includes(`const SUPABASE_URL = "${real.url}"`));
  } finally { await real.close(); }
});
