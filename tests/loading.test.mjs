// Every file of the app is needed. If one does not arrive the page says so and does not
// start, whichever it is and whatever the link.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { serve } from './serve.mjs';
import { sampleTree } from './fixtures.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('..', import.meta.url));
const FILES = [...readFileSync(root + 'index.html', 'utf8').matchAll(/<(?:script src|link rel="stylesheet" href)="([^"?]+)\?v=/g)].map(m => m[1]);
const TEXT = 'Non riesco a caricare tutta l’app. Controlla la connessione e ricarica.';
const LINKS = ['', '?f=f-0123456789abcdef', '?invito=' + 'a'.repeat(32)];
const PHONE = { width: 390, height: 844 };

let calls = [];
const rpc = name => {
  calls.push(name);
  return name === 'get_tree' ? { status: 200, body: { data: sampleTree(), updated_at: '2026-12-30T18:00:00Z', name: 'Prova', features: [], adds: [] } }
    : { status: 200, body: name === 'check_invite' ? 'ok' : null };
};
let site, browser;
before(async () => { site = await serve({ root, rpc, config: () => ({ CONTACT: { name: 'Prova', email: 'prova@example.org' } }) }); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await site?.close(); });

// a device already let in; `answer(route, file)` decides about each request, and may leave it alone
async function visit({ query = '', answer = () => {}, fonts = r => r.fulfill({ status: 200, contentType: 'text/css', body: '' }) }, body) {
  const context = await browser.newContext({ viewport: PHONE, reducedMotion: 'reduce', locale: 'it-IT', serviceWorkers: 'block' });
  try {
    await context.addInitScript(() => {
      for (const id of ['', ':f-0123456789abcdef']) { localStorage.setItem('albero_password_2' + id, 'parola-di-prova'); localStorage.setItem('albero_io' + id, '-'); }
      // what the lock screen said, from the first moment to the last
      window.said = [];
      new MutationObserver(() => { const t = document.getElementById('lock-say')?.textContent; if (t && t !== window.said.at(-1)) window.said.push(t); }).observe(document, { childList: true, subtree: true, characterData: true });
    });
    await context.route('**/*', async route => {
      const u = new URL(route.request().url());
      if (/^(data|blob):/.test(u.protocol)) return route.continue();
      if (u.origin !== site.url) return /^fonts\./.test(u.hostname) ? fonts(route) : route.abort();
      if (!await answer(route, u.pathname.slice(1))) await route.continue();
    });
    calls = [];
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    await page.goto(site.url + '/index.html' + query);
    await body(page);
  } finally { await context.close(); }
}
async function saysSo(page, label) {
  const seen = await page.evaluate(() => {
    const all = [...document.querySelectorAll('body *')].filter(e => !['SCRIPT', 'STYLE'].includes(e.tagName) && e.checkVisibility());
    const say = document.getElementById('lock-say'), go = document.getElementById('lock-reload'), r = e => e.getBoundingClientRect();
    return { text: document.body.innerText.trim().split(/\s*\n\s*/), outside: all.filter(e => !e.closest('#lock')).length, role: say.getAttribute('role'),
      controls: [...document.querySelectorAll('button,input,a')].filter(e => e.checkVisibility()).map(e => e.id), size: parseFloat(getComputedStyle(say).fontSize),
      tall: go && r(go).height, fits: go && r(go).bottom <= innerHeight && r(say).top >= 0 && r(say).right <= innerWidth };
  });
  assert.deepEqual(seen.text.slice(-2), [TEXT, 'Ricarica'], label);
  assert.equal(seen.text.length, 3, label + ': ' + seen.text);   // the title, the words, the button
  assert.deepEqual([seen.outside, seen.role, seen.controls], [0, 'status', ['lock-reload']], label);
  assert.ok(seen.size >= 16 && seen.tall >= 44 && seen.fits, label + ': ' + JSON.stringify(seen));
  assert.deepEqual(calls, [], label + ': the app started');
}
const told = page => page.waitForSelector('#lock-reload');

test('the list of the files is the whole list', () => {
  assert.ok(FILES.length > 30);
  assert.equal(FILES.at(-1), 'js/boot.js');
  const html = readFileSync(root + 'index.html', 'utf8');
  assert.equal(FILES.length, html.match(/(?:src|href)="(?:css|js)\//g).length);
  assert.ok(html.indexOf("addEventListener('error'") < html.indexOf(FILES[0]) && html.includes("addEventListener('error'"));
});

for (const query of LINKS) for (const file of FILES) test(`${file} missing (${query.slice(0, 8) || 'home'})`, () =>
  visit({ query, answer: (r, f) => f === file && (r.abort(), true) }, async page => { await told(page); await page.waitForTimeout(50); await saysSo(page, file); }));

test('a file answered with an error, or given up late, counts as missing', async () => {
  for (const file of ['css/base.css', 'css/sections.css', 'js/core/merge.js', 'js/boot.js']) {
    await visit({ answer: (r, f) => f === file && (r.fulfill({ status: 404, contentType: 'text/plain', body: 'no' }), true) }, async page => { await told(page); await saysSo(page, file); });
    await visit({ answer: async (r, f) => { if (f !== file) return false; await new Promise(ok => setTimeout(ok, 600)); await r.abort(); return true; } },
      async page => { await told(page); await page.waitForTimeout(200); await saysSo(page, file + ' late'); });
  }
});

test('everything missing at once still says so, once', () => visit({ answer: (r, f) => FILES.includes(f) && (r.abort(), true) }, async page => {
  await told(page); await saysSo(page, 'all');
  assert.equal(await page.locator('#lock-reload').count(), 1);
}));

test('"Ricarica" opens the app once the file is there, with the keyboard too', () => {
  let missing = true;
  return visit({ answer: (r, f) => missing && f === 'js/sections/news.js' && (r.abort(), true) }, async page => {
    await told(page); missing = false;
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'lock-reload');
    await page.keyboard.press('Enter');
    await page.waitForSelector('body:not(.locked) #inner > *', { state: 'attached' });
  });
});

for (const query of LINKS) test(`without the outside fonts the app starts, and never says otherwise (${query.slice(0, 8) || 'home'})`, () =>
  visit({ query, fonts: r => r.abort() }, async page => {
    await page.waitForSelector(query.startsWith('?invito') ? '.create input' : 'body:not(.locked) #inner > *', { state: 'attached' });
    assert.ok(!(await page.evaluate(() => window.said)).includes(TEXT));
    assert.equal(await page.locator('#lock-reload').count(), 0);
  }));

test('a photo that does not load is not a missing file', () => visit({}, async page => {
  await page.waitForSelector('body:not(.locked) #inner > *', { state: 'attached' });
  await page.evaluate(() => Promise.all(['js/foto.jpg', 'css/foto.jpg'].map(src => new Promise(ok => {
    const i = new Image(); i.onerror = ok; i.src = src; document.getElementById('inner').append(i);
  }))));
  assert.equal(await page.locator('#lock-reload').count(), 0);
  assert.equal(await page.evaluate(() => window.fileMissing), undefined);
}));
