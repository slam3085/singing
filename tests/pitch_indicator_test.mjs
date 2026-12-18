import test from 'node:test';
import assert from 'node:assert/strict';
import { describePitch } from '../app/pitch-indicator.mjs';

test('describePitch: |err| <= 50 = Ровно / good', () => {
  assert.equal(describePitch(0).word, 'Ровно');
  assert.equal(describePitch(0).cls, 'good');
  assert.equal(describePitch(49).word, 'Ровно');
  assert.equal(describePitch(-49).word, 'Ровно');
  assert.equal(describePitch(50).word, 'Ровно');
});
test('describePitch: 50 < |err| <= 100 = Чуть выше/ниже / warn', () => {
  assert.equal(describePitch(51).word, 'Чуть выше');
  assert.equal(describePitch(51).cls, 'warn');
  assert.equal(describePitch(-51).word, 'Чуть ниже');
  assert.equal(describePitch(100).word, 'Чуть выше');
  assert.equal(describePitch(-100).word, 'Чуть ниже');
});
test('describePitch: |err| > 100 = Заметно выше/ниже / bad', () => {
  assert.equal(describePitch(101).word, 'Заметно выше');
  assert.equal(describePitch(101).cls, 'bad');
  assert.equal(describePitch(-150).word, 'Заметно ниже');
});
