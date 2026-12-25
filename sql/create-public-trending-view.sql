\set ON_ERROR_STOP on

-- The public read model behind /api/trending (web/lib/trending.js).
--
-- This is the web twin of scoring/sql/qa-views.sql's trend_leaderboard. That file is for QA
-- against the local staging database and installs five views; this installs only the one the
-- web app reads, on the hosted database Precis Web connects to. The two are kept column-for-
-- column identical on purpose: web/lib/trending.js selects heat, r_lift, r_score, now_n,
-- base_n, momentum, sources_ok and the rest by name, so a narrower shape here would break it.
--
-- The view resolves each candidate to its newest score via LATERAL, which is the reason the
-- API reads it rather than the append-only entity_candidate_scores base table.
--
-- Usage with psql and an owner/admin credential:
--   psql "$ADMIN_DATABASE_URL" -f sql/create-public-trending-view.sql
--
-- Requires the entity_candidates and entity_candidate_scores tables to already exist on the
-- remote (applied by scraper `publish --init-remote`).

BEGIN;

-- Install create-public-articles-view.sql first. Replace in place to preserve grants.
\ir trend-leaderboard.sql

COMMENT ON VIEW trend_leaderboard IS
  'Public read model for /api/trending, ordered by heat (Reciprocal Rank Fusion of lift and '
  'trending_score). Column-for-column identical to the QA leaderboard in '
  'scoring/sql/qa-views.sql because web/lib/trending.js selects its columns by name. '
  'trending_score is a RANK, not a measurement: the engine marks SCORE_REFERENCE_CEILING as '
  'PROVISIONAL and only relative ordering is reliable.';

-- Install the complete web ACL after the read model: sql/install-web-role.sql.

COMMIT;

\echo 'Public Precis Web trending view configured.'
