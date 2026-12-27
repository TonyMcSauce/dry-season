// Run with: node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../land.js');

const H = 3600000;

test('the night runs from your first drink to the moment you are clear', () => {
  assert.equal(L.hourOf(0, 8 * H, 0), 0);
  assert.equal(L.hourOf(0, 8 * H, 4 * H), 0.5);
  assert.equal(L.hourOf(0, 8 * H, 9 * H), 1);
  assert.equal(L.hourOf(0, 8 * H, -H), 0, 'a start time still ahead waits at sunset');
  assert.equal(L.hourOf(null, null, H), 0);
});

test('an unknown clear time is deep night, never a sunrise it cannot promise', () => {
  const p = L.hourOf(0, Infinity, 5 * H), s = L.skyAt(p);
  assert.equal(p, 0.5);
  assert.ok(s.sun < -5 && s.night === 1);
});

test('the sun is up at both ends of the night and the moon only in between', () => {
  assert.ok(L.skyAt(0).sun > 0 && L.skyAt(1).sun > 0);
  assert.ok(L.skyAt(0.5).sun < 0 && L.skyAt(0.5).moon > 0);
  assert.ok(L.skyAt(0).moon < 0 && L.skyAt(1).moon < 0);
});

test('every hour gives five real colours and passes smoothly to the next', () => {
  let last = null;
  for (let i = 0; i <= 200; i++) {
    const s = L.skyAt(i / 200);
    assert.equal(s.sky.length, 5);
    s.sky.forEach((c) => assert.match(c, /^#[0-9A-F]{6}$/i));
    if (last) s.sky.forEach((c, k) => [1, 3, 5].forEach((j) => assert.ok(Math.abs(parseInt(c.slice(j, j + 2), 16) - parseInt(last[k].slice(j, j + 2), 16)) < 12, 'no jump at ' + i / 200)));
    last = s.sky;
  }
  assert.deepEqual(L.skyAt(NaN).sky, L.skyAt(0).sky);
});
