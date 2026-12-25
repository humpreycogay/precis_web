\set ON_ERROR_STOP on

-- A stored excerpt, so the hosted database can stop holding full article bodies.
--
-- public.public_articles and search_public_articles cut a 360-character excerpt out of
-- articles.body_text on every read. Nothing else on this side reads the body, so the full
-- text of other publishers' articles sat here only to be truncated: one wrong grant or a
-- route around the view away from being served, and a regexp over the whole body per row.
--
-- This is the first, reversible half. It adds articles.excerpt, fills it for the rows
-- already here with the very expression the view used, and re-applies the view and the
-- search function, which now read the stored value and fall back to the old expression
-- for a row that has none. body_text stays, and is still published, until that has run
-- cleanly for a few scheduled cycles; dropping it is a later, separate file.
--
-- Apply BEFORE the scraper stack is rebuilt with the code that publishes the column:
-- publish refuses a remote without it (exit 5). Idempotent.
--
-- Usage with psql and an owner/admin credential:
--   psql "$ADMIN_DATABASE_URL" -f sql/migrations/2026-12-17_article_excerpt.sql

BEGIN;

ALTER TABLE public.articles ADD COLUMN IF NOT EXISTS excerpt TEXT;

UPDATE public.articles
   SET excerpt = CASE
           WHEN body_text IS NULL OR btrim(body_text) = '' THEN NULL
           WHEN length(regexp_replace(body_text, '\s+', ' ', 'g')) > 360
             THEN left(regexp_replace(body_text, '\s+', ' ', 'g'), 360) || '…'
           ELSE regexp_replace(body_text, '\s+', ' ', 'g')
         END
 WHERE excerpt IS NULL
   AND body_text IS NOT NULL
   AND btrim(body_text) <> '';

COMMIT;

\ir ../create-public-articles-view.sql
\ir ../create-search-articles-function.sql

\echo 'articles.excerpt installed and filled; the view and the search function read it.'
