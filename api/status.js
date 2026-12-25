const { fetchStatus } = require('../lib/status');
const { sendTimedJson } = require('../lib/db');
const { allowMethods, sendError } = require('../lib/http');
const { RATE_LIMITS, checkRateLimit } = require('../lib/rateLimit');

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!allowMethods(req, res) || !checkRateLimit(req, res, RATE_LIMITS.articles)) return;
  try {
    await sendTimedJson(res, () => fetchStatus(req.query));
  } catch (err) {
    sendError(res, 'Failed to fetch site status', err, req);
  }
};
