// The sections of the app come from one list: links, menus, opening, closing
// and the back button all follow it.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { serve } from './serve.mjs';
import { sampleNews, samplePlaces, sampleStory, sampleTree } from './fixtures.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('..', import.meta.url));
const PASSWORD = 'parola-di-prova';
const PHONE = { width: 390, height: 844 }, DESKTOP = { width: 1280, height: 800 };

// what is on screen for each section, and what has the keyboard
const SECTIONS = {
  statistiche: ['#stats', 'stats-close', 'statistiche'],
  parentela: ['#bond', 'bond-close', 'altro'],
  novita: ['#extra[aria-label="Novità"]', 'extra-close', 'novita'],
  ricordi: ['#extra[aria-label="Ricordi"]', 'extra-close', 'ricordi'],
  mappa: ['#extra[aria-label="Mappa dei luoghi"]', 'extra-close', 'altro'],
  storia: ['#story', 'story-close', 'storia'],
  video: ['#video', 'video-close', 'albero'],
};
const ALTRO = ['Aggiungi una persona', 'Cerca una persona', 'Vedi tutto l’albero', 'Che parentela abbiamo?', 'Mappa dei luoghi',
  'Guarda il video della famiglia', 'Crea il PDF', 'Condividi il link', 'Aggiorna l’albero', 'Cambia persona',
  'Scarica una copia di sicurezza', 'Dimentica la password'];

let calls = [], news = sampleNews, plan = {};   // plan: what the database says this family may use
const rpc = (name, args) => {
  calls.push(name);
  if (args.p_password !== PASSWORD) return { status: 400, body: { message: 'wrong_password' } };
  if (name === 'get_tree') return { status: 200, body: { data: sampleTree(), updated_at: '2026-12-30T18:00:00Z', story: sampleStory(), places: samplePlaces(), news_at: '2026-12-30T18:00:00Z', ...plan } };
  if (name === 'get_tree_version') return { status: 200, body: '2026-12-30T18:00:00Z' };
  if (name === 'get_news') return { status: 200, body: { news: news() } };
  return { status: 404, body: { message: 'not_found' } };   // no video in the tests
};

let site, browser;
before(async () => { site = await serve({ root, rpc }); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await site?.close(); });

// runs `body` in a fresh page, already let in
async function app({ hash = '', query = '', size = DESKTOP, me = '-' }, body) {
  const context = await browser.newContext({ viewport: size, reducedMotion: 'reduce', locale: 'it-IT', serviceWorkers: 'block' });
  const problems = [];
  try {
    await context.route(u => u.origin !== site.url, route => {
      const u = new URL(route.request().url());
      if (/^fonts\./.test(u.hostname)) return route.fulfill({ status: 200, contentType: 'text/css', body: '' });
      if (u.protocol === 'data:' || u.protocol === 'blob:') return route.continue();
      problems.push('request outside the local server: ' + u.origin);
      return route.abort();
    });
    await context.addInitScript(({ password, me }) => {
      localStorage.setItem('albero_password_2', password);
      if (me) localStorage.setItem('albero_io', me);
    }, { password: PASSWORD, me });
    const page = await context.newPage();
    page.on('pageerror', e => problems.push(e.message));
    calls = [];
    await page.goto(site.url + '/index.html' + query + hash);
    await page.waitForSelector('body:not(.locked) #inner > *', { state: 'attached' });
    await page.waitForTimeout(200);   // the starting view is set shortly after unlocking
    await body(page);
    assert.deepEqual(problems, []);
  } finally { await context.close(); }
}
const link = page => page.evaluate(() => location.hash);
// every window that covers the tree
const open = page => page.evaluate(() => [...document.querySelectorAll('.stats.open,.video.open')].map(e => e.id));
const settled = (page, hash, ids) => page.waitForFunction(([hash, ids]) =>
  location.hash === hash && [...document.querySelectorAll('.stats.open,.video.open')].map(e => e.id).sort().join() === ids.sort().join(), [hash, ids]);
const tab = page => page.evaluate(() => document.querySelector('#mnav [aria-current]')?.dataset.tab);
const menu = page => page.evaluate(() => { navTo('altro'); return [...document.querySelectorAll('#sheet-list button')].map(b => b.firstChild.textContent); });

for (const [id, [box, close, lit]] of Object.entries(SECTIONS)) {
  test(`#${id} opens from its link, and the back button closes it`, () => app({ hash: '#' + id, size: PHONE }, async page => {
    await page.waitForSelector(box + '.open');
    assert.equal((await open(page)).length, 1);
    assert.equal(await page.evaluate(() => sectionOpen()), id);
    assert.equal(await page.evaluate(() => document.activeElement.id), close);
    assert.equal(await tab(page), lit);
    await page.evaluate(() => closeSections());
    assert.deepEqual(await open(page), []);
    assert.equal(await link(page), '');
    assert.equal(await page.evaluate(() => sectionOpen()), null);
    // opened from the tree, with the back button and then forward
    await page.evaluate(id => showSection(id), id);
    await page.waitForSelector(box + '.open');
    assert.equal(await link(page), '#' + id);
    await page.goBack(); await settled(page, '', []);
    assert.equal(await tab(page), 'albero');
    await page.goForward(); await settled(page, '#' + id, [box.match(/#(\w+)/)[1]]);
  }));
}

test('the button of each section closes it and keeps the rest of the address', () => app({ query: '?x=prova' }, async page => {
  for (const [id, [, close]] of Object.entries(SECTIONS)) {
    await page.evaluate(id => showSection(id), id);
    await page.click('#' + close);
    assert.deepEqual(await open(page), [], id);
    assert.equal(await page.evaluate(() => location.search + location.hash), '?x=prova', id);
  }
}));

test('#video opened from #storia goes back to #storia', () => app({ hash: '#storia' }, async page => {
  for (const leave of [() => page.goBack(), () => page.click('#video-close'), () => page.keyboard.press('Escape')]) {
    await page.click('.video-card');
    await settled(page, '#video', ['story', 'video']);
    assert.equal(await page.evaluate(() => sectionOpen()), 'video');
    await leave();
    await settled(page, '#storia', ['story']);
    assert.equal(await page.evaluate(() => sectionOpen()), 'storia');
  }
  await page.keyboard.press('Escape');
  await settled(page, '', []);
}));

test('closing everything from the video leaves the tree', () => app({ hash: '#storia' }, async page => {
  await page.evaluate(() => { openVideo(); closeSections(); });
  await settled(page, '', []);
}));

test('a link to another section closes the one that was open', () => app({ hash: '#storia' }, async page => {
  for (const [hash, box] of [['#video', 'story,video'], ['#mappa', 'extra'], ['#parentela', 'bond'], ['#statistiche', 'stats'], ['#storia', 'story'], ['#sconosciuta', '']]) {
    await page.evaluate(h => { location.hash = h; }, hash);
    await settled(page, hash, box ? box.split(',') : []);
  }
}));

test('a memory opened from Novità goes back to Novità', () => app({ hash: '#novita' }, async page => {
  await page.click('#extra-body .tile:has-text("Leggi")');
  await page.waitForSelector('#extra.open[aria-label="Ricordi"]');
  await page.goBack();
  await page.waitForSelector('#extra.open[aria-label="Novità"]');
}));

test('Novità asks the database again each time it opens, not when the tree is drawn again', () => app({ hash: '#novita' }, async page => {
  const asked = () => calls.filter(c => c === 'get_news').length;
  await page.waitForSelector('#extra .tile');
  await page.evaluate(() => render());
  await page.waitForTimeout(100);
  assert.equal(asked(), 1);
  await page.evaluate(() => { closePage(); openPage('novita'); });
  await page.waitForSelector('#extra .tile');
  assert.equal(asked(), 2);
}));

test('Novità says how many changes were too many to list', async () => {
  const at = '2026-12-30T18:00:00Z', older = '2026-11-02T09:00:00Z';
  news = () => [{ at, events: [{ k: 'new', id: 'p14' }, { k: 'more', n: 5000 }] }, { at, events: [{ k: 'more', n: 432 }] }, { at: older, events: [{ k: 'more', n: 1 }] }];
  try {
    await app({ hash: '#novita' }, async page => {
      await page.waitForSelector('#extra-body h3');
      assert.deepEqual(await page.$$eval('#extra-body h3', all => all.map(h => { const text = []; for (let e = h.nextElementSibling; e && e.tagName !== 'H3'; e = e.nextElementSibling) text.push(e.textContent); return text.at(-1); })),
        ['Altre modifiche non elencate, perché qui non ci stanno tutte: 5432.', 'Altre modifiche non elencate, perché qui non ci stanno tutte: 1.']);
      assert.equal(await page.locator('#extra-body .tile').count(), 1);
    });
  } finally { news = sampleNews; }
});

test('leaving Ricordi stops a recording', () => app({ hash: '#ricordi' }, async page => {
  for (const leave of ['closePage()', 'navTo("storia")', 'showSection("mappa")', 'closeSections()']) {
    const stopped = await page.evaluate(leave => {
      let stopped = 0; openPage('ricordi');
      rec.mr = { state: 'recording', stop() { stopped++; rec.mr = null; } };
      (0, eval)(leave); rec.mr = null; return stopped;
    }, leave);
    assert.equal(stopped, 1, leave);
  }
}));

test('only the map uses the wide page', () => app({}, async page => {
  const wide = id => page.evaluate(id => { showSection(id); return $id('extra-body').classList.contains('wide-page'); }, id);
  assert.deepEqual([await wide('mappa'), await wide('ricordi'), await wide('mappa'), await wide('novita')], [true, false, true, false]);
}));

test('"Chi sei?" waits until the section opened from a link is closed', () => app({ hash: '#statistiche', size: PHONE, me: null }, async page => {
  const asking = () => page.evaluate(() => $id('pick').classList.contains('open'));
  assert.equal(await asking(), false);
  await page.click('#stats-close');
  await page.waitForSelector('#pick.open');
}));

test('the phone menu: same entries, same order, every tab opens its section', () => app({ size: PHONE, me: 'p7' }, async page => {
  assert.deepEqual(await menu(page), ALTRO);
  assert.deepEqual(await page.evaluate(() => menuSections('altro').map(s => s.id)), ['parentela', 'mappa', 'video']);
  assert.deepEqual(await page.evaluate(() => menuSections('bar').map(s => s.id)), ['storia', 'ricordi', 'novita', 'statistiche']);
  await page.evaluate(() => closeSheet());
  for (const id of ['storia', 'ricordi', 'novita', 'statistiche', 'storia']) {
    await page.click(`#mnav [data-tab="${id}"]`);
    await settled(page, '#' + id, [SECTIONS[id][0].match(/#(\w+)/)[1]]);
    assert.equal(await tab(page), id);
  }
  await page.click('#mnav [data-tab="albero"]');
  await settled(page, '', []);
  assert.equal(await tab(page), 'albero');
}));

test('a new section appears in Altro and works without other changes', () => app({ size: PHONE }, async page => {
  await page.evaluate(() => {
    window.seen = [];
    addSection({ id: 'prova', title: 'Sezione di prova', hint: 'Solo per le prove', menu: 'altro',
      open(box) { seen.push('open'); box.replaceChildren(bk('h2', '', 'Eccomi')); }, close() { seen.push('close'); } });
  });
  assert.deepEqual(await menu(page), ALTRO.toSpliced(6, 0, 'Sezione di prova'));
  await page.click('#sheet-list button:has-text("Sezione di prova")');
  await page.waitForSelector('#extra.open[aria-label="Sezione di prova"] h2:has-text("Eccomi")');
  await settled(page, '#prova', ['extra']);
  assert.equal(await tab(page), 'altro');
  await page.goBack(); await settled(page, '', []);
  await page.goForward(); await settled(page, '#prova', ['extra']);
  await page.click('#extra-close'); await settled(page, '', []);
  assert.deepEqual(await page.evaluate(() => seen), ['open', 'close', 'open', 'close']);
}));

test('a new section may bring its own window', () => app({}, async page => {
  await page.evaluate(() => {
    let on = false;
    addSection({ id: 'prova', title: 'Prova', menu: 'altro', open() { on = true; }, close() { on = false; }, isOpen: () => on });
    showSection('storia'); showSection('prova');
  });
  assert.deepEqual(await open(page), []);
  assert.equal(await page.evaluate(() => sectionOpen()), 'prova');
  await page.goBack();
  await page.waitForFunction(() => sectionOpen() === null);
}));

const PLACES_BUTTONS = '.controls [onclick*="mappa"]';
test('without "places" the map, its button and its link are gone', () => app({ hash: '#mappa' }, async page => {
  await page.waitForSelector('#extra.open');
  await page.evaluate(() => { features.delete('places'); applyFeatures(); });
  await settled(page, '', []);
  assert.equal(await page.isVisible(PLACES_BUTTONS), false);
  assert.ok(!(await menu(page)).includes('Mappa dei luoghi'));
  await page.evaluate(() => closeSheet());
  await page.evaluate(() => { location.hash = '#mappa'; });
  await settled(page, '', []);
  await page.evaluate(() => showSection('mappa'));
  await settled(page, '', []);
  await page.evaluate(() => { features.add('places'); applyFeatures(); });
  assert.equal(await page.isVisible(PLACES_BUTTONS), true);
}));

test('a page opened at #mappa without "places" shows the tree', async () => {
  plan = { features: ['story', 'video'], adds: [] };
  try {
    await app({ hash: '#mappa' }, async page => {
      await settled(page, '', []);
      assert.equal(await page.isVisible(PLACES_BUTTONS), false);
    });
  } finally { plan = {}; }
});

test('only sections in the shared window are drawn again with its box', () => app({}, async page => {
  assert.deepEqual(await page.evaluate(() => {
    const got = [];
    addSection({ id: 'sua', title: 'Sua', open() {}, isOpen: () => true, draw: (...a) => got.push(a.length) });
    addSection({ id: 'comune', title: 'Comune', open() {}, draw: box => got.push(box.id) });
    page = 'comune'; redrawSections(); page = null; return got;
  }), [0, 'extra-body']);
}));

for (const [name, size] of [['phone', PHONE], ['computer', DESKTOP], ['phone on its side', { width: 740, height: 360 }]]) {
  test(`without "story" and "video" their buttons disappear (${name})`, () => app({ size }, async page => {
    const shown = () => page.evaluate(() => [...document.querySelectorAll('button')].filter(b => b.getClientRects().length && /openStory|openVideo|'storia'/.test(b.getAttribute('onclick'))).length);
    assert.ok(await shown() > 0);
    await page.evaluate(() => { features.delete('story'); features.delete('video'); applyFeatures(); });
    assert.equal(await shown(), 0);
    if (size === PHONE) {   // the other tabs fill the bar
      const end = await page.evaluate(() => [...document.querySelectorAll('#mnav button')].at(-1).getBoundingClientRect().right);
      assert.ok(Math.abs(end - size.width) < 1, 'gap at the end of the bar');
    }
  }));
}

test('the video card leaves the story when only "video" is missing', () => app({ hash: '#storia' }, async page => {
  await page.evaluate(() => { features.delete('video'); applyFeatures(); });
  assert.equal(await page.isVisible('.video-card'), false);
  assert.equal(await page.isVisible('#story-body'), true);
}));
