const { fetchWeekly } = require('../lib/weekly');
const { sendTimedJson } = require('../lib/db');
const { allowMethods, sendError, setDataCacheHeaders } = require('../lib/http');
const { RATE_LIMITS, checkRateLimit } = require('../lib/rateLimit');

module.exports = async function handler(req, res) {
  if (!allowMethods(req, res)) {
    return;
  }

  if (!checkRateLimit(req, res, RATE_LIMITS.articles)) {
    return;
  }

  try {
    // A week's summary changes only when the Admin app saves one, so it is held at
    // the edge like every other data response. The app's Weekly page offers the
    // cache refresh right after a save, which is what puts a new week on the site.
    setDataCacheHeaders(res);
    await sendTimedJson(res, () => fetchWeekly({ week: req.query.week }));
  } catch (err) {
    sendError(res, 'Failed to fetch the weekly summary', err, req);
  }
};
