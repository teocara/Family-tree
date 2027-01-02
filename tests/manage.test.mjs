// A family changes its name or password, or deletes its tree, with the recovery
// code. A real local database answers; every family here is invented.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { serve } from './serve.mjs';
import { HOME_PASSWORD, startDb } from './db.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('..', import.meta.url));
const PHONE = { width: 390, height: 844 }, DESKTOP = { width: 1280, height: 800 };
const PASSWORD = 'minestra di prova', NEW = 'polenta di prova';
const CODE = 'ABCDEFGHJKLMNPQRSTUV', TYPED = ' abcd-efgh jklm–npqr-STUV ', WRONG = 'ABCD-EFGH-JKLM-NPQR-STUW';
const CONTACT = { name: 'Gestore <i>Prova</i>', email: 'prova@example.org' };
const CHANGED = 'La password è cambiata, oppure l’albero è stato cancellato. Se hai la password nuova, scrivila qui.';
const DELETED = 'L’albero è stato cancellato.';

const tree = () => ({
  persons: { p1: { id: 'p1', name: 'Anna Este', birth: '1985' }, p2: { id: 'p2', name: 'Berto Este', birth: '1950' } },
  unions: [{ id: 'u1', partners: ['p2'], children: ['p1'] }], nextP: 3, nextU: 2,
});

let db, site, closed, browser, override = null, calls = [];
const rpc = async (name, args) => {
  calls.push({ name, args });
  return await override?.(name, args) ?? db.rpc(name, args);
};
before(async () => {
  db = await startDb();
  site = await serve({ root, rpc, config: url => ({ SITE_URL: url + '/', CONTACT }) });
  closed = await serve({ root, rpc });
  browser = await chromium.launch();
});
after(async () => { await browser?.close(); await site?.close(); await closed?.close(); await db?.stop(); });

const sent = name => calls.filter(c => c.name === name);
const OFFLINE = { status: 503, body: { message: 'offline' } };
// the database does its work, and the answer is lost on the way
const loseAnswer = which => async (name, args) => { if (name !== which) return null; override = null; await db.rpc(name, args); return OFFLINE; };
async function newFamily(name = 'Rossi') {
  const [{ link }] = await db.sql(`select family_private.new_invite('prova') as link`);
  const { status, body } = await db.rpc('create_family', { p_invite: link.split('invito=')[1], p_name: name, p_password: PASSWORD,
    p_recovery: CODE, p_data: tree(), p_notice: 'prova' });
  assert.equal(status, 200, JSON.stringify(body));
  return body;
}
const exists = async id => (await db.sql('select 1 from public.trees where id = $1', [id])).length === 1;
const nameOf = async id => (await db.sql('select name from family_private.families where tree_id = $1', [id]))[0].name;
const accepts = async (id, p_password) => (await db.rpc('get_tree_version', { p_id: id, p_password })).status === 200;

async function device({ size = DESKTOP, where = 'site' } = {}, body) {
  const at = { site, closed }[where];
  override = null; calls = [];
  const problems = [], contexts = [];
  const open = async () => {
    const context = await browser.newContext({ viewport: size, reducedMotion: 'reduce', locale: 'it-IT', serviceWorkers: 'block' });
    contexts.push(context);
    await context.route(u => u.origin !== at.url, route => {
      const u = new URL(route.request().url());
      if (/^fonts\./.test(u.hostname)) return route.fulfill({ status: 200, contentType: 'text/css', body: '' });
      if (u.protocol === 'data:' || u.protocol === 'blob:') return route.continue();
      problems.push('request outside the local server: ' + u.origin);
      return route.abort();
    });
    const page = await context.newPage();
    page.on('pageerror', e => problems.push(e.message));
    page.on('console', m => { if (m.text().toUpperCase().replace(/[^A-Z0-9]/g, '').includes(CODE)) problems.push('the code was logged'); });
    page.on('dialog', d => { problems.push('dialog: ' + d.type() + ' ' + d.message()); d.accept(); });
    page.setDefaultTimeout(8000);
    return page;
  };
  try { await body(await open(), open); assert.deepEqual(problems, []); } finally { for (const c of contexts) await c.close(); }
}
const goto = (page, query = '', hash = '', at = site) => page.goto(at.url + '/index.html' + query + hash);
const opened = page => page.waitForSelector('body:not(.locked) #inner > *', { state: 'attached' });
const locked = page => page.waitForSelector('#lock:not(.waiting) #lock-input', { state: 'visible' });
async function enter(page, id, password = PASSWORD, at = site) {
  await goto(page, id && '?f=' + id, '', at); await locked(page);
  await page.fill('#lock-input', password); await page.click('#lock-go'); await opened(page);
}
const manage = async (page, part) => {
  await page.evaluate(() => showSection('gestisci'));
  await page.waitForSelector('#extra.open .manage');
  if (part) await page.click(`#manage-${part} summary`);
};
const error = (page, id) => page.evaluate(i => document.getElementById(i + '-err').textContent, id);
const title = page => page.textContent('header h1');
const stored = page => page.evaluate(() => ({ ...localStorage }));
const idle = page => page.waitForFunction(() => !making.busy);
const press = async (page, id) => { await page.click('#' + id); await idle(page); };
// nothing with the code stays anywhere in the page or on the device
const hasCode = page => page.evaluate(c => {
  const all = [...document.querySelectorAll('input,textarea')].map(e => e.value).concat(document.documentElement.outerHTML, JSON.stringify({ ...localStorage }), JSON.stringify({ ...sessionStorage }), location.href);
  return all.some(t => t.toUpperCase().replace(/[^A-Z0-9]/g, '').includes(c));
}, CODE);
const fillDelete = async (page, { code = TYPED, name = 'rossi' } = {}) => { await page.fill('#delete-code', code); await page.fill('#delete-name', name); };
const gone = page => page.waitForFunction(t => document.body.classList.contains('locked') && $id('lock-say').textContent.startsWith(t), DELETED);

test('the first family has neither the page, nor the button, nor the entry in the menu', () => device({ size: PHONE }, async page => {
  await goto(page, '', '#gestisci'); await locked(page);
  await page.fill('#lock-input', HOME_PASSWORD); await page.click('#lock-go'); await opened(page);
  assert.equal(await page.evaluate(() => findSection('gestisci') === undefined && sectionOpen() === null), true);
  assert.equal(await page.evaluate(() => getComputedStyle($id('manage-open')).display), 'none');
  await page.evaluate(() => { closePick(); navTo('altro'); });
  assert.doesNotMatch(await page.innerText('#sheet'), /Gestisci/);
}));

test('another family finds it in the bar and in "Altro"', () => device({}, async page => {
  const id = await newFamily(); await enter(page, id);
  await page.click('#manage-open');
  assert.equal(await page.evaluate(() => sectionOpen() + location.hash), 'gestisci#gestisci');
  assert.ok((await page.innerText('.manage')).includes(`${site.url}/?f=${id}`));
  assert.doesNotMatch(await page.innerText('#extra'), /premium|piano|abbonamento/i);
  await page.click('#extra-close');
  await page.setViewportSize(PHONE);
  await page.evaluate(() => { me = 'p1'; navTo('altro'); });
  await page.click('#sheet-list button:has-text("Gestisci l’albero")');
  await page.waitForSelector('#extra.open .manage');
  assert.equal(await page.evaluate(() => $id('mnav').querySelector('[aria-current]').dataset.tab), 'altro');
  // a shared link leads to the tree, not to this page
  await page.evaluate(() => openShare());
  assert.equal(await page.textContent('#share-url'), `${site.url}/?f=${id}`);
}));

test('a new password: this device goes on, another one is asked for it', () => device({}, async (page, open) => {
  const id = await newFamily(), other = await open();
  await enter(page, id); await enter(other, id);
  await other.evaluate(() => { data.persons.p1.note = 'mia'; markDirty(); });
  await page.evaluate(() => { data.persons.p2.note = 'non salvata'; markDirty(); });
  await manage(page, 'password');
  await page.fill('#password-new', ` ${NEW} `); await page.fill('#password-again', NEW); await page.fill('#password-code', TYPED);
  await press(page, 'password-go');
  assert.deepEqual(sent('reset_password').map(c => c.args), [{ p_id: id, p_recovery: CODE, p_password: NEW }]);
  assert.match(await page.innerText('#manage-password .done'), /^Password cambiata\..*modifiche non salvate sono ancora qui/s);
  assert.deepEqual(await page.evaluate(() => [dirty, data.persons.p2.note, familyPw]), [true, 'non salvata', NEW]);
  assert.equal(await hasCode(page), false);
  assert.deepEqual(await page.evaluate(() => ['password-new', 'password-again', 'password-code'].map(i => $id(i).value)), ['', '', '']);
  assert.deepEqual([await accepts(id, PASSWORD), await accepts(id, NEW)], [false, true]);
  await page.evaluate(() => saveTree());
  assert.equal(await page.evaluate(() => dirty), false);
  await goto(page, '?f=' + id); await opened(page);              // still let in

  // the other, while open: the usual box, and its changes are kept
  const saving = other.evaluate(() => saveTree());
  await other.waitForSelector('#ov-pw.open');
  await other.fill('#pw-input', NEW); await other.click('#ov-pw button[type=submit]'); await saving;
  const { data } = (await db.rpc('get_tree', { p_id: id, p_password: NEW })).body;
  assert.deepEqual([data.persons.p1.note, data.persons.p2.note], ['mia', 'non salvata']);
  // and one that opens the tree later
  await other.evaluate(p => { localStorage['albero_password_2:' + TREE_ID] = p; }, PASSWORD);
  await goto(other, '?f=' + id); await locked(other);
  assert.equal(await other.textContent('#lock-err'), CHANGED);
  await other.fill('#lock-input', NEW); await other.click('#lock-go'); await opened(other);
}));

test('a password that does not fit is told beside its field, and nothing is sent', () => device({}, async page => {
  await enter(page, await newFamily()); await manage(page, 'password');
  const tryIt = async (pw, again, code) => { await page.fill('#password-new', pw); await page.fill('#password-again', again); await page.fill('#password-code', code); await press(page, 'password-go'); };
  await tryIt('corta', 'corta', CODE); assert.match(await error(page, 'password-new'), /almeno 10/);
  await tryIt('👪'.repeat(19), '👪'.repeat(19), CODE); assert.match(await error(page, 'password-new'), /troppo lunga/);
  await tryIt(NEW, NEW + 'x', CODE); assert.match(await error(page, 'password-again'), /non sono uguali/);
  await tryIt(NEW, NEW, ''); assert.match(await error(page, 'password-code'), /Scrivi il codice/);
  await tryIt(NEW, NEW, 'ABCD-EFGH'); assert.match(await error(page, 'password-code'), /20/);
  assert.equal(sent('reset_password').length, 0);
}));

test('a save under way ends before the password changes, and one asked meanwhile waits', () => device({}, async page => {
  const id = await newFamily(); await enter(page, id);
  let free; const wait = new Promise(ok => { free = ok; });
  override = async (name, args) => { if (name !== 'save_tree') return null; override = null; await wait; return db.rpc(name, args); };
  await page.evaluate(() => { data.persons.p1.note = 'prima'; markDirty(); window.first = saveTree(); });
  await manage(page, 'password');
  await page.fill('#password-new', NEW); await page.fill('#password-again', NEW); await page.fill('#password-code', CODE);
  await page.click('#password-go'); await page.waitForTimeout(200);
  assert.equal(sent('reset_password').length, 0);
  let answer; const late = new Promise(ok => { answer = ok; });
  override = async (name, args) => { if (name !== 'reset_password') return null; override = null; const r = await db.rpc(name, args); await late; return r; };
  free(); await page.evaluate(() => window.first);
  while (!sent('reset_password').length) await page.waitForTimeout(20);
  await page.evaluate(() => { data.persons.p1.note = 'dopo'; markDirty(); window.second = saveTree(); });
  await page.waitForTimeout(100); answer();
  await page.evaluate(() => window.second);
  assert.equal(await page.locator('#ov-pw.open').count(), 0);
  assert.deepEqual(await page.evaluate(() => [dirty, familyPw]), [false, NEW]);
  assert.equal((await db.rpc('get_tree', { p_id: id, p_password: NEW })).body.data.persons.p1.note, 'dopo');
}));

test('a lost answer to a new password is found out by asking with it', () => device({}, async page => {
  const id = await newFamily(); await enter(page, id); await manage(page, 'password');
  await page.fill('#password-new', NEW); await page.fill('#password-again', NEW); await page.fill('#password-code', CODE);
  override = name => name === 'reset_password' ? OFFLINE : null;       // never arrived
  await press(page, 'password-go');
  assert.match(await page.textContent('#manage-password [role=alert]'), /Riprova/);
  assert.deepEqual([await page.evaluate(() => familyPw), await page.inputValue('#password-code')], [PASSWORD, CODE]);
  override = loseAnswer('reset_password');
  await press(page, 'password-go');
  assert.match(await page.innerText('#manage-password .done'), /^Password cambiata/);
  assert.equal(await page.evaluate(() => familyPw), NEW);
}));

test('a new name is shown here at once, and elsewhere after Aggiorna', () => device({}, async (page, open) => {
  const id = await newFamily(), other = await open();
  await enter(page, id); await enter(other, id);
  await page.evaluate(() => { data.persons.p2.note = 'non salvata'; markDirty(); });
  await manage(page, 'name');
  await page.fill('#name-new', " Famiglia D'Este <b> "); await page.fill('#name-code', TYPED);
  await press(page, 'name-go');
  assert.equal(await nameOf(id), "D'Este <b>");
  assert.equal(await title(page), "Albero della Famiglia D'Este <b>");
  assert.match(await page.innerText('#manage-name .done'), /D'Este <b>/);
  assert.deepEqual([await hasCode(page), await page.evaluate(() => dirty)], [false, true]);
  assert.equal(JSON.parse((await stored(page))['albero_famiglia:' + id]).name, "D'Este <b>");
  assert.equal(await title(other), 'Albero della Famiglia Rossi');
  await manage(other, 'delete');
  await other.fill('#delete-code', 'abcd');
  await other.evaluate(() => refreshTree());
  assert.equal(await title(other), "Albero della Famiglia D'Este <b>");
  assert.match(await other.innerText('#manage-delete'), /D'Este <b>/);
  assert.equal(await other.inputValue('#delete-code'), 'abcd');      // drawn again, and nothing typed was lost
}));

test('a name that does not fit is told beside its field', () => device({}, async page => {
  const id = await newFamily(); await enter(page, id); await manage(page, 'name');
  for (const [name, says] of [['', /Scrivi il nome/], ['x'.repeat(61), /60/]]) {
    await page.fill('#name-new', name); await page.fill('#name-code', CODE); await press(page, 'name-go');
    assert.match(await error(page, 'name-new'), says);
  }
  assert.equal(sent('rename_family').length, 0);
  await page.fill('#name-new', 'Ros\u200bsi'); await press(page, 'name-go');
  assert.match(await error(page, 'name-new'), /Riscrivilo a mano/);
  assert.equal(await nameOf(id), 'Rossi');
}));

test('a wrong code changes nothing', () => device({}, async page => {
  const id = await newFamily(); await enter(page, id); await manage(page, 'name');
  const before = await stored(page);
  await page.click('#manage-password summary'); await page.click('#manage-delete summary');
  await page.fill('#name-new', 'Verdi'); await page.fill('#name-code', WRONG); await press(page, 'name-go');
  await page.fill('#password-new', NEW); await page.fill('#password-again', NEW); await page.fill('#password-code', WRONG); await press(page, 'password-go');
  await fillDelete(page, { code: WRONG }); await press(page, 'delete-go');
  for (const k of ['name', 'password', 'delete']) assert.match(await error(page, k + '-code'), /^Il codice non è stato accettato\./, k);
  assert.deepEqual([sent('rename_family').length, sent('reset_password').length, sent('delete_family').length], [1, 1, 1]);
  assert.deepEqual([await nameOf(id), await accepts(id, PASSWORD), await exists(id)], ['Rossi', true, true]);
  assert.deepEqual(await stored(page), before);
  assert.deepEqual(await page.evaluate(() => [document.body.classList.contains('locked'), familyPw, !!pollTimer]), [false, PASSWORD, true]);
}));

test('without the right name nothing is asked of the database', () => device({}, async page => {
  const id = await newFamily("D'Este"); await enter(page, id); await manage(page, 'delete');
  assert.match(await page.innerText('#manage-delete'), /Non si può annullare/);
  calls = [];
  for (const name of ['', 'Verdi', 'D Este', 'famiglia']) {
    await fillDelete(page, { name }); await press(page, 'delete-go');
    assert.notEqual(await error(page, 'delete-name'), '', name);
  }
  await fillDelete(page, { name: 'd’este', code: '' }); await press(page, 'delete-go');
  assert.deepEqual([await error(page, 'delete-name'), await error(page, 'delete-code') !== ''], ['', true]);
  assert.deepEqual(calls, []);
  assert.equal(await exists(id), true);
}));

test('deleting takes away the tree and the keys of that family only', () => device({ size: PHONE }, async page => {
  const other = await newFamily('Verdi'), id = await newFamily();
  await enter(page, other); await page.evaluate(() => saveTree());
  await enter(page, id);
  await page.evaluate(async i => {
    await saveTree(); closePick(); me = 'p1'; keep(ME_KEY, me); keep(SKIP_KEY, '["yp2"]'); newsSeen('2027-01-01T00:00:00Z');
    localStorage['albero_creazione:uno'] = JSON.stringify({ id: i, code: 'x' }); localStorage['albero_creazione:due'] = '{"id":"f-0000000000000000"}';
    data.persons.p2.note = 'solo sullo schermo'; markDirty();
  }, id);
  const kept = Object.fromEntries(Object.entries(await stored(page)).filter(([k]) => !k.endsWith(id) && k !== 'albero_creazione:uno'));
  assert.ok(kept['albero_password_2:' + other]);
  await manage(page, 'delete');
  const [file] = await Promise.all([page.waitForEvent('download'), page.click('#delete-copy')]);
  const copy = JSON.parse(readFileSync(await file.path(), 'utf8'));
  assert.equal(copy.persons.p2.note, 'solo sullo schermo');
  await fillDelete(page, { name: ' FAMIGLIA rossi ' });
  await page.click('#delete-go'); await gone(page);
  assert.deepEqual(sent('delete_family').map(c => c.args), [{ p_id: id, p_recovery: CODE }]);
  assert.equal(await exists(id), false);
  assert.equal(await exists(other), true);
  assert.deepEqual(await stored(page), kept);
  assert.equal(await page.isVisible('#lock-input'), false);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'lock-say');
  assert.deepEqual(await page.evaluate(() => [pollTimer, location.hash, document.title, dirty]), [null, '', 'Albero di famiglia', false]);
  assert.doesNotMatch(await page.evaluate(() => document.body.textContent), /Anna Este|Berto Este/);
  assert.equal(await hasCode(page), false);
  calls = [];
  await page.evaluate(async () => { await saveTree(); location.hash = '#gestisci'; });
  await page.waitForTimeout(150);
  assert.deepEqual([calls, await page.evaluate(() => sectionOpen())], [[], null]);
  await page.evaluate(() => { dirty = false; });
  await goto(page, '?f=' + other); await opened(page);           // no question on the way out
}));

const alert = page => page.textContent('#manage-delete [role=alert]');
const UNSURE = 'Non so ancora se l’albero è stato cancellato: premi di nuovo «Cancella per sempre» e lo sapremo.';
test('a lost answer to the deletion: not known yet, and asking again is certain', () => device({}, async page => {
  const id = await newFamily(); await enter(page, id); await manage(page, 'delete');
  const before = await stored(page);
  await fillDelete(page); override = loseAnswer('delete_family'); await press(page, 'delete-go');
  assert.equal(await alert(page), UNSURE);
  assert.deepEqual([await stored(page), await exists(id)], [before, false]);
  await page.fill('#delete-code', WRONG); await press(page, 'delete-go');
  assert.match(await error(page, 'delete-code'), /^Il codice non è stato accettato/);
  assert.deepEqual(await stored(page), before);
  await page.fill('#delete-code', CODE); await page.click('#delete-go'); await gone(page);
  assert.deepEqual(Object.keys(await stored(page)), []);
  assert.equal(await page.locator('#gone-copy').count(), 0);
}));

test('a password changed after an uncertain deletion is not taken for one', () => device({}, async page => {
  const id = await newFamily(); await enter(page, id); await manage(page, 'delete');
  const before = await stored(page);
  await fillDelete(page); override = name => name === 'delete_family' ? OFFLINE : null; await press(page, 'delete-go');
  await db.rpc('reset_password', { p_id: id, p_recovery: CODE, p_password: NEW });
  override = null; await page.fill('#delete-code', WRONG); await press(page, 'delete-go');
  assert.deepEqual([await page.evaluate(() => document.body.classList.contains('locked')), await stored(page), await exists(id)], [false, before, true]);
  await goto(page, '?f=' + id); await locked(page);
  assert.equal(await page.textContent('#lock-err'), CHANGED);
  await page.fill('#lock-input', NEW); await page.click('#lock-go'); await opened(page);
}));

test('a relative finds the tree deleted: on the lock screen, and with the code for certain', () => device({}, async page => {
  const id = await newFamily(); await enter(page, id); await page.evaluate(() => saveTree());
  await db.rpc('delete_family', { p_id: id, p_recovery: CODE });
  await goto(page, '?f=' + id); await locked(page);
  assert.equal(await page.textContent('#lock-err'), CHANGED);
  assert.equal(await page.isVisible('#lock-forgot'), true);
  await page.click('#lock-forgot'); await fillRecover(page); await page.click('#recover-go'); await gone(page);
  assert.deepEqual([await page.isVisible('#recover-code'), await page.isVisible('#lock-input'), await hasCode(page), await page.locator('#gone-copy').count()], [false, false, false, 0]);
}));

test('deleted by others while this page has changes: they can still be taken away', () => device({}, async page => {
  const id = await newFamily(); await enter(page, id);
  await page.evaluate(() => { data.persons.p1.note = 'solo qui'; markDirty(); });
  await db.rpc('delete_family', { p_id: id, p_recovery: CODE });
  await manage(page, 'name'); await page.fill('#name-new', 'Verdi'); await page.fill('#name-code', CODE);
  await page.click('#name-go'); await gone(page);
  const [file] = await Promise.all([page.waitForEvent('download'), page.click('#gone-copy')]);
  assert.equal(JSON.parse(readFileSync(await file.path(), 'utf8')).persons.p1.note, 'solo qui');
  assert.deepEqual([await stored(page), await page.evaluate(() => dirty)], [{}, false]);
}));

test('another form says to wait while the first is at work, and a save that hangs is told', () => device({}, async page => {
  const id = await newFamily(); await enter(page, id); await manage(page, 'name');
  let free; const wait = new Promise(ok => { free = ok; });
  override = async (name, args) => { if (name !== 'rename_family') return null; override = null; await wait; return db.rpc(name, args); };
  await page.fill('#name-new', 'Verdi'); await page.fill('#name-code', CODE); await page.click('#name-go');
  await page.click('#manage-delete summary'); await fillDelete(page); await page.click('#delete-go');
  assert.equal(await alert(page), 'Aspetta, sto finendo l’operazione di prima.');
  free(); await idle(page);
  assert.equal(sent('delete_family').length, 0);
  let end; const hung = new Promise(ok => { end = ok; });
  override = async (name, args) => { if (name !== 'save_tree') return null; await hung; return db.rpc(name, args); };
  await page.evaluate(() => { markDirty(); window.last = saveTree(); });
  await page.fill('#delete-name', 'verdi'); await page.click('#delete-go');
  await page.waitForFunction(() => /ancora salvando/.test($id('manage-delete').querySelector('[role=alert]').textContent), null, { timeout: 15000 });
  assert.equal(sent('delete_family').length, 0);
  end(); await page.evaluate(() => window.last);
  assert.equal(await exists(id), true);
}));

test('the outcome of a deletion stays long enough when the page was left', () => device({}, async page => {
  const id = await newFamily(); await enter(page, id); await manage(page, 'delete');
  let free; const wait = new Promise(ok => { free = ok; });
  override = async name => { if (name !== 'delete_family') return null; await wait; return OFFLINE; };
  await fillDelete(page); await page.click('#delete-go'); await page.click('#extra-close'); free(); await idle(page);
  await page.waitForTimeout(4000);
  assert.match(await page.textContent('#toast.show'), /Non so ancora/);
}));

test('the words about deleting follow what the family uses', () => device({}, async page => {
  const id = await newFamily(); await enter(page, id); await manage(page, 'delete');
  assert.doesNotMatch(await page.innerText('#manage-delete'), /racconto|mappa|video|registrazioni|Non comprende/);
  await db.sql(`update family_private.families set features = '{story,voice}' where tree_id = $1`, [id]);
  await page.fill('#delete-name', 'ros'); await page.evaluate(() => refreshTree());
  const text = await page.innerText('#manage-delete');
  assert.match(text, /le Novità, il racconto e le registrazioni vocali\./);
  assert.match(text, /Non comprende il racconto e le registrazioni vocali\./);
  assert.doesNotMatch(text, /mappa|video/);
  assert.equal(await page.inputValue('#delete-name'), 'ros');
}));

test('without a connection the page says so', () => device({}, async page => {
  const id = await newFamily(); await enter(page, id); await manage(page, 'delete');
  await page.route('**/rest/v1/rpc/**', r => r.abort());
  await fillDelete(page); await press(page, 'delete-go');
  assert.equal(await alert(page), 'Controlla la connessione. ' + UNSURE);
  assert.equal(await exists(id), true);
}));

for (const [which, says] of [['site', /Gestore <i>Prova<\/i>, prova@example\.org/], ['closed', /chi ha mandato l’invito a creare l’albero/]]) {
  test(`a tree with films says whom to write to (${which})`, () => device({ where: which }, async page => {
    const at = { site, closed }[which], id = await newFamily();
    await enter(page, id, PASSWORD, at); await manage(page, 'delete');
    override = name => name === 'delete_family' ? { status: 400, body: { message: 'has_films' } } : null;
    await fillDelete(page); await press(page, 'delete-go');
    assert.match(await page.innerText('#manage-delete [role=alert]'), says);
    assert.deepEqual([await hasCode(page), await page.evaluate(() => familyPw)], [false, PASSWORD]);
  }));
}

test('leaving the page forgets the code, and an answer that comes later is still told', () => device({}, async page => {
  const id = await newFamily(); await enter(page, id); await manage(page, 'name');
  await page.fill('#name-new', 'Verdi'); await page.fill('#name-code', CODE);
  let free; const wait = new Promise(ok => { free = ok; });
  override = async (name, args) => { if (name !== 'rename_family') return null; await wait; return db.rpc(name, args); };
  await page.click('#name-go'); await page.click('#extra-close');
  assert.equal(await hasCode(page), false);
  free(); await idle(page);
  assert.equal(await title(page), 'Albero della Famiglia Verdi');
  assert.match(await page.textContent('#toast'), /Verdi/);
  await manage(page, 'name');
  assert.equal(await page.inputValue('#name-code'), '');
  await page.fill('#name-new', 'Blu'); await page.fill('#name-code', WRONG);
  await page.click('#name-go'); await page.click('#extra-close'); await idle(page);
  assert.match(await page.textContent('#toast'), /^Il codice non è stato accettato/);
}));

test('the notice opens over the tree, closes alone, and leaves with the page', () => device({ size: PHONE }, async page => {
  await enter(page, await newFamily()); await page.evaluate(() => { me = 'p1'; });
  await manage(page);
  await page.click('#manage-notice'); await page.waitForSelector('#notice[open]');
  assert.equal(await page.evaluate(() => { const r = $id('notice').getBoundingClientRect(); return $id('notice').contains(document.elementFromPoint(r.left + r.width / 2, innerHeight - 20)); }), true);
  await page.keyboard.press('Escape');
  assert.deepEqual(await page.evaluate(() => [!!$id('notice'), sectionOpen(), document.activeElement.id]), [false, 'gestisci', 'manage-notice']);
  await page.click('#manage-notice'); await page.waitForSelector('#notice[open]');
  await page.goBack();
  await page.waitForFunction(() => sectionOpen() === null);
  assert.equal(await page.locator('#notice').count(), 0);
}));

test('with the keyboard alone', () => device({}, async page => {
  const id = await newFamily(); await enter(page, id); await manage(page);
  await page.focus('#manage-name summary'); await page.keyboard.press('Enter');
  await page.keyboard.press('Tab'); await page.keyboard.type('Verdi');
  await page.keyboard.press('Tab'); await page.keyboard.type(TYPED);
  await page.keyboard.press('Enter'); await page.waitForFunction(() => $id('manage-name').querySelector('.done').textContent);
  assert.equal(await nameOf(id), 'Verdi');
}));

for (const size of [{ width: 360, height: 640 }, PHONE, DESKTOP]) test(`it fits, with large text too (${size.width})`, () => device({ size }, async page => {
  await enter(page, await newFamily('Q'.repeat(60))); await page.evaluate(() => { me = 'p1'; });
  await manage(page, 'name'); await page.click('#manage-password summary'); await page.click('#manage-delete summary');
  for (const px of [16, 24]) {
    await page.evaluate(p => { document.documentElement.style.fontSize = p + 'px'; }, px);
    const wide = await page.evaluate(() => { const e = $id('extra'); return [e.scrollWidth - e.clientWidth, [...e.querySelectorAll('.manage :is(input:not([type=checkbox]),button,summary)')].filter(x => x.getClientRects().length && x.getBoundingClientRect().height < 43).map(x => x.id || x.textContent)]; });
    assert.deepEqual(wide, [0, []], px + 'px');
  }
}));

// ── "Password dimenticata?" on the lock screen ──────────────────
const toRecover = async (page, id) => { await goto(page, '?f=' + id); await locked(page); await page.click('#lock-forgot'); await page.waitForSelector('#recover-code'); };
const fillRecover = async (page, { code = TYPED, pw = NEW, again = pw } = {}) => { await page.fill('#recover-code', code); await page.fill('#recover-new', pw); await page.fill('#recover-again', again); };
const typed = page => page.evaluate(() => ['code', 'new', 'again'].map(i => $id('recover-' + i).value));

for (const size of [PHONE, DESKTOP]) test(`who forgot the password gets in with the code (${size.width})`, () => device({ size }, async page => {
  const id = await newFamily(); await toRecover(page, id);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'recover-code');
  assert.deepEqual([await page.isVisible('#lock-input'), await page.isVisible('#lock-forgot'), await page.isVisible('#lock > .lock-in > .foot')], [false, false, false]);
  assert.doesNotMatch(await page.evaluate(() => document.title + document.body.textContent), /Rossi/);
  await fillRecover(page); await page.click('#recover-go'); await opened(page);
  assert.deepEqual(sent('reset_password').map(c => c.args), [{ p_id: id, p_recovery: CODE, p_password: NEW }]);
  assert.equal(await title(page), 'Albero della Famiglia Rossi');
  assert.deepEqual([await hasCode(page), await page.locator('#recover-code').count()], [false, 0]);
  assert.deepEqual([await accepts(id, PASSWORD), await accepts(id, NEW)], [false, true]);
  await goto(page, '?f=' + id); await opened(page);
}));

test('recovery: what is wrong is told beside its field, and what was typed stays', () => device({}, async page => {
  const id = await newFamily(); await toRecover(page, id);
  const before = await stored(page);
  for (const [fields, where, says] of [[{ pw: 'corta' }, 'new', /almeno 10/], [{ pw: '👪'.repeat(19) }, 'new', /troppo lunga/],
    [{ again: NEW + 'x' }, 'again', /non sono uguali/], [{ code: 'ABCD' }, 'code', /20 caratteri/]]) {
    await fillRecover(page, fields); const was = await typed(page); await press(page, 'recover-go');
    assert.match(await error(page, 'recover-' + where), says);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'recover-' + where);
    assert.deepEqual(await typed(page), was);
  }
  assert.equal(sent('reset_password').length, 0);
  await fillRecover(page, { code: WRONG }); await press(page, 'recover-go');
  assert.match(await error(page, 'recover-code'), /^Il codice non è stato accettato\. Controlla/);
  assert.deepEqual(await typed(page), [WRONG, NEW, NEW]);
  assert.deepEqual([await accepts(id, PASSWORD), await stored(page)], [true, before]);
}));

test('recovery: a lost answer, and then again', () => device({}, async page => {
  const id = await newFamily(); await toRecover(page, id); await fillRecover(page);
  override = name => name === 'reset_password' ? OFFLINE : null;
  await press(page, 'recover-go');
  assert.match(await page.textContent('.recover [role=alert]'), /Riprova/);
  assert.deepEqual([await typed(page), await accepts(id, PASSWORD)], [[TYPED, NEW, NEW], true]);
  override = (name, args) => name === 'reset_password' ? (override = () => OFFLINE, db.rpc(name, args).then(() => OFFLINE)) : null;
  await press(page, 'recover-go');
  assert.match(await page.textContent('.recover [role=alert]'), /Riprova/);
  override = null;
  await page.click('#recover-go'); await opened(page);
  assert.equal(await page.evaluate(() => familyPw), NEW);
}));

test('recovery: changed, but the tree does not arrive: one tap tries again', () => device({}, async page => {
  const id = await newFamily(); await toRecover(page, id); await fillRecover(page);
  override = name => name === 'get_tree' ? OFFLINE : null;
  await page.click('#recover-go'); await page.waitForSelector('#lock-input', { state: 'visible' });
  assert.match(await page.textContent('#lock-err'), /^Password cambiata/);
  assert.equal(await hasCode(page), false);
  override = null; await page.click('#lock-go'); await opened(page);
}));

test('recovery: the way back, with the keyboard alone', () => device({}, async page => {
  const id = await newFamily(); await goto(page, '?f=' + id); await locked(page);
  await page.focus('#lock-forgot'); await page.keyboard.press('Enter');
  await page.keyboard.type(CODE);
  await page.focus('#recover-back'); await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'lock-input');
  assert.equal(await hasCode(page), false);
  await page.focus('#lock-forgot'); await page.keyboard.press('Enter');
  for (const text of [TYPED, NEW, NEW]) { await page.keyboard.type(text); await page.keyboard.press('Tab'); }
  await page.focus('#recover-again'); await page.keyboard.press('Enter'); await opened(page);
  assert.equal(await accepts(id, NEW), true);
}));

test('recovery is not offered to the first family, on a link cut short, or once the tree is deleted', () => device({}, async page => {
  await goto(page); await locked(page); assert.equal(await page.locator('#lock-forgot').count(), 0);
  await goto(page, '?f=f-0123'); await page.waitForFunction(() => $id('lock-say').textContent.startsWith('Il link non è completo')); assert.equal(await page.locator('#lock-forgot').count(), 0);
  const id = await newFamily(); await enter(page, id); await manage(page, 'delete'); await fillDelete(page);
  await page.click('#delete-go'); await gone(page);
  assert.equal(await page.isVisible('#lock-forgot'), false);
}));

test('recovery fits a small phone with large text', () => device({ size: { width: 360, height: 640 } }, async page => {
  await toRecover(page, await newFamily());
  await page.evaluate(() => { document.documentElement.style.fontSize = '24px'; });
  assert.deepEqual(await page.evaluate(() => { const e = $id('lock'); return [e.scrollWidth - e.clientWidth, [...e.querySelectorAll('.recover :is(input:not([type=checkbox]),button)')].filter(x => x.getBoundingClientRect().height < 43).length]; }), [0, 0]);
}));

test('a tab left open does not bring the copy back once the device has forgotten the family', () => device({}, async page => {
  const id = await newFamily(); await enter(page, id); await page.evaluate(() => saveTree());
  const other = await page.context().newPage(); await goto(other, '?f=' + id); await opened(other);
  await manage(page, 'delete'); await fillDelete(page); await page.click('#delete-go'); await gone(page);
  await other.waitForFunction(() => !deviceKnows());
  await other.evaluate(() => { data.persons.p1.note = 'tardi'; markDirty(); window.last = saveTree(); });
  await other.waitForSelector('#ov-pw.open'); await other.evaluate(() => { closePw(null); return window.last; });
  await other.evaluate(() => { window.last = saveTree(); }); await other.waitForSelector('#ov-pw.open');
  assert.deepEqual(await stored(page), {});
  await other.evaluate(() => { closePw(null); dirty = false; return window.last; });
  assert.deepEqual(await stored(page), {});
}));

test('after "Dimentica la password" another tab does not write the name again', () => device({}, async page => {
  const id = await newFamily(); await enter(page, id);
  const other = await page.context().newPage(); await goto(other, '?f=' + id); await opened(other);
  await page.evaluate(() => wipeDevice());
  await other.waitForFunction(() => !deviceKnows());
  await other.evaluate(() => refreshTree());
  assert.deepEqual(await stored(page), {});
}));

for (const home of [true, false]) test(`the copy follows a password typed again (${home ? 'first family' : 'another'})`, () => device({}, async page => {
  const id = home ? '' : await newFamily(), KEY = home ? 'albero_v4' : 'albero_v4:' + id, pw = home ? HOME_PASSWORD : PASSWORD;
  await enter(page, id, pw); await page.evaluate(() => saveTree());
  const note = async () => { const c = (await stored(page))[KEY]; return c && JSON.parse(c).persons.p1.note; };
  const edit = t => page.evaluate(x => { data.persons.p1.note = x; markDirty(); window.last = saveTree(); }, t);
  const giveUp = async t => {
    override = name => name === 'get_tree_version' ? { status: 400, body: { message: 'wrong_password' } } : null;
    await edit(t); await page.waitForSelector('#ov-pw.open'); await page.evaluate(() => { closePw(null); return window.last; }); override = null;
  };
  const answer = async () => { await page.waitForSelector('#ov-pw.open'); await page.fill('#pw-input', pw); await page.click('#ov-pw button[type=submit]'); await page.evaluate(() => window.last); };
  await giveUp('uno');
  override = name => name === 'get_tree_version' && !calls.at(-1).args.p_password ? { status: 400, body: { message: 'wrong_password' } } : null;
  await edit('due'); await answer();
  assert.deepEqual([await note(), await page.evaluate(() => dirty)], ['due', false]);
  // and with the connection gone as soon as the password is typed
  await giveUp('tre');
  override = (name, args) => !args.p_password ? { status: 400, body: { message: 'wrong_password' } } : OFFLINE;
  await edit('quattro'); await answer();
  assert.equal(await note(), 'quattro');
  assert.match(await page.textContent('#toast'), /copia locale conservata/);
  // a password that is refused leaves no copy of another family behind
  if (!home) {
    await page.evaluate(() => wipeDevice());
    override = () => ({ status: 400, body: { message: 'wrong_password' } });
    await edit('cinque'); await page.waitForSelector('#ov-pw.open'); await page.fill('#pw-input', 'sbagliata'); await page.click('#ov-pw button[type=submit]');
    await page.waitForFunction(() => $id('pw-err').textContent); await page.evaluate(() => { closePw(null); return window.last; });
    assert.equal(await note(), undefined);
  }
  await page.evaluate(() => { dirty = false; });
}));
