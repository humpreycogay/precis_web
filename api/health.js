const { fetchStatus } = require('../lib/status');
const { sendTimedJson } = require('../lib/db');
const { allowMethods, sendError } = require('../lib/http');
const { RATE_LIMITS, checkRateLimit } = require('../lib/rateLimit');

// Also serves /api/status: vercel.json routes it here with ?route=status. The Hobby plan allows
// at most 12 functions per deployment and every file in api/ is one, so small operator routes
// share a function instead of adding a thirteenth (tests/functionCount.test.js).
module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!allowMethods(req, res)) {
    return;
  }

  const { route, ...params } = req.query || {};
  if (route === 'status') {
    if (!checkRateLimit(req, res, RATE_LIMITS.articles)) return;
    try {
      // The routing tag is ours, not the caller's: Status still takes no parameters.
      await sendTimedJson(res, () => fetchStatus(params));
    } catch (err) {
      sendError(res, 'Failed to fetch site status', err, req);
    }
    return;
  }

  if (!checkRateLimit(req, res, RATE_LIMITS.health)) {
    return;
  }
  res.status(200).json({ ok: true });
};
