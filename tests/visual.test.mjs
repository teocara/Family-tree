// The split page must look exactly like the old single file: same family, same
// clock, no animations, no outside fonts, compared pixel by pixel.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { serve } from './serve.mjs';
import { sampleNews, samplePlaces, sampleStory, sampleTree } from './fixtures.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('..', import.meta.url));
const PASSWORD = 'parola-di-prova';
const SIZES = [{ width: 390, height: 844 }, { width: 1280, height: 800 }];
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];
// set VISUAL_OUT to a folder to keep the pictures
const out = process.env.VISUAL_OUT;

const problems = [];
const rpc = (name, args) => {
  if (args.p_password !== PASSWORD) return { status: 400, body: { message: 'wrong_password' } };
  if (name === 'get_tree') return { status: 200, body: { data: sampleTree(), updated_at: '2026-12-30T18:00:00Z', story: sampleStory(), places: samplePlaces(), news_at: '2026-12-30T18:00:00Z' } };
  if (name === 'get_tree_version') return { status: 200, body: '2026-12-30T18:00:00Z' };
  if (name === 'get_news') return { status: 200, body: { news: sampleNews() } };
  problems.push('unexpected database call: ' + name);
  return { status: 404, body: {} };
};

let oldRoot, sites, browser;
before(async () => {
  oldRoot = mkdtempSync(join(tmpdir(), 'albero-old-'));
  writeFileSync(join(oldRoot, 'index.html'), execFileSync('git', ['show', '49fdfcd:index.html'], { cwd: root, maxBuffer: 1 << 25 }));
  sites = [await serve({ root: oldRoot, rpc }), await serve({ root, rpc })];
  // rounded corners must be drawn the same way however the page happened to load
  browser = await chromium.launch({ args: ['--disable-partial-raster', '--disable-skia-runtime-opts', '--disable-gpu'] });
  if (out) mkdirSync(out, { recursive: true });
});
after(async () => {
  await browser?.close();
  for (const s of sites || []) await s.close();
  if (oldRoot) rmSync(oldRoot, { recursive: true, force: true });
});

const STILL = '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important;scroll-behavior:auto!important}';

async function shoot(site, size, scene) {
  const context = await browser.newContext({ viewport: size, reducedMotion: 'reduce', locale: 'it-IT', timezoneId: 'Europe/Rome', serviceWorkers: 'block' });
  try {
    // nothing may leave this machine
    await context.route(u => u.origin !== site.url, route => {
      const u = new URL(route.request().url());
      if (u.protocol === 'data:') return route.continue();
      if (FONT_HOSTS.includes(u.hostname)) return route.fulfill({ status: 200, contentType: 'text/css', body: '' });
      problems.push('request outside the local server: ' + u.origin);
      return route.abort();
    });
    await context.addInitScript(({ password, me }) => {
      let seed = 7; Math.random = () => (seed = seed * 48271 % 2147483647) / 2147483647;
      if (password) localStorage.setItem('albero_password_2', password);
      if (me) localStorage.setItem('albero_io', me);
    }, { password: scene.locked ? null : PASSWORD, me: scene.me === undefined ? '-' : scene.me });
    const page = await context.newPage();
    page.on('pageerror', e => problems.push(`${scene.name}: ${e.message}`));
    page.on('console', m => { if (m.type() === 'error') problems.push(`${scene.name}: ${m.text()}`); });
    await page.clock.setFixedTime(new Date('2027-01-01T12:00:00Z'));
    // a phone with a strip at the bottom, in pixels
    if (scene.strip) await (await context.newCDPSession(page)).send('Emulation.setSafeAreaInsetsOverride', { insets: { bottom: scene.strip } });
    await page.goto(site.url + '/index.html' + (scene.hash || ''));
    await page.addStyleTag({ content: STILL });
    if (scene.locked) await page.waitForSelector('#lock:not(.waiting)');
    else await page.waitForSelector('body:not(.locked) #inner > *', { state: 'attached' });
    await page.waitForTimeout(400); // the starting view is set shortly after unlocking
    if (scene.act) await page.evaluate(scene.act);
    await page.waitForSelector(scene.shows, { state: scene.print ? 'attached' : 'visible' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(400);
    if (scene.print) await page.emulateMedia({ media: 'print' });
    const shots = [await page.screenshot({ fullPage: !!scene.print })];
    // what does not fit on the screen: the same page again, at its end
    if (scene.scrolls) {
      const at = await page.evaluate(s => { const e = document.querySelector(s); e.scrollTop = e.scrollHeight; return e.scrollTop; }, scene.scrolls);
      await page.waitForTimeout(100);
      shots.push(Buffer.from(String(at)), await page.screenshot());
    }
    return shots;
  } finally {
    await context.close();
  }
}

// grandparents and great-grandparents came after the old page: everything else must still match
const withoutElders = () => document.querySelector('.elders')?.remove();

const SCENES = [
  { name: 'blocco', locked: true, shows: '#lock-input' },
  { name: 'albero', shows: '#inner > *' },
  { name: 'chi-sei', me: null, shows: '.pick', phone: true, scrolls: '#pick-list', height: 560 },
  { name: 'la-mia-famiglia', me: 'p7', act: withoutElders, shows: 'body.fam-on', phone: true, scrolls: '#fam' },
  { name: 'striscia-in-basso', me: 'p7', strip: 34, act: withoutElders, shows: 'body.fam-on', phone: true, scrolls: '#fam' },
  { name: 'statistiche', hash: '#statistiche', shows: '#stats.open', scrolls: '#stats' },
  { name: 'parentela', hash: '#parentela', shows: '#bond.open' },
  { name: 'parentela-trovata', hash: '#parentela', act: () => { bond.a = 'p12'; bond.b = 'p9'; renderBond(); }, shows: '#bond .answer', scrolls: '#bond' },
  { name: 'novita', hash: '#novita', shows: '#extra.open .tile', scrolls: '#extra' },
  { name: 'ricordi', hash: '#ricordi', shows: '#extra.open', scrolls: '#extra' },
  { name: 'mappa', hash: '#mappa', shows: '#extra.open svg.map', scrolls: '#extra' },
  { name: 'storia', hash: '#storia', shows: '#story.open', scrolls: '#story' },
  { name: 'altro', me: 'p7', act: () => { document.querySelector('.elders')?.remove(); navTo('altro'); }, shows: '#sheet.open', phone: true, scrolls: '#sheet>div' },
  { name: 'aggiungi', act: () => openAddRoot(), shows: '#ov-add.open' },
  { name: 'pdf', act: () => buildBook(), shows: '#book > *', print: true },
];

for (const size of SIZES) {
  for (const scene of SCENES) {
    if (scene.phone && size.width > 640) continue;
    const label = `${scene.name} ${size.width}x${size.height}`;
    test(label + ' looks as before', async () => {
      problems.length = 0;
      const view = { ...size, ...(scene.height && { height: scene.height }) };   // shorter when everything would fit
      const [was, is] = [await shoot(sites[0], view, scene), await shoot(sites[1], view, scene)];
      if (out) for (const [v, shots] of [['old', was], ['new', is]]) for (const [end, png] of [['', shots[0]], ['-end', shots[2]]])
        if (png) writeFileSync(join(out, `${scene.name}-${size.width}${end}-${v}.png`), png);
      assert.deepEqual(problems, []);
      assert.ok(was[0].equals(is[0]), label + ': the pictures differ');
      if (!scene.scrolls) return;
      assert.equal(String(is[1]), String(was[1]), label + ': the page is not as long as before');
      if (size.width < 640) assert.ok(+was[1] > 0, label + ': nothing to scroll, the end was not compared');
      assert.ok(was[2].equals(is[2]), label + ': the pictures differ at the end of the page');
    });
  }
}

test('above the parents stand the grandparents and the great-grandparents, couple by couple', async () => {
  problems.length = 0;
  const context = await browser.newContext({ viewport: SIZES[0], reducedMotion: 'reduce', locale: 'it-IT', serviceWorkers: 'block' });
  try {
    await context.route(u => u.origin !== sites[1].url, r => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
    await context.addInitScript(p => { localStorage.setItem('albero_password_2', p); localStorage.setItem('albero_io', 'p12'); }, PASSWORD);
    const page = await context.newPage();
    page.on('pageerror', e => problems.push(e.message));
    await page.goto(sites[1].url + '/index.html');
    await page.waitForSelector('body.fam-on #fam .hero');
    const shown = pid => page.evaluate(p => { famGo(p); return [...document.querySelectorAll('.elders h3,.elders .couple')].map(e => e.matches('h3') ? e.textContent : [...e.querySelectorAll('b')].map(b => b.textContent)); }, pid);
    assert.deepEqual(await shown('p12'), ['Bisnonni', ['Ettore Provetti', 'Adele Campioni'], 'Nonni', ['Bruno Provetti', 'Dina Esempi']]);
    assert.deepEqual(await shown('p7'), ['Nonni', ['Ettore Provetti', 'Adele Campioni']]);
    assert.deepEqual(await shown('p3'), []);
    // both sides, one half known: nobody is put beside someone else's partner
    await page.evaluate(() => {
      Object.assign(data.persons, { q1: { id: 'q1', name: 'Sara Saggi' }, q2: { id: 'q2', name: 'Tito Esempi' }, q3: { id: 'q3', name: 'Ugo Esempi' } });
      data.unions.push({ id: 'v1', partners: ['q1'], children: ['p10'] }, { id: 'v2', partners: ['q2', 'q3'], children: ['p5'] });
    });
    assert.deepEqual(await shown('p12'), ['Bisnonni', ['Ettore Provetti', 'Adele Campioni'], ['Tito Esempi', 'Ugo Esempi'], 'Nonni', ['Bruno Provetti', 'Dina Esempi'], ['Sara Saggi']]);
    assert.ok(await page.evaluate(() => document.querySelector('.elders').getBoundingClientRect().bottom <= document.querySelector('.hero').getBoundingClientRect().top && document.getElementById('fam').scrollWidth <= innerWidth));
    // a surname that fits on a line of its own is not divided
    assert.deepEqual(await page.evaluate(() => {
      Object.assign(data.persons.q2, { name: 'Giulio Campanelli' }); Object.assign(data.persons.q3, { name: 'Mariantonietta Esempi' }); renderFam();
      return ['Giulio Campanelli', 'Mariantonietta Esempi'].map(n => getComputedStyle([...document.querySelectorAll('.elders b')].find(b => b.textContent === n)).hyphens);
    }), ['manual', 'auto']);
    // the whole of both generations, long names, an iPhone with the bars of Safari: the name is on the screen
    await page.evaluate(() => {
      const name = i => 'Mariantonietta Bartolomeazzi ' + i;
      for (const [u, child, a, b] of [['w1', 'p3', 'p1', 'p2'], ['w3', 'q1', 'r1', 'r2'], ['w4', 'r5', 'r3', 'r4']]) {
        for (const i of [child, a, b]) data.persons[i] ??= { id: i, name: name('') .trim() };
        if (!data.unions.some(x => x.children.includes(child))) data.unions.push({ id: u, partners: [a, b], children: [child] });
      }
      data.unions.find(x => x.id === 'v1').partners.push('r5'); famTrail = []; famPid = 'p12'; renderFam();
    });
    for (const size of [{ width: 390, height: 664 }, { width: 360, height: 640 }]) {
      await page.setViewportSize(size);
      const seen = await page.evaluate(() => ({ people: document.querySelectorAll('.elders .tile').length, name: document.querySelector('.hero h2').getBoundingClientRect().bottom, bar: document.getElementById('mnav').getBoundingClientRect().top,
        small: Math.min(...[...document.querySelectorAll('.elders .tile')].map(e => e.getBoundingClientRect().height)), wide: [...document.querySelectorAll('.elders .tile')].some(e => e.scrollWidth > e.clientWidth) }));
      if (out) writeFileSync(join(out, `nonni-${size.width}.png`), await page.screenshot());
      assert.equal(seen.people, 12); assert.ok(seen.name <= seen.bar, JSON.stringify(seen)); assert.ok(seen.small >= 44 && !seen.wide, JSON.stringify(seen));
    }
    if (out) writeFileSync(join(out, 'nonni.png'), await page.screenshot());
    await page.click('.elders .tile');
    assert.equal(await page.textContent('.hero h2'), 'Ettore Provetti');
    assert.deepEqual(problems, []);
  } finally { await context.close(); }
});
