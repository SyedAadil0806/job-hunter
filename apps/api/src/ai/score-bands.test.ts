import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bandFor, decisionFor, fromPercent } from './score-bands';

test('scores fall into the career-ops bands', () => {
  assert.equal(bandFor(4.8)?.id, 'strong_apply');
  assert.equal(bandFor(4.5)?.id, 'strong_apply');
  assert.equal(bandFor(4.0)?.id, 'apply');
  assert.equal(bandFor(3.9)?.id, 'maybe');
  assert.equal(bandFor(3.0)?.id, 'maybe');
  assert.equal(bandFor(2.9)?.id, 'skip');
  assert.equal(bandFor(null), null);
});

test('a hard stop forces Skip without changing the band', () => {
  assert.equal(decisionFor(4.6), 'Apply');
  assert.equal(decisionFor(4.6, true), 'Skip');
  assert.equal(decisionFor(3.2), 'Consider');
});

test('old 0-100 scores map onto 1-5', () => {
  assert.equal(fromPercent(0), 1);
  assert.equal(fromPercent(70), 3.8);
  assert.equal(fromPercent(85), 4.4);
  assert.equal(fromPercent(100), 5);
});
