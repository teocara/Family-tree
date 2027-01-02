// A family makes its own tree from an invitation link. A real local database
// answers; the contact, empty in the repository, is given by the test server.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { serve } from './serve.mjs';
import { startDb } from './db.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('..', import.meta.url));
const PHONE = { width: 390, height: 844 }, DESKTOP = { width: 1280, height: 800 };
const PASSWORD = 'minestra di prova';
const CONTACT = { name: 'Gestore <i>Prova</i>', email: 'prova@example.org' };
const CODE = /^([A-HJ-NP-Z2-9]{4}-){4}[A-HJ-NP-Z2-9]{4}$/;

let db, site, closed, unnamed, browser, override = null, calls = [];
const rpc = async (name, args) => {
  calls.push({ name, args });
  return await override?.(name, args) ?? db.rpc(name, args);
};
before(async () => {
  db = await startDb();
  site = await serve({ root, rpc, config: url => ({ SITE_URL: url + '/', CONTACT }) });
  closed = await serve({ root, rpc, config: () => ({ INVITES: false }) });
  unnamed = await serve({ root, rpc, config: url => ({ SITE_URL: url + '/' }) });
  browser = await chromium.launch();
});
after(async () => { await browser?.close(); await site?.close(); await closed?.close(); await unnamed?.close(); await db?.stop(); });

const sent = name => calls.filter(c => c.name === name);
const families = async () => +(await db.sql('select count(*) from family_private.families'))[0].count;
async function invite() {
  const [{ link }] = await db.sql(`select family_private.new_invite('prova') as link`);
  return link.split('invito=')[1];
}
async function device({ size = PHONE, at = site, init } = {}, body) {
  override = null; calls = [];
  const context = await browser.newContext({ viewport: size, reducedMotion: 'reduce', locale: 'it-IT', serviceWorkers: 'block' });
  const problems = [];
  try {
    await context.route(u => u.origin !== at.url, route => {
      const u = new URL(route.request().url());
      if (/^fonts\./.test(u.hostname)) return route.fulfill({ status: 200, contentType: 'text/css', body: '' });
      problems.push('request outside the local server: ' + u.origin);
      return route.abort();
    });
    if (init) await context.addInitScript(init);
    const page = await context.newPage();
    page.on('pageerror', e => problems.push(e.message));
    page.on('dialog', d => d.accept());
    page.setDefaultTimeout(8000);
    await body(page);
    assert.deepEqual(problems, []);
  } finally { await context.close(); }
}
const goto = (page, query, at = site) => page.goto(at.url + '/index.html' + query);
const screen = (page, name) => page.waitForSelector(`.create[data-screen="${name}"]`);
const say = page => page.innerText('.create .say');
const error = (page, id) => page.evaluate(i => {
  const f = document.getElementById(i);
  return f.getAttribute('aria-invalid') === 'true' ? f.getAttribute('aria-describedby').split(' ').map(x => document.getElementById(x).textContent).join(' ').trim() : '';
}, id);
const general = page => page.textContent('.create [role=alert]');
const focused = page => page.evaluate(() => document.activeElement.id);
const code = page => page.textContent('#create-code');
async function fillFamily(page, { name = 'Rossi', password = PASSWORD, again = password, notice = true } = {}) {
  await page.fill('#create-name', name); await page.fill('#create-pw', password); await page.fill('#create-pw2', again);
  await page.setChecked('#create-notice', notice);
  await page.click('#create-next');
}
async function toPeople(page, family, c) {
  c ??= await invite();
  await goto(page, '?invito=' + c); await screen(page, 'family');
  await fillFamily(page, family); await screen(page, 'people');
  return c;
}
async function open(page) {
  await page.check('#create-saved');
  await page.click('#create-open');
  await page.waitForSelector('body:not(.locked) #inner > *', { state: 'attached' });
  return new URL(page.url()).searchParams.get('f');
}
const treeIn = async id => (await db.sql('select data from public.trees where id = $1', [id]))[0].data;
const stored = page => page.evaluate(() => [JSON.stringify({ ...sessionStorage }), JSON.stringify({ ...localStorage })]);

test('with only my name: the whole way, on a phone', () => device({}, async page => {
  const c = await toPeople(page, { name: '  Famiglia Rossi ', password: ` ${PASSWORD} ` });
  assert.ok(!(await stored(page)).join().includes(PASSWORD), 'the password is not kept before the tree exists');
  await page.fill('#person-me', '  Anna   Rossi ');
  await page.click('#create-go'); await screen(page, 'code');
  const shown = await code(page);
  assert.match(shown, CODE);
  const [{ args }] = sent('create_family');
  assert.deepEqual(Object.keys(args).sort(), ['p_data', 'p_invite', 'p_name', 'p_notice', 'p_password', 'p_recovery']);
  assert.deepEqual([args.p_invite, args.p_name, args.p_password, args.p_recovery, args.p_notice], [c, 'Rossi', PASSWORD, shown.replaceAll('-', ''), '2027-01']);
  assert.equal(await page.isDisabled('#create-open'), true);
  assert.equal(await page.inputValue('#create-saved'), 'on');
  const [{ tree_id: id }] = await db.sql('select tree_id from family_private.families where name = $1', ['Rossi']);
  assert.ok((await page.innerText('.create')).includes(`${site.url}/?f=${id}`));
  await page.check('#create-saved');
  assert.ok(!(await stored(page)).join().includes(shown.replaceAll('-', '')), 'the code goes away once saved');
  await page.uncheck('#create-saved');
  assert.equal(await page.isDisabled('#create-open'), true);
  assert.equal(await open(page), id);
  assert.deepEqual(await treeIn(id), { format: 1, persons: { p1: { id: 'p1', name: 'Anna Rossi' } }, unions: [], nextP: 2, nextU: 1 });
  assert.deepEqual(await page.evaluate(() => [me, familyPw, document.querySelector('header h1').textContent]), ['p1', PASSWORD, 'Albero della Famiglia Rossi']);
  assert.ok(!(await stored(page)).join().includes(shown.replaceAll('-', '')));
  assert.deepEqual(Object.keys(JSON.parse((await stored(page))[1])).filter(k => !k.endsWith(':' + id)), ['albero_creazione:' + c]);
  assert.ok(!sent('get_tree').some(x => x.args.p_id !== id), 'no other tree is ever asked for');
}));

const SEVEN = { me: ['Anna Rossi', '1985'], mother: ['Carla Verdi', '1955'], father: ['Mario Rossi', '1950'],
  gm1: ['Ida Neri', '1925'], gf1: ['Ugo Verdi', '1920'], gm2: ['Rosa Blu', ''], gf2: ['Pietro Rossi', '1919'] };
for (const size of [PHONE, DESKTOP]) test(`seven people get the right relations (${size.width})`, () => device({ size }, async page => {
  await toPeople(page);
  for (const [k, [name, year]] of Object.entries(SEVEN)) { await page.fill('#person-' + k, name); await page.fill(`#person-${k}-year`, year); }
  await page.click('#create-go'); await screen(page, 'code');
  const data = await treeIn(await open(page));
  assert.equal(data.persons.p1.name, 'Anna Rossi');
  const kin = await page.evaluate(() => {
    const by = n => Object.values(window.eval('data').persons).find(p => p.name === n).id, up = n => window.eval('kin')(by(n)).parents.map(i => window.eval('data').persons[i].name).sort();
    return [up('Anna Rossi'), up('Carla Verdi'), up('Mario Rossi'), up('Ida Neri')];
  });
  assert.deepEqual(kin, [['Carla Verdi', 'Mario Rossi'], ['Ida Neri', 'Ugo Verdi'], ['Pietro Rossi', 'Rosa Blu'], []]);
  assert.deepEqual(Object.values(data.persons).map(p => p.birth ?? '').sort(), ['', '1919', '1920', '1925', '1950', '1955', '1985']);
  assert.equal(data.nextP, 8); assert.equal(data.nextU, 4);
}));

test('firstTree makes only who has a name', () => device({}, async page => {
  await goto(page, '?invito=' + await invite()); await screen(page, 'family');
  const none = { name: ' ', birth: '' };
  const trees = await page.evaluate(none => [
    firstTree({ me: { name: 'A', birth: '' }, mother: none, father: { name: 'B', birth: ' 1950 ' }, grandparents: [none, none, { name: 'C', birth: '' }, none] }),
    firstTree({ me: { name: 'A' } }),
  ], none);
  assert.deepEqual(trees[0].unions, [{ id: 'u1', partners: ['p2'], children: ['p1'] }, { id: 'u2', partners: ['p3'], children: ['p2'] }]);
  assert.deepEqual(trees[0].persons.p2, { id: 'p2', name: 'B', birth: '1950' });
  assert.deepEqual(Object.keys(trees[1].persons), ['p1']);
}));

test('the page of an invitation names no family and loads no tree', () => device({}, async page => {
  await page.route('**/js/boot.js*', async r => { await new Promise(ok => setTimeout(ok, 300)); r.continue(); });
  const wait = goto(page, '?invito=' + await invite());
  await page.waitForFunction(() => typeof hideFamily === 'function');
  assert.doesNotMatch(await page.evaluate(() => document.title + document.querySelector('.lock h1').textContent), /Caramaschi/);
  await wait; await screen(page, 'family');
  assert.doesNotMatch(await page.evaluate(() => document.title + document.body.innerText + document.querySelector('header').textContent), /Caramaschi/);
  assert.deepEqual(calls.map(c => c.name), ['check_invite']);
  assert.deepEqual(Object.keys(calls[0].args), ['p_invite']);
}));

test('each outcome of an invitation has its own words', () => device({}, async page => {
  const used = await invite(), old = await invite();
  await db.sql(`update family_private.invites set used_at = now() where hash = sha256(convert_to($1, 'UTF8'))`, [used]);
  await db.sql(`update family_private.invites set expires_at = now() - interval '1 day' where hash = sha256(convert_to($1, 'UTF8'))`, [old]);
  const said = [];
  for (const c of [used, old, '0'.repeat(32)]) { await goto(page, '?invito=' + c); await screen(page, 'message'); said.push(await say(page)); }
  assert.match(said[0], /già stato usato/); assert.match(said[1], /scaduto/); assert.match(said[2], /non è valido/);
  assert.equal(await page.isVisible('#lock-input'), false);
  await goto(page, '?invito=' + await invite()); await screen(page, 'family');
}));

for (const query of ['?invito=', '?invito', '?invi', '?invito=abc123', '?invito=' + 'a'.repeat(33)]) test(`an invitation cut short (${query.slice(0, 20)}) says so`, () => device({}, async page => {
  await goto(page, query); await screen(page, 'message');
  assert.match(await say(page), /Il link non è completo/);
  assert.deepEqual(calls, []);
}));

test('a link changed on its way still opens the invitation', () => device({}, async page => {
  const c = await invite();
  for (const query of ['?Invito=' + c, '?invito%3D' + c, '?x=1&amp;invito=' + c, `?invito=${c}.`, `?invito=${c}&fbclid=IwAR0`]) {
    await goto(page, query); await screen(page, 'family');
    assert.equal(calls.at(-1).args.p_invite, c, query);
  }
  await goto(page, '?utm_campaign=invito'); await page.waitForSelector('#lock:not(.waiting) #lock-input');
}));

test('without a connection the invitation can be tried again', () => device({}, async page => {
  override = () => ({ status: 503, body: { message: 'x' } });
  await goto(page, '?invito=' + await invite()); await screen(page, 'message');
  assert.match(await say(page), /riprova/i);
  override = null;
  await page.click('#create-retry'); await screen(page, 'family');
}));

test('invitations can be turned off', () => device({ at: closed }, async page => {
  await goto(page, '?invito=' + await invite(), closed); await screen(page, 'message');
  assert.equal(await say(page), 'Gli inviti non sono ancora attivi.');
  assert.deepEqual(calls, []);
}));

test('without a contact the notice sends people to whoever invited them', () => device({ at: unnamed }, async page => {
  await goto(page, '?invito=' + await invite(), unnamed); await screen(page, 'family');
  const text = await page.evaluate(() => { openNotice(); return document.getElementById('notice').textContent; });
  assert.match(text, /gestiti da chi ha mandato l’invito a creare l’albero\. A questa persona/);
  assert.match(text, /i tuoi dati a chi ha mandato l’invito a creare l’albero\./);
  assert.doesNotMatch(text, /@|undefined/);
}));

test('problems of the first step are told beside their field', () => device({}, async page => {
  await goto(page, '?invito=' + await invite()); await screen(page, 'family');
  await fillFamily(page, { name: ' ', password: '', notice: false });
  assert.match(await error(page, 'create-name'), /nome della famiglia/);
  assert.match(await error(page, 'create-pw'), /password/);
  assert.match(await error(page, 'create-notice'), /spunta/);
  assert.equal(await focused(page), 'create-name');
  for (const [password, say] of [['nove-car.', /almeno 10/], ['  nove-car.  ', /almeno 10/], ['à'.repeat(37), /troppo lunga/], ['😀'.repeat(19), /troppo lunga/], ['😀'.repeat(9), /almeno 10/]]) {
    await fillFamily(page, { password });
    assert.match(await error(page, 'create-pw'), say, password);
    assert.equal(await focused(page), 'create-pw');
  }
  await fillFamily(page, { again: PASSWORD + 'x' });
  assert.equal(await error(page, 'create-pw'), '');
  assert.match(await error(page, 'create-pw2'), /non sono uguali/);
  await fillFamily(page, { name: 'x'.repeat(61) });
  assert.match(await error(page, 'create-name'), /60/);
  assert.equal(await page.inputValue('#create-name'), 'x'.repeat(61));
  assert.deepEqual(await page.evaluate(() => ['😀'.repeat(18), 'a'.repeat(72), 'a'.repeat(73), '123456789 '].map(p => passwordProblem(p) === '')), [true, true, false, false]);
  await fillFamily(page, { password: '😀'.repeat(18) }); await screen(page, 'people');
  assert.equal(sent('create_family').length, 0);
}));

test('problems of the second step are told beside their field', () => device({}, async page => {
  await toPeople(page);
  await page.click('#create-go');
  assert.match(await error(page, 'person-me'), /tuo nome/);
  await page.fill('#person-me', 'Anna Rossi');
  await page.fill('#person-gm1', 'Ida Neri');
  await page.fill('#person-gf2', 'Pietro Rossi');
  await page.click('#create-go');
  assert.match(await error(page, 'person-mother'), /mamma/);
  assert.match(await error(page, 'person-father'), /papà/);
  assert.equal(await focused(page), 'person-mother');
  await page.fill('#person-gf2', ''); await page.fill('#person-gm1', '');
  for (const year of ['85', '12/3/1985', '2999', 'boh']) {
    await page.fill('#person-me-year', year); await page.click('#create-go');
    assert.match(await error(page, 'person-me-year'), /quattro cifre/, year);
  }
  await page.fill('#person-me-year', ''); await page.fill('#person-father-year', '1950'); await page.click('#create-go');
  assert.match(await error(page, 'person-father'), /nome/);
  assert.equal(sent('create_family').length, 0);
  // back and forth nothing is lost
  await page.click('#create-back'); await screen(page, 'family');
  assert.equal(await page.inputValue('#create-pw2'), PASSWORD);
  await page.click('#create-next'); await screen(page, 'people');
  assert.equal(await page.inputValue('#person-me'), 'Anna Rossi');
}));

test('a double tap makes one call', () => device({}, async page => {
  await toPeople(page); await page.fill('#person-me', 'Anna Rossi');
  const before = await families();
  override = async name => { if (name === 'create_family') await new Promise(ok => setTimeout(ok, 200)); };
  await page.evaluate(() => { const b = document.getElementById('create-go'); b.click(); b.click(); b.form.requestSubmit(); });
  await screen(page, 'code');
  assert.deepEqual([sent('create_family').length, await families() - before], [1, 1]);
}));

// the tree is made, but its answer never arrives
const loseAnswer = async (name, args) => {
  if (name !== 'create_family') return null;
  override = null; await db.rpc(name, args);
  return { status: 504, body: { message: 'timeout' } };
};
const failed = page => page.waitForFunction(() => document.querySelector('.create [role=alert]').textContent);
// the call never reaches the database
async function neverArrives(page) {
  await page.route('**/rpc/create_family', r => r.abort(), { times: 1 });
  await page.click('#create-go'); await failed(page);
}
const DIFFERS = /quello che avevi scritto in un tentativo precedente/, MAYBE = /potrebbe/;
const spoken = page => page.innerText('.create');
test('a lost answer: trying again gives the same tree, and says if it is not what was typed', () => device({}, async page => {
  await toPeople(page); await page.fill('#person-me', 'Anna Rossi');
  const before = await families();
  override = loseAnswer;
  await page.click('#create-go'); await failed(page);
  assert.equal(await page.inputValue('#person-me'), 'Anna Rossi');
  await page.fill('#person-me', 'Anna Maria Rossi');
  await page.click('#create-go'); await screen(page, 'code');
  assert.match(await spoken(page), DIFFERS);
  assert.equal(new Set(sent('create_family').map(c => c.args.p_recovery)).size, 1);
  assert.equal(await page.evaluate(() => familyUrl('', making.id)), await page.textContent('.create .link'));
  await open(page);
  assert.equal(await families() - before, 1);
}));

test('a lost answer and nothing changed: nothing is said about it', () => device({}, async page => {
  await toPeople(page); await page.fill('#person-me', 'Anna Rossi'); await page.fill('#person-mother', 'Carla Verdi'); await page.fill('#person-me-year', '1985');
  override = loseAnswer;
  await page.click('#create-go'); await failed(page);
  await page.click('#create-go'); await screen(page, 'code');
  assert.doesNotMatch(await spoken(page), /tentativo/);
}));

test('another family name after a lost answer is noticed too', () => device({}, async page => {
  await toPeople(page); await page.fill('#person-me', 'Anna Rossi');
  override = loseAnswer;
  await page.click('#create-go'); await failed(page);
  await page.click('#create-back'); await screen(page, 'family'); await fillFamily(page, { name: 'Rossi Verdi' }); await screen(page, 'people');
  await page.click('#create-go'); await screen(page, 'code');
  assert.match(await spoken(page), DIFFERS);
}));

for (const edited of [false, true]) test(`a first call that never arrived${edited ? ', then a change' : ''}: the tree is what is on screen, and nothing is said`, () => device({}, async page => {
  await toPeople(page); await page.fill('#person-me', 'Anna Rossi');
  await neverArrives(page);
  if (edited) await page.fill('#person-me', 'Anna Maria Rossi');
  await page.click('#create-go'); await screen(page, 'code');
  assert.doesNotMatch(await spoken(page), /tentativo/);
  assert.equal((await treeIn(await open(page))).persons.p1.name, edited ? 'Anna Maria Rossi' : 'Anna Rossi');
}));

test('the first never arrived, the second was made, the third asks for the first again', () => device({}, async page => {
  await toPeople(page); await page.fill('#person-me', 'Anna Rossi');
  await neverArrives(page);
  await page.fill('#person-me', 'Bice Rossi'); override = loseAnswer;
  await page.click('#create-go'); await page.waitForFunction(() => !making.busy); await failed(page);
  await page.fill('#person-me', 'Anna Rossi');
  await page.click('#create-go'); await screen(page, 'code');
  assert.match(await spoken(page), DIFFERS);
}));

test('when the saved tree cannot be read, the words are conditional', () => device({}, async page => {
  await toPeople(page); await page.fill('#person-me', 'Anna Rossi');
  await neverArrives(page);
  override = name => name === 'get_tree' ? { status: 503, body: { message: 'x' } } : null;
  await page.click('#create-go'); await screen(page, 'code');
  assert.match(await spoken(page), MAYBE); assert.doesNotMatch(await spoken(page), DIFFERS);
}));

test('never arrived, and meanwhile another device used the invitation', () => device({}, async page => {
  const c = await toPeople(page); await page.fill('#person-me', 'Anna Rossi');
  await neverArrives(page);
  const { status } = await db.rpc('create_family', { p_invite: c, p_name: 'Altri', p_password: 'quella degli altri', p_recovery: 'A'.repeat(20), p_data: { persons: { p1: { id: 'p1', name: 'Zeno' } }, unions: [] }, p_notice: 'prova' });
  assert.equal(status, 200);
  await page.click('#create-go'); await screen(page, 'again');
  const text = await spoken(page);
  assert.match(text, /Se l’hai usato tu/); assert.match(text, /qualcun altro/); assert.ok(text.includes(CONTACT.name) && text.includes(CONTACT.email));
  await page.fill('#create-again', PASSWORD); await page.click('#create-find');
  await page.waitForFunction(() => document.getElementById('create-again').getAttribute('aria-invalid') === 'true');
  assert.match(await error(page, 'create-again'), /non trovo/);
}));

test('a call without an answer gives up after 30 seconds, and can be tried again', () => device({}, async page => {
  await page.clock.install();
  await toPeople(page); await page.fill('#person-me', 'Anna Rossi');
  const before = await families();
  let answer; const wait = new Promise(ok => { answer = ok; });
  override = async name => { if (name === 'create_family') await wait; };
  await page.click('#create-go');
  await page.clock.runFor(29000);
  assert.equal(await general(page), ''); assert.equal(await page.getAttribute('#create-go', 'aria-disabled'), 'true');
  await page.clock.runFor(1500); await failed(page);
  assert.match(await general(page), /collegarmi/);
  assert.equal(await page.inputValue('#person-me'), 'Anna Rossi');
  override = null; answer();
  await page.click('#create-go'); await screen(page, 'code');
  assert.equal(await families() - before, 1);
}));

test('the code screen comes back in a new tab until the code is saved, then only the tree', () => device({}, async page => {
  const c = await toPeople(page); await page.fill('#person-me', 'Anna Rossi');
  await page.click('#create-go'); await screen(page, 'code');
  const shown = await code(page), link = await page.textContent('.create .link'), context = page.context();
  const reopen = async old => { const p = await context.newPage(); await old.close(); await goto(p, '?invito=' + c); return p; };
  let tab = await reopen(page); await screen(tab, 'code');
  assert.deepEqual([await code(tab), await tab.textContent('.create .link')], [shown, link]);
  // without the password on the device it is asked
  await tab.evaluate(() => { const k = Object.keys(localStorage).find(x => x.startsWith('albero_password_2')); localStorage.removeItem(k); });
  tab = await reopen(tab); await screen(tab, 'again');
  await tab.fill('#create-again', PASSWORD); await tab.click('#create-find'); await screen(tab, 'code');
  await tab.check('#create-saved');
  tab = await reopen(tab); await screen(tab, 'ready');
  assert.equal(await tab.textContent('.create .link'), link);
  assert.ok(!(await stored(tab)).join().includes(shown.replaceAll('-', '')));
  await tab.click('#create-open'); await tab.waitForSelector('body:not(.locked) #inner > *', { state: 'attached' });
  // "Dimentica la password" takes this family's entry away, and no other
  await tab.evaluate(() => { localStorage['albero_creazione:altra'] = '{"id":"f-0000000000000000"}'; wipeDevice(); });
  assert.deepEqual(Object.keys(JSON.parse((await stored(tab))[1])), ['albero_creazione:altra']);
}));

test('a second tab of the same invitation does not lose the code of the first', () => device({}, async page => {
  const c = await toPeople(page); await page.fill('#person-me', 'Anna Rossi');
  const other = await page.context().newPage(); await toPeople(other, {}, c); await other.fill('#person-me', 'Bice Rossi');
  await page.click('#create-go'); await screen(page, 'code');
  await other.click('#create-go'); await screen(other, 'code');
  assert.equal(await code(other), await code(page));
}));

test('led to a tree already made in another tab, the page says whose name and password count', () => device({}, async page => {
  const c = await toPeople(page); await page.fill('#person-me', 'Anna Rossi');
  const other = await page.context().newPage(); await toPeople(other, { name: 'Verdi' }, c); await other.fill('#person-me', 'Bice Verdi');
  await page.click('#create-go'); await screen(page, 'code');
  assert.ok(!(await page.innerText('.create')).includes('altra scheda'));
  await other.click('#create-go'); await screen(other, 'code');
  const ELSEWHERE = 'L’albero era già stato creato in un’altra scheda: valgono il nome e la password scritti lì.';
  assert.ok((await other.innerText('.create')).includes(ELSEWHERE));
  const third = await page.context().newPage(); await goto(third, '?invito=' + c); await screen(third, 'code');
  assert.ok(!(await third.innerText('.create')).includes(ELSEWHERE), 'nothing was typed in this one');
}));

const entry = (page, c) => page.evaluate(k => JSON.parse(localStorage.getItem(k)), 'albero_creazione:' + c);
const another = async (page, c) => { const p = await page.context().newPage(); await goto(p, '?invito=' + c); return p; };
async function findAndSave(page) {
  await screen(page, 'again'); await page.fill('#create-again', PASSWORD); await page.click('#create-find');
  await screen(page, 'code'); await page.check('#create-saved');
}
test('a code confirmed in another tab is not stored again', () => device({}, async page => {
  const c = await toPeople(page); await page.fill('#person-me', 'Anna Rossi');
  override = loseAnswer;
  await page.click('#create-go'); await failed(page);
  await findAndSave(await another(page, c));
  await page.waitForFunction(k => JSON.parse(localStorage.getItem(k))?.id, 'albero_creazione:' + c);   // what one tab writes reaches the other a moment later
  const saved = await entry(page, c); assert.deepEqual(Object.keys(saved), ['id']);
  await page.click('#create-go'); await screen(page, 'ready');
  assert.deepEqual(await entry(page, c), saved);
}));

test('nor when it is confirmed while this tab waits for its answer', () => device({}, async page => {
  const c = await toPeople(page); await page.fill('#person-me', 'Anna Rossi');
  let answer; const wait = new Promise(ok => { answer = ok; });
  override = async (name, args) => { if (name !== 'create_family') return null; override = null; const r = await db.rpc(name, args); await wait; return r; };
  await page.click('#create-go');
  while (await db.rpc('check_invite', { p_invite: c }).then(r => r.body) !== 'used') await new Promise(ok => setTimeout(ok, 20));
  await findAndSave(await another(page, c));
  const saved = await entry(page, c);
  answer(); await screen(page, 'ready');
  assert.deepEqual(await entry(page, c), saved);
}));

test('a tab refused earlier does not take away the code of the tab that made the tree', () => device({}, async page => {
  const c = await toPeople(page); await page.fill('#person-me', 'Anna Rossi');
  override = name => name === 'create_family' ? { status: 400, body: { message: 'tree_too_big' } } : null;
  await page.click('#create-go'); await failed(page);
  assert.equal(await entry(page, c), null);
  override = null;
  const other = await page.context().newPage(); await toPeople(other, {}, c); await other.fill('#person-me', 'Bice Rossi');
  await other.click('#create-go'); await screen(other, 'code');
  const shown = await code(other), saved = await entry(other, c);
  await page.click('#create-go'); await screen(page, 'code');
  assert.equal(await code(page), shown);
  assert.deepEqual(await entry(page, c), saved);
  await other.close();
  const again = await another(page, c); await screen(again, 'code'); assert.equal(await code(again), shown);
}));

test('"Dimentica la password" warns about a code not yet confirmed, and only then', () => device({}, async page => {
  const c = await toPeople(page); await page.fill('#person-me', 'Anna Rossi');
  await page.click('#create-go'); await screen(page, 'code');
  const asked = id => page.evaluate(i => { let t; window.confirm = m => { t = m; return false; }; forgetDevice(); return t; }, id);
  const made = await entry(page, c);
  await goto(page, '?f=' + made.id); await page.waitForSelector('body:not(.locked) #inner > *', { state: 'attached' });
  assert.match(await asked(), /codice di recupero/);
  assert.deepEqual(await entry(page, c), made);
  await page.evaluate(([k, id]) => { localStorage[k] = JSON.stringify({ id }); localStorage['albero_creazione:altra'] = '{"id":"f-0000000000000000","code":"x"}'; localStorage['albero_creazione:rotta'] = '{'; }, ['albero_creazione:' + c, made.id]);
  assert.doesNotMatch(await asked(), /codice di recupero/);
  await page.evaluate(() => wipeDevice());
  assert.deepEqual([await entry(page, c), await page.evaluate(() => localStorage['albero_creazione:altra'] !== undefined)], [null, true]);
}));

test('the Back button of the browser goes between the steps and keeps everything', () => device({}, async page => {
  await toPeople(page); await page.fill('#person-me', 'Anna Rossi');
  await page.goBack(); await screen(page, 'family');
  assert.deepEqual([await page.inputValue('#create-name'), await page.inputValue('#create-pw'), await page.isChecked('#create-notice')], ['Rossi', PASSWORD, true]);
  await page.goForward(); await screen(page, 'people');
  assert.equal(await page.inputValue('#person-me'), 'Anna Rossi');
  // what became wrong meanwhile is not skipped by going forward
  await page.click('#create-back'); await screen(page, 'family');
  await page.fill('#create-pw', 'corta'); await page.goForward();
  await page.waitForFunction(() => document.getElementById('create-pw').getAttribute('aria-invalid') === 'true');
  await fillFamily(page); await screen(page, 'people');
  await page.evaluate(() => { const b = document.getElementById('create-back'); b.click(); b.click(); }); await screen(page, 'family');
  await page.click('#create-next'); await screen(page, 'people');
  // once the tree is made, Back does not lead to the forms
  await page.click('#create-go'); await screen(page, 'code'); const shown = await code(page);
  await page.goBack(); await page.waitForTimeout(100);
  assert.equal(await code(page), shown);
}));

test('a copy that fails is not shown as a success', () => device({ init: () => {
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => { throw new Error('no'); } } });
  document.execCommand = () => false;
} }, async page => {
  await toPeople(page); await page.fill('#person-me', 'Anna Rossi'); await page.click('#create-go'); await screen(page, 'code');
  await page.click('#create-copy');
  await page.waitForFunction(() => /Non riesco a copiare/.test(document.getElementById('create-done').textContent));
  assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById('create-done')).color), 'rgb(154, 47, 28)');
}));

test('a lost answer and another password: the first one is asked', () => device({}, async page => {
  await toPeople(page); await page.fill('#person-me', 'Anna Rossi');
  override = loseAnswer;
  await page.click('#create-go');
  await page.waitForFunction(() => document.querySelector('.create [role=alert]').textContent);
  await page.click('#create-back'); await screen(page, 'family'); await fillFamily(page, { password: 'tutta un’altra' });
  await page.click('#create-go'); await screen(page, 'again');
  await page.fill('#create-again', PASSWORD); await page.click('#create-find'); await screen(page, 'code');
}));

test('a lost answer and a reload: the same password leads to the same tree and code', () => device({}, async page => {
  const c = await toPeople(page); await page.fill('#person-me', 'Anna Rossi');
  const before = await families();
  await page.route('**/rpc/create_family', async r => { await r.fetch(); await r.abort(); });
  await page.click('#create-go');
  await page.waitForFunction(() => /collegarmi/.test(document.querySelector('.create [role=alert]').textContent));
  await page.unroute('**/rpc/create_family');
  const made = sent('create_family')[0].args.p_recovery;
  await page.reload(); await screen(page, 'again');
  await page.click('#create-find');
  assert.match(await error(page, 'create-again'), /password/);
  await page.fill('#create-again', 'sbagliata-di-certo'); await page.click('#create-find');
  await page.waitForFunction(() => document.getElementById('create-again').getAttribute('aria-invalid') === 'true');
  assert.match(await error(page, 'create-again'), /non trovo/);
  await page.fill('#create-again', ` ${PASSWORD} `); await page.click('#create-find'); await screen(page, 'code');
  assert.equal((await code(page)).replaceAll('-', ''), made);
  // the code stays until it is saved, and not after
  await page.reload(); await screen(page, 'code');
  assert.equal((await code(page)).replaceAll('-', ''), made);
  await page.check('#create-saved');
  await page.reload(); await screen(page, 'ready');
  assert.ok(!(await page.innerText('.create')).includes(made.slice(0, 4)));
  await page.click('#create-open');
  await page.waitForSelector('body:not(.locked) #inner > *', { state: 'attached' });
  assert.deepEqual([await families() - before, await page.evaluate(() => me)], [1, 'p1']);
  // somebody else opens the same invitation
  await page.evaluate(() => localStorage.clear());
  await goto(page, '?invito=' + c); await screen(page, 'message');
  assert.match(await say(page), /già stato usato/);
}));

test('without any storage a tree can still be made, and a retry finds it', () => device({ init: () => {
  for (const s of ['sessionStorage', 'localStorage']) Object.defineProperty(window, s, { get() { throw new Error('denied'); } });
} }, async page => {
  await toPeople(page); await page.fill('#person-me', 'Anna Rossi');
  const before = await families();
  override = loseAnswer;
  await page.click('#create-go');
  await page.waitForFunction(() => document.querySelector('.create [role=alert]').textContent);
  await page.click('#create-go'); await screen(page, 'code');
  await page.check('#create-saved'); await page.click('#create-open');
  await page.waitForSelector('#lock:not(.waiting) #lock-input');   // nothing could be kept: the password is asked
  assert.equal(await families() - before, 1);
}));

test('each refusal is told plainly and keeps what was typed', () => device({}, async page => {
  const c = await toPeople(page); await page.fill('#person-me', 'Anna Rossi');
  const refuse = async message => { override = name => name === 'create_family' ? { status: 400, body: { message } } : null; await page.click('#create-go'); };
  const alerted = async re => { await page.waitForFunction(s => new RegExp(s).test(document.querySelector('.create [role=alert]')?.textContent), re.source); };
  await refuse('tree_too_big'); await alerted(/troppo pesante/);
  await refuse('boom'); await alerted(/Qualcosa non ha funzionato/);
  await refuse('invalid_password'); await screen(page, 'family');
  assert.match(await error(page, 'create-pw'), /password/);
  await page.click('#create-next'); await screen(page, 'people');
  await refuse('invalid_family'); await screen(page, 'family');
  assert.match(await error(page, 'create-name'), /nome/);
  assert.equal(await page.inputValue('#create-pw'), PASSWORD);
  await page.click('#create-next'); await screen(page, 'people');
  assert.equal(await page.inputValue('#person-me'), 'Anna Rossi');
  // a name that only the database refuses
  await page.click('#create-back'); await screen(page, 'family'); await fillFamily(page, { name: 'Ros\u200bsi' }); await screen(page, 'people');
  override = null; await page.click('#create-go'); await screen(page, 'family');
  assert.match(await error(page, 'create-name'), /nome/);
  await fillFamily(page); await screen(page, 'people');
  await db.sql(`update family_private.invites set expires_at = now() where hash = sha256(convert_to($1, 'UTF8'))`, [c]);
  await page.click('#create-go'); await alerted(/scaduto/);
  assert.equal(await page.inputValue('#person-me'), 'Anna Rossi');
}));

test('the names are shown letter by letter, and the contact too', () => device({}, async page => {
  await goto(page, '?invito=' + await invite()); await screen(page, 'family');
  await page.click('#create-read');
  const text = await page.innerText('#notice');
  for (const said of [CONTACT.name, CONTACT.email, 'Supabase', 'Irlanda', 'GitHub', 'Google', 'Garante', 'minorenni', '2027-01', '30 salvataggi', '300 modifiche', 'domande che hai saltato', 'codice di recupero finché', 'funzioni attive', 'creazione non finita']) assert.ok(text.includes(said), said);
  assert.doesNotMatch(text, /voce|video|registrazion|bozza/i);
  assert.equal(await page.evaluate(() => document.querySelectorAll('#notice i').length), 0);
  await page.keyboard.press('Escape');
  await page.waitForSelector('#notice', { state: 'detached' });
  assert.equal(await focused(page), 'create-read');
  await fillFamily(page, { name: "D'Este <b>" }); await screen(page, 'people');
  await page.fill('#person-me', 'Anna <b>'); await page.click('#create-go'); await screen(page, 'code');
  await open(page);
  assert.equal(await page.textContent('header h1'), "Albero della Famiglia D'Este <b>");
}));

test('code and link are copied apart, and the link alone is shared', () => device({ init: () => {
  window.copied = []; window.shared = [];
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async t => { window.copied.push(t); } } });
  Object.defineProperty(navigator, 'share', { configurable: true, value: async d => { window.shared.push(d.text); } });
} }, async page => {
  await toPeople(page); await page.fill('#person-me', 'Anna Rossi'); await page.click('#create-go'); await screen(page, 'code');
  const shown = await code(page);
  await page.click('#create-copy');
  await page.waitForFunction(() => /copiato/i.test(document.getElementById('create-done').textContent));
  await page.click('#create-share');
  const [copied, shared] = await page.evaluate(() => [window.copied, window.shared]);
  assert.deepEqual(copied, [shown]);
  assert.match(shared[0], /\/\?f=f-[0-9a-f]{16}$/);
  assert.ok(!shared[0].includes(shown));
}));

test('with the keyboard alone', () => device({ size: DESKTOP }, async page => {
  const to = async id => { for (let i = 0; i < 30 && await focused(page) !== id; i++) await page.keyboard.press('Tab'); assert.equal(await focused(page), id); };
  const write = async (id, text) => { await to(id); await page.keyboard.type(text); };
  await goto(page, '?invito=' + await invite()); await screen(page, 'family');
  assert.equal(await focused(page), 'create-title');
  await write('create-name', 'Rossi'); await write('create-pw', PASSWORD); await write('create-pw2', PASSWORD);
  await to('create-notice'); await page.keyboard.press('Space');
  await to('create-next'); await page.keyboard.press('Enter'); await screen(page, 'people');
  assert.equal(await focused(page), 'create-title');
  await write('person-me', 'Anna Rossi');
  await page.keyboard.press('Enter');   // the "Go" key of a phone moves on: it must not make the tree
  assert.equal(await focused(page), 'person-me-year');
  await to('create-go'); await page.keyboard.press('Enter'); await screen(page, 'code');
  assert.equal(await focused(page), 'create-title');
  await to('create-saved'); await page.keyboard.press('Space');
  await to('create-open'); await page.keyboard.press('Enter');
  await page.waitForSelector('body:not(.locked) #inner > *', { state: 'attached' });
}));

test('it fits a small phone with large text', () => device({ size: { width: 360, height: 640 } }, async page => {
  const fits = async what => {
    const r = await page.evaluate(() => {
      const wide = [...document.querySelectorAll('.create, .create *')].filter(e => { const b = e.getBoundingClientRect(); return b.width && (b.right > 360.5 || b.left < -.5); }).map(e => e.id || e.className || e.tagName);
      const small = [...document.querySelectorAll('.create input:not([type=checkbox])')].filter(e => parseFloat(getComputedStyle(e).fontSize) < 16).length;
      const unnamed = [...document.querySelectorAll('.create input')].filter(e => !e.labels.length).length;
      return [wide, small, unnamed, document.getElementById('lock').scrollWidth <= 360];
    });
    assert.deepEqual(r, [[], 0, 0, true], what);
  };
  for (const big of ['100%', '200%']) {
    await goto(page, '?invito=' + await invite()); await screen(page, 'family');
    await page.evaluate(s => { document.documentElement.style.fontSize = s; }, big);
    await fits('family ' + big);
    await fillFamily(page); await screen(page, 'people'); await fits('people ' + big);
    await page.fill('#person-me', 'Anna Rossi'); await page.click('#create-go'); await screen(page, 'code'); await fits('code ' + big);
  }
}));

test('the recovery code is 20 characters, each as likely as the others', () => device({}, async page => {
  await goto(page, '?invito=' + await invite()); await screen(page, 'family');
  const { codes, seen } = await page.evaluate(() => {
    const codes = Array.from({ length: 2000 }, newRecoveryCode), seen = {};
    for (const c of codes) for (const x of c) seen[x] = (seen[x] || 0) + 1;
    return { codes, seen };
  });
  assert.equal(new Set(codes).size, 2000);
  assert.ok(codes.every(c => /^[A-HJ-NP-Z2-9]{20}$/.test(c)));
  assert.equal(Object.keys(seen).length, 32);
  assert.ok(Object.values(seen).every(n => n > 1000 && n < 1500), JSON.stringify(seen));   // 1250 on average
}));
