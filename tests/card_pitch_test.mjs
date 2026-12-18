import test from 'node:test';
import assert from 'node:assert/strict';
import { checkPitch } from '../app/card-pitch.mjs';

test('returns "ok" for exact match', () => {
  const targets = [60];
  const samples = [[60, 60, 60, 60, 60]];
  assert.deepEqual(checkPitch(targets, samples), ['ok']);
});

test('returns "ok" for small positive deviation within ±0.5', () => {
  const targets = [60];
  const samples = [[60.4, 60.4, 60.4, 60.4, 60.4]];
  assert.deepEqual(checkPitch(targets, samples), ['ok']);
});

test('returns "ok" for small negative deviation within ±0.5', () => {
  const targets = [60];
  const samples = [[59.6, 59.6, 59.6, 59.6, 59.6]];
  assert.deepEqual(checkPitch(targets, samples), ['ok']);
});

test('returns "ok" at exactly +0.5 boundary', () => {
  const targets = [60];
  const samples = [[60.5, 60.5, 60.5, 60.5, 60.5]];
  assert.deepEqual(checkPitch(targets, samples), ['ok']);
});

test('returns "ok" at exactly -0.5 boundary', () => {
  const targets = [60];
  const samples = [[59.5, 59.5, 59.5, 59.5, 59.5]];
  assert.deepEqual(checkPitch(targets, samples), ['ok']);
});

test('returns "high" above +0.5', () => {
  const targets = [60];
  const samples = [[60.6, 60.6, 60.6, 60.6, 60.6]];
  assert.deepEqual(checkPitch(targets, samples), ['high']);
});

test('returns "low" below -0.5', () => {
  const targets = [60];
  const samples = [[59.4, 59.4, 59.4, 59.4, 59.4]];
  assert.deepEqual(checkPitch(targets, samples), ['low']);
});

test('returns "missing" when fewer than 4 finite readings', () => {
  const targets = [60];
  const samples = [[60, null, 60, null, 60]];
  assert.deepEqual(checkPitch(targets, samples), ['missing']);
});

test('returns "missing" when fewer than half of frames are finite', () => {
  const targets = [60];
  const samples = [[60, null, 60, null, 60, null, 60, null, null, null]];
  assert.deepEqual(checkPitch(targets, samples), ['missing']);
});

test('returns "missing" when all frames are null', () => {
  const targets = [60];
  const samples = [[null, null, null, null, null]];
  assert.deepEqual(checkPitch(targets, samples), ['missing']);
});

test('handles 2 targets with equal duration', () => {
  const targets = [60, 62];
  const samples = [
    [60, 60, 60, 60],
    [62, 62, 62, 62],
  ];
  assert.deepEqual(checkPitch(targets, samples), ['ok', 'ok']);
});

test('handles 2 targets one ok one high', () => {
  const targets = [60, 62];
  const samples = [
    [60, 60, 60, 60],
    [63, 63, 63, 63],
  ];
  assert.deepEqual(checkPitch(targets, samples), ['ok', 'high']);
});

test('handles 2 targets one missing', () => {
  const targets = [60, 62];
  const samples = [
    [60, 60, 60, 60],
    [null, null, null, null],
  ];
  assert.deepEqual(checkPitch(targets, samples), ['ok', 'missing']);
});

test('ignores nulls when computing median', () => {
  const targets = [60];
  const samples = [[60.8, null, 59.2, null, 60, null, 60, null]];
  assert.deepEqual(checkPitch(targets, samples), ['ok']);
});

test('median with odd number of readings', () => {
  const targets = [60];
  const samples = [[61, 60, 59, 60, 60]];
  assert.deepEqual(checkPitch(targets, samples), ['ok']);
});

test('median with odd number of readings skewed high', () => {
  const targets = [60];
  const samples = [[61, 61, 59, 60, 61]];
  assert.deepEqual(checkPitch(targets, samples), ['high']);
});

test('handles NaN values as non-finite', () => {
  const targets = [60];
  const samples = [[NaN, 60, NaN, 60, NaN, 60, 60]];
  assert.deepEqual(checkPitch(targets, samples), ['ok']);
});

test('handles Infinity values as non-finite', () => {
  const targets = [60];
  const samples = [[Infinity, 60, -Infinity, 60, 60, 60, 60]];
  assert.deepEqual(checkPitch(targets, samples), ['ok']);
});

test('two notes are assessed independently, including odd frame counts',()=>{
  assert.deepEqual(checkPitch([65,64],[[65,65,65,65,null,null,null,null,null],[63,63,63,63]]),['missing','low']);
});
