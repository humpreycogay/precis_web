const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// Vercel's Hobby plan refuses a deployment with more than 12 serverless functions, and every
// .js file under api/ is one. A thirteenth (api/status.js) failed every production build on
// 2026-12-25 while the previous deployment kept serving. Share a function instead.
const HOBBY_FUNCTION_LIMIT = 12;

function functionFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return functionFiles(full);
    return entry.name.endsWith('.js') ? [full] : [];
  });
}

test('api/ stays within the Hobby plan function limit', () => {
  const files = functionFiles(path.join(__dirname, '..', 'api'));
  assert.ok(files.length <= HOBBY_FUNCTION_LIMIT, `${files.length} functions: ${files.join(', ')}`);
});

function mockResponse() {
  return {
    headers: {},
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
  };
}

const request = (query) => ({ method: 'GET', query, headers: {}, socket: { remoteAddress: '192.0.2.10' } });

test('/api/status is routed to the health function and still takes no parameters', async () => {
  const routes = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'vercel.json'), 'utf8')).routes;
  const status = routes.findIndex((r) => r.src === '/api/status');
  assert.equal(routes[status].dest, '/api/health.js?route=status');
  assert.ok(status < routes.findIndex((r) => r.src === '/api/(.*)'), 'before the catch-all');

  const handler = require('../api/health');
  const health = mockResponse();
  await handler(request({}), health);
  assert.deepEqual([health.statusCode, health.body], [200, { ok: true }]);
  assert.equal(health.headers['cache-control'], 'no-store');

  // Rejected before any query runs, so no database is needed here.
  const extra = mockResponse();
  await handler(request({ route: 'status', limit: '1' }), extra);
  assert.equal(extra.statusCode, 400);
  assert.equal(extra.headers['cache-control'], 'no-store');
});
