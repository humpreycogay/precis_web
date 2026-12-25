\set ON_ERROR_STOP on

-- An empty pattern matches every title or URL, so one saved by mistake would empty the site.
-- Same constraint as storage.SCHEMA. Fails if such a rule exists: delete the rule, then re-run.
ALTER TABLE public.article_exclusions ADD CONSTRAINT article_exclusions_pattern_not_blank
  CHECK (btrim(COALESCE(title_pattern, 'x')) <> '' AND btrim(COALESCE(url_pattern, 'x')) <> '');
