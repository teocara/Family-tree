// Each family opens from its own link and keeps its own things on the device.
// A real local database answers, with two invented families beside the first one.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { serve } from './serve.mjs';
import { HOME, HOME_PASSWORD, startDb } from './db.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('..', import.meta.url));
const PHONE = { width: 390, height: 844 }, DESKTOP = { width: 1280, height: 800 };
const PASSWORD = 'zuppa-di-prova', NAME = "Famiglia D'Este <b>", SHOWN = "Albero della Famiglia D'Este <b>";
const HOME_TITLE = 'Albero della Famiglia Caramaschi', NO_NAME = 'Albero di famiglia';
const ONLY_HOME = /Caramaschi|secoli|\bPo\b/;   // true of the first family, and of no other
const KEYS = ['albero_v4', 'albero_password_2', 'albero_novita', 'albero_io', 'albero_non_so'];

const treeOfA = () => ({
  persons: { p1: { id: 'p1', name: 'Anna Este', birth: '1985' }, p2: { id: 'p2', name: 'Berto Este', birth: '1950' } },
  unions: [{ id: 'u1', partners: ['p2'], children: ['p1'] }], nextP: 3, nextU: 2,
});

let db, site, browser, A, offline = false, override = null, calls = [];
const rpc = async (name, args) => {
  calls.push(name);
  if (offline) return { status: 503, body: { message: 'offline' } };
  return await override?.(name, args) ?? db.rpc(name, args);
};
async function newFamily(name, data = treeOfA()) {
  const [{ link }] = await db.sql(`select family_private.new_invite('prova') as link`);
  const { status, body } = await db.rpc('create_family', { p_invite: link.split('invito=')[1], p_name: name, p_password: PASSWORD,
    p_recovery: 'ABCDEFGHJKLMNPQRSTUV', p_data: data, p_notice: 'prova' });
  assert.equal(status, 200, JSON.stringify(body));
  return body;
}
const grant = (id, features) => db.sql('update family_private.families set features = $2 where tree_id = $1', [id, features]);

before(async () => {
  db = await startDb();
  A = await newFamily(NAME);
  site = await serve({ root, rpc });
  browser = await chromium.launch();
});
after(async () => { await browser?.close(); await site?.close(); await db?.stop(); });

// one device: what it stores lasts for the whole test
async function device({ size = DESKTOP, problems = [] } = {}, body) {
  offline = false; override = null; calls = [];
  const context = await browser.newContext({ viewport: size, reducedMotion: 'reduce', locale: 'it-IT', serviceWorkers: 'block' });
  try {
    await context.route(u => u.origin !== site.url, route => {
      const u = new URL(route.request().url());
      if (/^fonts\./.test(u.hostname)) return route.fulfill({ status: 200, contentType: 'text/css', body: '' });
      if (u.protocol === 'data:' || u.protocol === 'blob:') return route.continue();
      problems.push('request outside the local server: ' + u.origin);
      return route.abort();
    });
    const page = await context.newPage();
    page.on('pageerror', e => problems.push(e.message));
    page.setDefaultTimeout(8000);
    page.on('dialog', d => d.accept());
    await body(page);
    assert.deepEqual(problems, []);
  } finally { await context.close(); }
}
const goto = (page, query = '', hash = '') => page.goto(site.url + '/index.html' + query + hash);
const opened = page => page.waitForSelector('body:not(.locked) #inner > *', { state: 'attached' });
const locked = page => page.waitForSelector('#lock:not(.waiting) #lock-input', { state: 'visible' });
async function enter(page, query, password) {
  await goto(page, query); await locked(page);
  await page.fill('#lock-input', password); await page.click('#lock-go'); await opened(page);
}
const ofA = () => '?f=' + A;
const names = page => page.evaluate(() => [...document.querySelectorAll('.lock h1, header h1')].map(e => e.textContent));
const people = page => page.evaluate(() => Object.values(data.persons).map(p => p.name));
const stored = page => page.evaluate(() => ({ ...localStorage }));
const toastText = page => page.textContent('#toast');
const everything = page => page.evaluate(() => document.title + document.documentElement.outerHTML);

test('two families on one device keep their password, copy and answers apart', () => device({}, async page => {
  await enter(page, '', HOME_PASSWORD);
  await page.evaluate(async () => { me = 'p7'; keep(ME_KEY, me); skipped = ['yp5']; keep(SKIP_KEY, JSON.stringify(skipped)); newsSeen('2026-12-30T18:00:00Z'); await saveTree(); });
  const before = await stored(page);
  assert.deepEqual(Object.keys(before).sort(), [...KEYS].sort());

  await enter(page, ofA(), PASSWORD);
  assert.deepEqual(await people(page), ['Anna Este', 'Berto Este']);
  assert.deepEqual(await page.evaluate(() => [me, skipped, seenAt]), [null, [], null]);
  await page.evaluate(async () => { me = 'p1'; keep(ME_KEY, me); keep(SKIP_KEY, '["yp2"]'); newsSeen('2027-01-01T00:00:00Z'); await saveTree(); });
  const both = await stored(page);
  for (const k of KEYS) { assert.equal(both[k], before[k], k); assert.ok(both[`${k}:${A}`], k + ' of the other family'); }
  assert.equal(both['albero_password_2:' + A], PASSWORD);
  assert.deepEqual(Object.keys(JSON.parse(both['albero_v4:' + A]).persons), ['p1', 'p2']);

  // both open by themselves now
  await goto(page); await opened(page);
  assert.deepEqual([(await people(page)).length, await page.evaluate(() => me)], [14, 'p7']);
  await goto(page, ofA()); await opened(page);
  assert.deepEqual([(await people(page)).length, await page.evaluate(() => me)], [2, 'p1']);
}));

test('without a connection each family sees its own copy and its own name', () => device({}, async page => {
  for (const [query, password] of [['', HOME_PASSWORD], [ofA(), PASSWORD]]) {
    await enter(page, query, password);
    await page.evaluate(() => saveTree());
  }
  offline = true;
  await goto(page, ofA()); await opened(page);
  assert.deepEqual(await people(page), ['Anna Este', 'Berto Este']);
  assert.deepEqual(await names(page), [SHOWN, SHOWN]);
  assert.deepEqual(await page.evaluate(() => [[...features], [...adds]]), [[], []]);
  await goto(page); await opened(page);
  assert.equal((await people(page)).length, 14);
  assert.deepEqual(await names(page), [HOME_TITLE, HOME_TITLE]);
}));

test('a copy saved by the app as it was before still opens offline', () => device({}, async page => {
  await goto(page); await locked(page);
  await page.evaluate(([password, tree]) => { localStorage.albero_password_2 = password; localStorage.albero_v4 = JSON.stringify(tree); localStorage.albero_io = 'p2'; }, [HOME_PASSWORD, treeOfA()]);
  offline = true;
  await goto(page); await opened(page);
  assert.deepEqual(await people(page), ['Anna Este', 'Berto Este']);
  assert.equal(await page.evaluate(() => me), 'p2');
  assert.equal(await page.evaluate(() => can('voice') && can('places') && adds.has('film')), true);
  offline = false;
  await goto(page); await opened(page);   // let in without writing the password again
  assert.equal((await people(page)).length, 14);
}));

test('"Dimentica la password" clears only the family that is open', () => device({}, async page => {
  for (const [query, password] of [[ofA(), PASSWORD], ['', HOME_PASSWORD]]) {
    await enter(page, query, password);
    await page.evaluate(async () => { keep(ME_KEY, 'p1'); keep(SKIP_KEY, '["yp2"]'); newsSeen('2027-01-01T00:00:00Z'); await saveTree(); });
  }
  await goto(page, ofA()); await opened(page);
  await Promise.all([page.waitForNavigation(), page.evaluate(() => { forgetDevice(); })]);
  await locked(page);
  assert.deepEqual(Object.keys(await stored(page)).sort(), [...KEYS].sort());
  assert.deepEqual(await names(page), [NO_NAME, NO_NAME]);
  await goto(page); await opened(page);
  assert.equal((await people(page)).length, 14);
}));

test('before the password a family link shows no name, and an opening device shows its own', () => device({}, async page => {
  await goto(page, ofA()); await locked(page);
  assert.deepEqual(await names(page), [NO_NAME, NO_NAME]);
  assert.equal(await page.title(), NO_NAME);
  assert.doesNotMatch(await everything(page), /Caramaschi|D'Este/);
  await page.fill('#lock-input', 'sbagliata-di-certo'); await page.click('#lock-go');
  await page.waitForFunction(() => document.getElementById('lock-err').textContent.includes('Password errata'));
  assert.deepEqual(await names(page), [NO_NAME, NO_NAME]);
  await page.fill('#lock-input', PASSWORD); await page.click('#lock-go'); await opened(page);

  // the answer is slow: the device already knows whose tree it is opening
  let answer; const wait = new Promise(ok => { answer = ok; });
  override = async name => { if (name === 'get_tree') await wait; };
  await goto(page, ofA());
  await page.waitForFunction(() => document.getElementById('lock-say').textContent === 'Apro l’albero…');
  assert.deepEqual(await names(page), [SHOWN, SHOWN]);
  answer(); await opened(page);

  // the password was changed meanwhile: back to no name
  override = name => name === 'get_tree' ? { status: 400, body: { message: 'wrong_password' } } : null;
  await goto(page, ofA()); await locked(page);
  assert.deepEqual(await names(page), [NO_NAME, NO_NAME]);
  assert.doesNotMatch(await everything(page), /D'Este/);
}));

test('the first family shows its name at once, as before', () => device({}, async page => {
  await goto(page); await locked(page);
  assert.deepEqual(await names(page), [HOME_TITLE, HOME_TITLE]);
  assert.equal(await page.title(), 'Albero Genealogico – Famiglia Caramaschi');
  assert.equal(await page.getAttribute('#video-save', 'download'), 'Video-Famiglia-Caramaschi.mp4');
}));

test('the title in the file, read by message previews, names nobody', async () => {
  const html = await (await fetch(site.url + '/index.html')).text();
  assert.match(html, /<title>Albero di famiglia<\/title>/);
  assert.doesNotMatch(html, /Caramaschi|secoli/);
});

test('the name is shown letter by letter, on the page and on the PDF cover', () => device({}, async page => {
  await enter(page, ofA(), PASSWORD);
  assert.deepEqual(await names(page), [SHOWN, SHOWN]);
  assert.equal(await page.title(), "Albero Genealogico – Famiglia D'Este <b>");
  assert.equal(await page.evaluate(() => document.querySelectorAll('h1 b').length), 0);
  await page.evaluate(() => buildBook());
  assert.equal(await page.textContent('#book .cover h1'), SHOWN);
  const book = await page.textContent('#book');
  assert.doesNotMatch(book, ONLY_HOME);
  assert.doesNotMatch(book, /La nostra storia|storia non è disponibile/);
  assert.equal(await page.getAttribute('#video-save', 'download'), 'Video-Famiglia-D-Este-b.mp4');
}));

test('cleanFamilyName takes away blanks and one "Famiglia" in front', () => device({}, async page => {
  await goto(page); await locked(page);
  const clean = await page.evaluate(() => ['Rossi', '  Famiglia Rossi ', 'famiglia   Rossi', 'Famiglia', 'Famigliari', ' ', "D'Este"].map(cleanFamilyName));
  assert.deepEqual(clean, ['Rossi', 'Rossi', 'Rossi', 'Famiglia', 'Famigliari', '', "D'Este"]);
}));

test('shared links lead back to the same family', () => device({}, async page => {
  const sent = () => page.evaluate(async () => {
    let text = ''; Object.defineProperty(navigator, 'share', { configurable: true, value: async d => { text = d.text; } });
    openShare(); await sendBond({ title: 'Prova' });
    return [$id('share-url').textContent, text.match(/https?:\S+/)[0]];
  });
  await enter(page, ofA() + '&x=1', PASSWORD);
  const copied = await page.evaluate(async () => {
    let t = ''; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async v => { t = v; } } });
    copyLink(); return t;
  });
  const url = await page.evaluate(() => SITE_URL);
  assert.deepEqual(await sent(), [`${url}?f=${A}`, `${url}?f=${A}#parentela`]);
  assert.equal(copied, `${url}?f=${A}`);
  await enter(page, '', HOME_PASSWORD);
  assert.deepEqual(await sent(), [url, url + '#parentela']);
  assert.equal(await page.evaluate(() => familyUrl('', 'f-0123456789abcdef')), url + '?f=f-0123456789abcdef');
}));

for (const query of ['?f%3Df-0123456789abcdef', '?F=f-0123456789abcdef', '?f-0123456789abcdef', '?amp;f=f-0123456789abcdef', '?f%253Df-0123456789abcdef', '?x=%E0%A4%A&F=f-01', '?f=f-0123', '?f=', '?f', '?f=prova', '?f=famiglia-principale', '?f=F-0123456789ABCDEF', '?f=f-0123456789abcdef0']) {
  test(`a link cut short (${query}) says so and asks nothing`, () => device({}, async page => {
    await goto(page);   // a device that knows the first family
    await page.evaluate(p => { localStorage.albero_password_2 = p; }, HOME_PASSWORD);
    calls = [];
    await goto(page, query);
    await page.waitForFunction(() => document.getElementById('lock-say').textContent === "Il link non è completo. Chiedi a chi te l'ha mandato di inviarlo di nuovo.");
    assert.equal(await page.isVisible('#lock-input'), false);
    assert.equal(await page.isVisible('.lock .foot'), false);
    assert.deepEqual(await names(page), [NO_NAME, NO_NAME]);
    assert.deepEqual(calls, []);
    assert.deepEqual(Object.keys(await stored(page)), ['albero_password_2']);
  }));
}

const TABS = ['Aggiungi una persona', 'Cerca una persona', 'Vedi tutto l’albero', 'Che parentela abbiamo?', 'Gestisci l’albero', 'Crea il PDF', 'Condividi il link',
  'Aggiorna l’albero', 'Cambia persona', 'Scarica una copia di sicurezza', 'Dimentica la password'];
for (const size of [PHONE, DESKTOP]) {
  test(`a basic family sees no voice, film, video, story or map (${size.width})`, () => device({ size }, async page => {
    await enter(page, ofA(), PASSWORD);
    await page.evaluate(() => closePick());
    assert.deepEqual(await page.evaluate(() => { navTo('altro'); return [...document.querySelectorAll('#sheet-list button')].map(b => b.firstChild.textContent); }), TABS);
    await page.evaluate(() => closeSheet());
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('[data-feature]')].filter(e => e.getClientRects().length).length), 0);
    for (const hash of ['#storia', '#mappa', '#video']) {
      await page.evaluate(h => { location.hash = h; }, hash);
      await page.waitForFunction(() => location.hash === '' && !sectionOpen());
    }
    await page.evaluate(() => openPage('ricordi'));
    const text = await page.innerText('#extra-body');
    assert.doesNotMatch(text, /voce|video|registra/i);
    await page.click('#extra-body .acts >> text=Scrivi un ricordo');
    assert.doesNotMatch(await page.innerText('#extra-body'), /voce|video|registra|Oppure/i);
    assert.equal(await page.isVisible('.rec'), false);
    await page.evaluate(() => { memo.pid = 'p1'; drawMemories(); });
    await page.fill('#memo-text', ' '); await page.click('#memo-save');
    assert.equal(await page.textContent('.memo-form .err'), 'Scrivi il ricordo.');
    await page.evaluate(() => { closeSections(); openPdf(); });
    assert.doesNotMatch(await page.innerText('#ov-pdf'), /storia/);
    assert.doesNotMatch(await everything(page), ONLY_HOME);
  }));
}

test('what is only true of the first family stays there, whatever another one may use', () => device({ size: PHONE }, async page => {
  const B = await newFamily('Modelli');
  await grant(B, ['film', 'places', 'story', 'video', 'voice']);
  await db.sql('insert into family_private.places (tree_id, list) values ($1, $2)', [B, JSON.stringify([{ area: 'mondo', name: 'Portoprova', lat: -34.6, lon: -58.4 }])]);
  await enter(page, '?f=' + B, PASSWORD);
  await page.evaluate(() => { closePick(); navTo('altro'); });
  assert.match(await page.innerText('#sheet-list'), /Mappa dei luoghi[\s\S]*Guarda il video della famiglia/);
  assert.doesNotMatch(await everything(page), ONLY_HOME);
  await page.evaluate(() => { closeSheet(); showSection('mappa'); });
  await page.waitForSelector('#extra-body .pin');
  assert.doesNotMatch(await everything(page), ONLY_HOME);
  await page.evaluate(() => { showSection('storia'); });
  assert.equal(await page.isVisible('.video-card'), true);
}));

test('voice and film follow what may be added, and playing what may be seen', () => device({}, async page => {
  const id = await newFamily('Saggi', { ...treeOfA(), persons: { p1: { id: 'p1', name: 'Anna Este', mem: [
    { id: 'm1', t: 'con la voce', a: { v: 'x' } }, { id: 'm2', t: 'con il film', a: { s: 'y', m: 'video' } }] } } });
  const look = async (see, add) => {
    override = async (name, args) => {
      if (name !== 'get_tree') return null;
      const r = await db.rpc(name, args); Object.assign(r.body, { features: see, adds: add }); return r;
    };
    await page.goto('about:blank');   // or only the # would change, without a reload
    await goto(page, '?f=' + id, '#ricordi');
    await page.waitForSelector('#extra.open #extra-body .memo');
    const seen = [await page.innerText('#extra-body > .acts'), await page.innerText('#extra-body > .lead'), await page.evaluate(() => [...document.querySelectorAll('.memo .voice button')].map(b => b.textContent))];
    await page.click('#extra-body > .acts >> text=Scrivi un ricordo');
    return [...seen, await page.innerText('.memo-form')];
  };
  await enter(page, '?f=' + id, PASSWORD);
  let [acts, lead, plays, form] = await look(['voice'], ['voice']);
  assert.match(acts, /Registra la voce/); assert.doesNotMatch(acts + lead + form, /video/i); assert.match(form, /file audio/);
  assert.deepEqual(plays, ['▶ Ascolta la voce']);
  [acts, lead, plays, form] = await look(['film'], ['film']);
  assert.match(acts, /Aggiungi un video/); assert.doesNotMatch(acts + lead + form, /voce|audio/i); assert.match(form, /Aggiungi un video/);
  assert.deepEqual(plays, ['▶ Guarda il video']);
  // the plan has expired: what there is can be heard, nothing is added
  [acts, lead, plays, form] = await look(['film', 'voice'], []);
  assert.doesNotMatch(acts + lead + form, /voce|video|audio/i);
  assert.equal(plays.length, 2);
}));

test('a recording refused by the plan says why, and the text can still be saved', () => device({}, async page => {
  const id = await newFamily('Bozza');
  override = async (name, args) => {
    if (name !== 'get_tree') return null;
    const r = await db.rpc(name, args); Object.assign(r.body, { features: ['voice'], adds: ['voice'] }); return r;
  };
  await enter(page, '?f=' + id, PASSWORD);
  await page.evaluate(() => { memOf('p1', true); recKeep(new Blob([new Uint8Array(300)], { type: 'audio/mp4' })); memo.text = 'due parole'; drawMemories(); });
  await page.click('#memo-save');
  await page.waitForFunction(() => document.getElementById('toast').textContent.includes('non si possono aggiungere registrazioni'));
  assert.doesNotMatch(await toastText(page), /connessione/);
  await page.click('.rec >> text=Togli la registrazione');
  assert.equal(await page.isVisible('.rec'), false);
  assert.equal(await page.inputValue('#memo-text'), 'due parole');
  await page.click('#memo-save');
  await page.waitForFunction(() => !dirty && data.persons.p1.mem?.length === 1);
  // full, not refused: the message stays the one there was
  await page.evaluate(() => { adds.add('voice'); memOf('p1', true); recKeep(new Blob([new Uint8Array(300)], { type: 'audio/mp4' })); drawMemories(); });
  override = name => name === 'save_voice' ? { status: 500, body: { message: 'voices_full' } } : null;
  await page.click('#memo-save');
  await page.waitForFunction(() => document.getElementById('toast').textContent.startsWith('Registrazione non salvata'));
}));

test('a tree that is too big says what to do and keeps the copy on the device', () => device({}, async page => {
  const id = await newFamily('Campioni');
  await enter(page, '?f=' + id, PASSWORD);
  await page.evaluate(async () => { data.persons.p1.photo = 'data:image/png;base64,' + 'A'.repeat(3.3e6); markDirty(); await saveTree(); });
  assert.equal(await toastText(page), "L'albero è troppo pesante: togli qualche foto e salva di nuovo.");
  assert.equal(await page.evaluate(() => dirty), true);
  assert.equal(JSON.parse((await stored(page))['albero_v4:' + id]).persons.p1.photo.length, 22 + 3.3e6);
  await page.evaluate(async () => { delete data.persons.p1.photo; await saveTree(); });
  assert.equal(await toastText(page), 'Salvato — ora lo vedono tutti');
}));

test('a refused save leaves the changes of the others on the screen', () => device({}, async page => {
  const id = await newFamily('Esempi');
  await enter(page, '?f=' + id, PASSWORD);
  const theirs = treeOfA(); theirs.persons.p3 = { id: 'p3', name: 'Zeno Este' }; theirs.unions[0].children.push('p3'); theirs.nextP = 4;
  await db.rpc('save_tree', { p_id: id, p_password: PASSWORD, p_data: theirs });
  await page.evaluate(async () => { data.persons.p1.photo = 'data:image/png;base64,' + 'A'.repeat(3.3e6); markDirty(); await saveTree(); });
  assert.match(await toastText(page), /troppo pesante/);
  assert.equal(await page.evaluate(() => 'p3' in data.persons && $id('inner').textContent.includes('Zeno')), true);
}));

const DOWNLOAD = 'Scarica una copia di sicurezza';
const NEWER = 'Ricarica la pagina: l\'app è stata aggiornata.';
test('a tree written by a newer app is shown but not saved', () => device({}, async page => {
  const id = await newFamily('Provetti', { ...treeOfA(), format: 2, future: { a: 1 } });
  await enter(page, '?f=' + id, PASSWORD);
  assert.equal((await people(page)).length, 2);
  calls = [];
  await page.evaluate(async () => { data.persons.p1.note = 'mia'; markDirty(); await saveTree(); });
  assert.equal(await toastText(page), NEWER + DOWNLOAD);
  assert.ok(!calls.includes('save_tree'));
  const [{ data }] = await db.sql('select data from public.trees where id = $1', [id]);
  assert.deepEqual([data.format, data.future, data.persons.p1.note], [2, { a: 1 }, undefined]);
}));

test('a newer tree saved by others while this page is open stops the save too', () => device({}, async page => {
  const id = await newFamily('Modelli');
  await enter(page, '?f=' + id, PASSWORD);
  await db.rpc('save_tree', { p_id: id, p_password: PASSWORD, p_data: { ...treeOfA(), format: 2 } });
  await page.evaluate(async () => { data.persons.p1.note = 'mia'; markDirty(); await saveTree(); });
  assert.equal(await toastText(page), NEWER + DOWNLOAD);
  assert.equal(await page.evaluate(() => data.persons.p1.note), 'mia');
  const [{ data }] = await db.sql('select data from public.trees where id = $1', [id]);
  assert.deepEqual([data.format, data.persons.p1.note], [2, undefined]);
}));

test('a database without plans: everything for the first family, nothing for the others', () => device({}, async page => {
  override = async (name, args) => {
    if (name !== 'get_tree') return null;
    const r = await db.rpc(name, args); for (const k of ['name', 'features', 'adds', 'max_tree_bytes']) delete r.body?.[k]; return r;
  };
  const sets = () => page.evaluate(() => [[...features].sort(), [...adds].sort()]);
  await enter(page, '', HOME_PASSWORD);
  const all = ['film', 'places', 'story', 'video', 'voice'];
  assert.deepEqual(await sets(), [all, all]);
  assert.deepEqual(await names(page), [HOME_TITLE, HOME_TITLE]);
  await enter(page, ofA(), PASSWORD);
  assert.deepEqual(await sets(), [[], []]);
}));

for (const query of ['?ref=f&fbclid=IwAR0abc', '?ref=f&fbclid=f0c1', '?utm_source=f&fbclid=fa12', '?utm_source=f&f0=1', '?fbclid=IwAR0f-3a9Bcf-f-12_f-00aabbccdd', '?utm_source=f&utm_campaign=f-35', '?x=%E0%A4%A', '?x=100%', '?']) {
  test(`the first family's link may carry other things (${query})`, () => device({}, async page => {
    await goto(page, query); await locked(page);
    assert.equal(await page.evaluate(() => TREE_ID), HOME);
  }));
}

test('without room for the copy the page says so, and never touches the other family', () => device({}, async page => {
  const id = await newFamily('Pesanti'), B = '?f=' + id;
  await enter(page, B, PASSWORD);
  await page.evaluate(async () => { data.persons.p1.photo = 'A'.repeat(2.9e6); markDirty(); await saveTree(); });
  const copy = (await stored(page))['albero_v4:' + id];
  assert.ok(copy.length > 2.9e6);
  await enter(page, '', HOME_PASSWORD);
  await page.evaluate(() => { data.persons.p1.photo = 'A'.repeat(2.6e6); markDirty(); });
  const WARNING = /solo in questa pagina aperta: non chiuderla\.Scarica una copia di sicurezza$/;
  const check = async () => {
    await page.evaluate(() => saveTree());
    assert.match(await toastText(page), WARNING);
    assert.doesNotMatch(await toastText(page), /conservata|Ricarica/);
    assert.equal(await page.evaluate(() => dirty), true);
    const now = await stored(page);
    assert.ok(now['albero_v4:' + id] === copy && !('albero_v4' in now));
  };
  offline = true; await check(); offline = false;
  for (const message of ['tree_too_big', 'x']) { override = name => name === 'save_tree' ? { status: 400, body: { message } } : null; await check(); }
  override = null;
  await page.evaluate(() => { data.format = 2; }); await check();
  const [file] = await Promise.all([page.waitForEvent('download'), page.click('#toast .toast-action')]);
  assert.equal(file.suggestedFilename(), 'albero-famiglia.json');
}));

test('without room for the copy, but with nothing changed, the page does not speak of changes', () => device({}, async page => {
  await enter(page, '', HOME_PASSWORD);
  await page.evaluate(() => { const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === STORAGE_KEY) throw new Error('full'); set.call(this, k, v); }; });
  const say = async message => {
    override = name => name === 'save_tree' ? { status: 400, body: { message } } : null;
    await page.evaluate(() => saveTree());
    return toastText(page);
  };
  assert.equal(await say('x'), 'Errore nel salvataggio cloud.');
  assert.equal(await say('tree_too_big'), "L'albero è troppo pesante: togli qualche foto e salva di nuovo.");
  await page.evaluate(() => { data.format = 2; });
  assert.equal(await say('x'), NEWER);
}));

test('a recording that is not sent still leaves the changes of the others on the screen', () => device({}, async page => {
  const id = await newFamily('Invii');
  override = async (name, args) => {
    if (name === 'save_voice') return { status: 503, body: { message: 'offline' } };
    if (name !== 'get_tree') return null;
    const r = await db.rpc(name, args); Object.assign(r.body, { features: ['voice'], adds: ['voice'] }); return r;
  };
  await enter(page, '?f=' + id, PASSWORD);
  await page.evaluate(() => { memOf('p1', true); recKeep(new Blob([new Uint8Array(300)], { type: 'audio/mp4' })); memo.text = 'due parole'; drawMemories(); });
  const theirs = treeOfA(); theirs.persons.p3 = { id: 'p3', name: 'Zeno Este' }; theirs.unions[0].children.push('p3'); theirs.nextP = 4;
  await db.rpc('save_tree', { p_id: id, p_password: PASSWORD, p_data: theirs });
  await page.click('#memo-save');
  await page.waitForFunction(() => document.getElementById('toast').textContent.startsWith('Registrazione non salvata'));
  await page.waitForFunction(() => !memo.busy);
  assert.equal(await page.evaluate(() => $id('inner').textContent.includes('Zeno')), true);
  assert.equal(await page.inputValue('#memo-text'), 'due parole');
}));

// the others save with a newer app, just before this page saves
async function newerMeanwhile(id, data = treeOfA()) {
  const { status } = await db.rpc('save_tree', { p_id: id, p_password: PASSWORD, p_data: { ...data, format: 2 } });
  assert.equal(status, 200);
}
for (const when of ['before', 'during']) {
  test(`a memory survives a newer tree found ${when} the upload`, () => device({}, async page => {
    const id = await newFamily('Ricordi');
    override = async (name, args) => {
      if (name === 'save_voice') { await newerMeanwhile(id); return { status: 200, body: 'voce-1' }; }
      if (name !== 'get_tree') return null;
      const r = await db.rpc(name, args); Object.assign(r.body, { features: ['voice'], adds: ['voice'] }); return r;
    };
    await enter(page, '?f=' + id, PASSWORD);
    await page.evaluate(() => { memOf('p1', true); recKeep(new Blob([new Uint8Array(300)], { type: 'audio/mp4' })); memo.text = 'due parole'; drawMemories(); });
    if (when === 'before') await newerMeanwhile(id);
    calls = [];
    await page.click('#memo-save');
    await page.waitForFunction(() => document.getElementById('toast').textContent.startsWith('Ricarica la pagina'));
    await page.waitForFunction(() => !memo.busy);
    assert.equal(calls.includes('save_voice'), when === 'during');
    assert.ok(!calls.includes('save_tree'));
    assert.equal(await page.inputValue('#memo-text'), 'due parole');
    assert.equal(await page.isVisible('.rec audio'), true);
    assert.equal(await page.evaluate(() => rec.blob.size), 300);
    const [file] = await Promise.all([page.waitForEvent('download'), page.click('#toast .toast-action')]);
    assert.equal(file.suggestedFilename(), 'ricordo.m4a');
  }));
}

test('a newer tree also stops an answer and the removal of a memory', () => device({}, async page => {
  const tree = treeOfA(); tree.persons.p1.mem = [{ id: 'm1', t: 'da tenere' }]; delete tree.persons.p2.birth;
  for (const act of ['dropMemory("p1","m1")', 'saveAnswer("p2","birth","1950")']) {
    const id = await newFamily('Risposte', tree);
    await enter(page, '?f=' + id, PASSWORD);
    await newerMeanwhile(id, tree);
    await page.evaluate(act);
    assert.equal(await toastText(page), NEWER, act);
    assert.deepEqual(await page.evaluate(() => [dirty, data.persons.p1.mem.length, data.persons.p2.birth ?? null]), [false, 1, null]);
  }
}));

test('giving up at the password box still shows the changes of the others', () => device({}, async page => {
  const id = await newFamily('Rinunce');
  await enter(page, '?f=' + id, PASSWORD);
  const theirs = treeOfA(); theirs.persons.p3 = { id: 'p3', name: 'Zeno Este' }; theirs.unions[0].children.push('p3'); theirs.nextP = 4;
  await db.rpc('save_tree', { p_id: id, p_password: PASSWORD, p_data: theirs });
  override = name => name === 'save_tree' ? { status: 400, body: { message: 'wrong_password' } } : null;
  await page.evaluate(() => { data.persons.p1.note = 'mia'; markDirty(); saveTree(); });
  await page.waitForSelector('#ov-pw.open');
  await page.evaluate(() => closePw(null));
  await page.waitForFunction(() => !saving);
  assert.equal(await page.evaluate(() => $id('inner').textContent.includes('Zeno')), true);
}));

test('places go away when the answer has none, and every place of another family is shown', () => device({}, async page => {
  const id = await newFamily('Luoghi');
  await grant(id, ['places']);
  await db.sql('insert into family_private.places (tree_id, list) values ($1, $2)', [id, JSON.stringify([{ area: 'mondo', name: 'Portoprova', lat: 40, lon: 20 }, { area: 'po', name: 'Borgofinto', lat: 45, lon: 10 }, { name: 'Villaprova', lat: 41, lon: 12 }])]);
  await enter(page, '?f=' + id, PASSWORD);
  await page.evaluate(() => showSection('mappa'));
  assert.deepEqual(await page.evaluate(() => [document.querySelectorAll('.pin').length, [...document.querySelectorAll('.places .name')].map(e => e.textContent)]), [3, ['Portoprova', 'Borgofinto', 'Villaprova']]);
  await grant(id, []);
  await page.evaluate(() => refreshTree());
  assert.equal(await page.evaluate(() => places), null);
}));

test('a family named just "Famiglia" is not called so twice', () => device({}, async page => {
  await goto(page); await locked(page);
  await page.evaluate(() => setFamily(' famiglia '));
  assert.deepEqual([...await names(page), await page.title()], [NO_NAME, NO_NAME, NO_NAME]);
}));

test('a plan changed meanwhile is applied by Aggiorna', () => device({}, async page => {
  const id = await newFamily('Cambi');
  await enter(page, '?f=' + id, PASSWORD);
  assert.equal(await page.isVisible('.controls [data-feature="places"]'), false);
  await grant(id, ['places']);
  await page.evaluate(() => refreshTree());
  assert.equal(await page.isVisible('.controls [data-feature="places"]'), true);
}));
