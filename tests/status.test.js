const test = require('node:test');
const assert = require('node:assert/strict');
const { fetchStatus } = require('../lib/status');

test('freshness only queries the public view, including when empty', async () => {
  for (const newest_fetched_at of [null, '2026-12-25T00:30:00Z']) {
    assert.deepEqual(await fetchStatus({}, async (sql) => {
      assert.match(sql, /max\(fetched_at\).*FROM public\.public_articles$/);
      return { rows: [{ newest_fetched_at }] };
    }), { newest_fetched_at });
  }
  await assert.rejects(fetchStatus({ limit: '1' }, assert.fail), { statusCode: 400 });
});
