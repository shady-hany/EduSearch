import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildModel, uniqueName} from '../src/builder.mjs';
import {search} from '../src/engine.mjs';
const assigned = JSON.parse(readFileSync(new URL('../data/model.json', import.meta.url), 'utf8'));

test('browser builder reproduces the assigned model exactly', () => {
  const files = assigned.documents.map(d => ({name: d.id + '.txt', text: d.text}));
  const m = buildModel(files);
  assert.deepEqual(m.terms, assigned.terms);
  assert.deepEqual(m.index, assigned.index);
  assert.deepEqual(m.tf, assigned.tf);
  assert.deepEqual(m.df, assigned.df);
  m.lengths.forEach((v, i) => assert.ok(Math.abs(v - assigned.lengths[i]) < 1e-12));
  for (const t of m.terms) m.normalized[t].forEach((v, i) => assert.ok(Math.abs(v - assigned.normalized[t][i]) < 1e-12));
  const a = search(m, 'online learning AND student assessment').results.map(r => [r.id, +r.score.toFixed(4)]);
  assert.deepEqual(a, [['d5', 0.5322]]);
});
test('punctuation, case and empty files', () => {
  const m = buildModel([{name: 'a.txt', text: 'Hello, World! Hello again.'}, {name: 'empty.txt', text: ' ,, '}, {name: 'b.txt', text: 'world peace'}]);
  assert.equal(m.documents.length, 2);
  assert.deepEqual(m.index.hello, {d1: [1, 3]});
  assert.equal(search(m, 'HELLO world').results.length, 1);
  assert.equal(search(m, 'world').results.length, 2);
  assert.throws(() => buildModel([{name: 'x', text: '...'}]));
});

import {verifyQuery} from '../src/verify.mjs';
test('independent verifier agrees with the engine on every operator', () => {
  const m = buildModel(assigned.documents.map(d => ({name: d.id + '.txt', text: d.text})));
  for (const q of ['online learning', 'student assessment', 'online learning AND student assessment', 'online learning OR student assessment', 'online learning NOT student assessment',
                   'online learning XOR student assessment', 'online learning XNOR student assessment', 'online learning NAND student assessment', 'online learning NOR student assessment', 'nonexistent words'])
    assert.equal(verifyQuery(m, q).pass, true, q);
  assert.ok(verifyQuery(m, 'online learning AND').error);
});

test('uniqueName avoids collisions and keeps the extension', () => {
  assert.equal(uniqueName([], 'a.txt'), 'a.txt');
  assert.equal(uniqueName(['a.txt'], 'a.txt'), 'a (2).txt');
  assert.equal(uniqueName(['a.txt', 'a (2).txt'], 'a.txt'), 'a (3).txt');
  assert.equal(uniqueName(['notes'], 'notes'), 'notes (2)');
  assert.equal(uniqueName(['.env'], '.env'), '.env (2)');
});
