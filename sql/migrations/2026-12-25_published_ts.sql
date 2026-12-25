\set ON_ERROR_STOP on
ALTER TABLE public.articles ADD COLUMN IF NOT EXISTS published_ts timestamptz;
\ir ../create-public-articles-view.sql
\ir ../create-search-articles-function.sql
