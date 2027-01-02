// Two people saving at the same time, and trees written by a newer app. Only
// plain data: the scripts run here without a page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { sampleTree } from './fixtures.mjs';

function load() {
  const context = vm.createContext({ location: { search: '' }, URLSearchParams });
  for (const file of ['config', 'core/cloud', 'core/merge'])
    vm.runInContext(readFileSync(new URL(`../js/${file}.js`, import.meta.url), 'utf8'), context, { filename: file });
  return vm.runInContext('({ mergeTree, migrate, treeTooNew })', context);
}
const app = load();
const plain = o => JSON.parse(JSON.stringify(o));   // objects from the other context have other prototypes
const merge = (base, mine, theirs) => plain(app.mergeTree(base, mine, theirs).tree);
const tree = (more = {}) => ({ ...sampleTree(), ...more });

test('a general field changed only here stays changed', () => {
  assert.equal(merge(tree({ motto: 'a' }), tree({ motto: 'b' }), tree({ motto: 'a' })).motto, 'b');
  assert.deepEqual(merge(tree(), tree({ places: [{ n: 1 }] }), tree()).places, [{ n: 1 }]);
  assert.ok(!('motto' in merge(tree({ motto: 'a' }), tree(), tree({ motto: 'a' }))));
});

test('a general field changed only by the others stays theirs', () => {
  assert.equal(merge(tree({ motto: 'a' }), tree({ motto: 'a' }), tree({ motto: 'c' })).motto, 'c');
  assert.equal(merge(tree(), tree(), tree({ motto: 'c' })).motto, 'c');
  assert.ok(!('motto' in merge(tree({ motto: 'a' }), tree({ motto: 'a' }), tree())));
});

test('different general fields changed on both sides are both kept; on the same one this save wins', () => {
  const out = merge(tree({ motto: 'a', crest: 1 }), tree({ motto: 'b', crest: 1 }), tree({ motto: 'a', crest: 2 }));
  assert.deepEqual([out.motto, out.crest], ['b', 2]);
  assert.equal(merge(tree({ motto: 'a' }), tree({ motto: 'b' }), tree({ motto: 'c' })).motto, 'b');
});

test('people, unions and counters are still merged on their own rules', () => {
  const mine = tree(), theirs = tree();
  mine.persons.p15 = { id: 'p15', name: 'Mia Prova' }; mine.nextP = 16;
  theirs.persons.p15 = { id: 'p15', name: 'Sua Prova' }; theirs.nextP = 16;
  const out = merge(tree(), mine, theirs);
  assert.deepEqual([out.persons.p15.name, out.persons.p16.name, out.nextP], ['Sua Prova', 'Mia Prova', 17]);
});

test('unknown fields of a person stay, whoever added them', () => {
  const mine = tree(), theirs = tree();
  mine.persons.p1.trade = 'mugnaio'; theirs.persons.p1.nick = 'Tore'; theirs.persons.p2.nick = 'Dele';
  const out = merge(tree(), mine, theirs);
  assert.deepEqual([out.persons.p1.trade, out.persons.p1.nick, out.persons.p2.nick], ['mugnaio', 'Tore', 'Dele']);
});

test('a tree gets its format number, and a newer one is recognised', () => {
  const old = app.migrate(tree());
  assert.equal(old.format, 1);
  assert.equal(app.treeTooNew(old), false);
  const newer = app.migrate(tree({ format: 2 }));
  assert.equal(newer.format, 2);
  assert.equal(app.treeTooNew(newer), true);
  for (const format of ['v2', '1', {}, true, 1.5]) assert.equal(app.treeTooNew(app.migrate(tree({ format }))), true, String(format));
  assert.throws(() => app.migrate({ persons: {} }));
});
