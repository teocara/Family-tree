// The page was split into files without changing it: put back together, they are
// the old <style> and <script>. Goes away with the first real change to the code.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const original = execFileSync('git', ['show', 'd65ed9c:index.html'], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 25 });
const page = readFileSync(root + 'index.html', 'utf8');

// the lines between the opening and the closing tag
const inside = tag => original.split(`<${tag}>\n`)[1].split(`</${tag}>`)[0];
const links = [...page.matchAll(/<link rel="stylesheet" href="(css\/[^"]*)">/g)].map(m => m[1]);
const scripts = [...page.matchAll(/<script src="([^"]*)"><\/script>/g)].map(m => m[1]);
const file = ref => root + ref.split('?')[0];
const joined = refs => refs.map(r => readFileSync(file(r), 'utf8')).join('');

test('every tag points to a file that exists, all with the same ?v=', () => {
  assert.equal(links.length, 4);
  assert.equal(scripts.length, 30);
  for (const ref of [...links, ...scripts]) assert.ok(existsSync(file(ref)), ref);
  assert.deepEqual([...new Set([...links, ...scripts].map(r => r.split('?')[1]))], ['v=1']);
});

test('the scripts joined in tag order are the old <script>', () => {
  assert.equal(joined(scripts), inside('script'));
});

test('the stylesheets joined in tag order are the old <style>', () => {
  assert.equal(joined(links), inside('style'));
});

test('nothing else in the page changed', () => {
  const bare = s => s
    .replace(/<style>\n[\s\S]*<\/style>\n/, 'CSS\n').replace(/<script>\n[\s\S]*<\/script>\n/, 'JS\n')
    .replace(/(<link rel="stylesheet" href="css\/[^"]*">\n)+/, 'CSS\n').replace(/(<script src="[^"]*"><\/script>\n)+/, 'JS\n');
  assert.equal(bare(page), bare(original));
});
