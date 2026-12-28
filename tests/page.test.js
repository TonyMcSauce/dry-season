// Run with: node --test tests/*.test.js
// Small slips in the page that no other test would name.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('every id on the page is used once', () => {
  const ids = [...read('index.html').matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), []);
});

test('the app asks its own questions: no grey browser alert, confirm or prompt', () => {
  const root = path.join(__dirname, '..');
  const files = fs.readdirSync(root).filter((f) => f.endsWith('.js')).concat('index.html');
  files.forEach((f) => {
    const src = read(f);
    ['alert', 'confirm', 'prompt'].forEach((name) => {
      if (new RegExp('function ' + name + '\\(').test(src)) return;      // the file's own function of that name, as in island.js
      assert.doesNotMatch(src, new RegExp('(^|[^.\\w$\'"-])(window\\.)?' + name + '\\(', 'm'), f + ' uses ' + name);
    });
  });
});

test('the install pictures exist at their stated size and stay light', () => {
  const list = JSON.parse(read('manifest.webmanifest')).screenshots;
  let total = 0;
  list.forEach((s) => {
    const b = fs.readFileSync(path.join(__dirname, '..', s.src));
    total += b.length;
    let i = 2;
    while (!(b[i + 1] >= 0xc0 && b[i + 1] <= 0xc2)) i += 2 + b.readUInt16BE(i + 2);
    assert.equal(b.readUInt16BE(i + 7) + 'x' + b.readUInt16BE(i + 5), s.sizes, s.src);
  });
  assert.ok(total < 1e6, 'together ' + total + ' bytes');
});
