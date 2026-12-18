import test from 'node:test';
import assert from 'node:assert/strict';
import { schedule, queue } from '../app/cards-scheduler.mjs';

const S = 1000;
const M = 60 * S;
const D = 24 * 60 * M;
const NOW = 1000 * 60 * 60 * 24 * 60;

test('schedule: again is 1 minute', () => {
  assert.deepEqual(schedule(undefined, 'again', NOW), { due: NOW + 1 * M, interval: 1 * M });
  assert.deepEqual(schedule({ due: NOW - 100, interval: 1 * M }, 'again', NOW), { due: NOW + 1 * M, interval: 1 * M });
});

test('schedule: hard is 10 minutes', () => {
  assert.deepEqual(schedule(undefined, 'hard', NOW), { due: NOW + 10 * M, interval: 10 * M });
  assert.deepEqual(schedule({ due: NOW - 100, interval: 10 * M }, 'hard', NOW), { due: NOW + 10 * M, interval: 10 * M });
});

test('schedule: good doubles interval, floored at 1 day', () => {
  assert.deepEqual(schedule(undefined, 'good', NOW), { due: NOW + 1 * D, interval: 1 * D });
  const prev = { due: NOW - 1 * D, interval: 1 * D };
  assert.deepEqual(schedule(prev, 'good', NOW), { due: NOW + 2 * D, interval: 2 * D });
  assert.deepEqual(schedule({ due: 0, interval: 5 * M }, 'good', NOW), { due: NOW + 1 * D, interval: 1 * D });
});

test('schedule: easy triples interval, floored at 4 days', () => {
  assert.deepEqual(schedule(undefined, 'easy', NOW), { due: NOW + 4 * D, interval: 4 * D });
  const prev = { due: NOW - 1 * D, interval: 2 * D };
  assert.deepEqual(schedule(prev, 'easy', NOW), { due: NOW + 6 * D, interval: 6 * D });
  assert.deepEqual(schedule({ due: 0, interval: 5 * M }, 'easy', NOW), { due: NOW + 4 * D, interval: 4 * D });
});

test('schedule: boundary, previous interval exactly at floor', () => {
  assert.deepEqual(schedule({ due: 0, interval: 1 * D }, 'good', NOW), { due: NOW + 2 * D, interval: 2 * D });
  assert.deepEqual(schedule({ due: 0, interval: 3 * D }, 'easy', NOW), { due: NOW + 9 * D, interval: 9 * D });
  assert.deepEqual(schedule({ due: 0, interval: 1 * D / 2 }, 'good', NOW), { due: NOW + 1 * D, interval: 1 * D });
});

test('schedule: unknown grade throws', () => {
  assert.throws(() => schedule(undefined, 'nope', NOW));
});

test('queue: due cards first, then unseen, in input order', () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
  const progress = {
    a: { due: NOW - 1000 },
    b: { due: NOW - 500 },
    c: { due: NOW },
    d: { due: NOW + 100 },
    e: undefined,
    f: { due: NOW - 1000 },
  };
  assert.deepEqual(queue(ids, progress, NOW), ['a', 'f', 'b', 'c', 'e']);
});

test('queue: boundary, due exactly at now is due, one ms later is not', () => {
  assert.deepEqual(queue(['a', 'b'], { a: { due: NOW }, b: { due: NOW + 1 } }, NOW), ['a']);
  assert.deepEqual(queue(['a', 'b'], { a: { due: NOW }, b: { due: NOW + 1 } }, NOW + 1), ['a', 'b']);
});

test('queue: empty ids and empty progress', () => {
  assert.deepEqual(queue([], {}, NOW), []);
  assert.deepEqual(queue(['a', 'b'], {}, NOW), ['a', 'b']);
});
