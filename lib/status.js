const { query } = require('./db');
const { QueryValidationError } = require('./articles');

async function fetchStatus(params = {}, runQuery = query) {
  if (Object.keys(params).length) {
    throw new QueryValidationError('Status takes no query parameters', 'query');
  }
  const { rows } = await runQuery('SELECT max(fetched_at) AS newest_fetched_at FROM public.public_articles');
  return { newest_fetched_at: rows[0].newest_fetched_at };
}

module.exports = { fetchStatus };
