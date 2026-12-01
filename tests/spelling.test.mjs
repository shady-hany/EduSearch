import test from 'node:test';import assert from 'node:assert/strict';import {distance,suggest} from '../src/spelling.mjs';import {buildModel} from '../src/builder.mjs';
const m=buildModel([{name:'a.txt',text:'online learning student assessment'},{name:'b.txt',text:'student learning'}]);
test('four edits',()=>{for(const t of ['onlin','onlline','onlone','onlien'])assert.equal(distance(t,'online'),1)});
test('suggestions preserve operators and known terms',()=>{assert.equal(suggest(m,'onlien learning AND NOT student assesment'),'online learning AND NOT student assessment');assert.equal(suggest(m,'online learning'),null);assert.equal(suggest(m,'zzzzzzzz'),null)});
