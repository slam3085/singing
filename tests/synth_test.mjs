import test from 'node:test';
import assert from 'node:assert/strict';
import { WAVES } from '../app/synth.mjs';

test('synth: organ = current sound (9 harmonics, 25ms attack, 60ms release)', () => {
  assert.equal(WAVES.organ.harmonics.length, 9);
  assert.equal(WAVES.organ.attack, 0.025);
  assert.equal(WAVES.organ.release, 0.06);
  assert.equal(WAVES.organ.harmonics[1], 1); // fundamental
});
test('synth: piano faster attack, longer release', () => {
  assert(WAVES.piano.attack < WAVES.organ.attack);
  assert(WAVES.piano.release > WAVES.organ.release);
  assert.equal(WAVES.piano.harmonics.length, 9);
});
test('synth: piano has a stronger 2nd harmonic than organ (plucked vs smooth)', () => {
  assert(WAVES.piano.harmonics[2] > WAVES.organ.harmonics[2]);
  assert(WAVES.piano.harmonics[1] === WAVES.organ.harmonics[1]); // same fundamental
});
