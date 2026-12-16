\set ON_ERROR_STOP on

-- Lets Precis Web read the weekly summaries behind /api/weekly (lib/weekly.js) and the
-- /weekly page.
--
-- public.weekly_summaries (sql/2026-12-13_weekly_summaries.sql) holds only what the Admin
-- desktop app publishes: one row per topic and week, saved after the fact check has passed
-- or a person has passed it. Every column is meant for readers or says how the row was made
-- (model names, prompt version); there is no article body, reader data or scraper state in
-- it, so granting it does not widen the role's reach into scraper internals. The route
-- still checks each story's links against public_articles when it reads them.
--
-- Until this has been run on the hosted database, /api/weekly answers 500 (permission
-- denied) and the /weekly page shows its error state.
--
-- Usage with psql and an owner/admin credential:
--   psql "$ADMIN_DATABASE_URL" -f sql/grant-weekly-summaries.sql

BEGIN;

-- Same default and skip-when-absent behaviour as create-readonly-web-role.sql, so this file
-- also applies cleanly to a single-role stage or developer database.
\if :{?web_role}
\else
  \set web_role precis_web_readonly
\endif

SELECT CASE
  WHEN EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'web_role')
    THEN format('GRANT SELECT ON TABLE public.weekly_summaries TO %I', :'web_role')
  ELSE format('SELECT %L AS skipped_grant_role_not_present', :'web_role')
END
\gexec

COMMIT;

\echo 'weekly_summaries readable by the Precis Web role.'
