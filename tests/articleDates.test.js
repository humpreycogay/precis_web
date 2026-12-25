const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// The API cannot require() the ES module on Vercel and the React app cannot import
// CommonJS, so the date parser exists twice. They must stay the same function.
function body(file) {
  const src = fs.readFileSync(path.join(__dirname, '..', 'lib', file), 'utf8');
  const start = src.indexOf('function parsePublicationDate');
  return src.slice(start, src.indexOf('\n}\n', start) + 2);
}

test('the CommonJS and ES module date parsers are identical', () => {
  assert.ok(body('articleDates.js').length > 100);
  assert.equal(body('articleDates.js'), body('articleDates.mjs'));
});

test('no API code requires an ES module', () => {
  for (const dir of ['api', 'lib']) {
    for (const f of fs.readdirSync(path.join(__dirname, '..', dir))) {
      if (!f.endsWith('.js')) continue;
      const src = fs.readFileSync(path.join(__dirname, '..', dir, f), 'utf8');
      assert.doesNotMatch(src, /require\([^)]*\.mjs['"]\)/, `${dir}/${f}`);
    }
  }
});
