\set ON_ERROR_STOP on

-- Stored http:// article URLs become https://, as the scraper now writes them. The twin of
-- scraper/migrations/2026-12-26_https_article_urls.sql: apply this one first, that one straight
-- after, with no publish in between (stop scraper-scheduler). A publish between the two would
-- insert these articles here a second time under the other URL.
--
-- Stops, changing nothing, if an https row for one of them already exists. The runner owns the
-- transaction; under psql use --single-transaction.

DO $$
DECLARE
  fk record;
  renamed integer;
BEGIN
  IF EXISTS (
    SELECT 1 FROM articles a JOIN articles b ON b.url = 'https://' || substr(a.url, 8)
    WHERE a.url LIKE 'http://%'
  ) THEN
    RAISE EXCEPTION 'An article is stored under both http:// and https://; merge it by hand first';
  END IF;

  -- The foreign keys onto articles(url) have no ON UPDATE CASCADE. Checked at the end instead of
  -- per statement, parent and children can be renamed in turn.
  FOR fk IN
    SELECT c.conrelid::regclass AS child, c.conname, a.attname
    FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
    WHERE c.contype = 'f' AND c.confrelid = 'articles'::regclass
  LOOP
    EXECUTE format('ALTER TABLE %s ALTER CONSTRAINT %I DEFERRABLE INITIALLY DEFERRED', fk.child, fk.conname);
  END LOOP;

  UPDATE articles SET url = 'https://' || substr(url, 8) WHERE url LIKE 'http://%';
  GET DIAGNOSTICS renamed = ROW_COUNT;

  FOR fk IN
    SELECT c.conrelid::regclass AS child, c.conname, a.attname
    FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
    WHERE c.contype = 'f' AND c.confrelid = 'articles'::regclass
  LOOP
    EXECUTE format('UPDATE %s SET %I = ''https://'' || substr(%I, 8) WHERE %I LIKE ''http://%%''',
                   fk.child, fk.attname, fk.attname, fk.attname);
  END LOOP;

  SET CONSTRAINTS ALL IMMEDIATE;
  FOR fk IN
    SELECT c.conrelid::regclass AS child, c.conname
    FROM pg_constraint c WHERE c.contype = 'f' AND c.confrelid = 'articles'::regclass
  LOOP
    EXECUTE format('ALTER TABLE %s ALTER CONSTRAINT %I NOT DEFERRABLE', fk.child, fk.conname);
  END LOOP;
  RAISE NOTICE 'renamed % article(s)', renamed;
END $$;

DO $$
BEGIN
  IF to_regclass('public.seen_urls') IS NOT NULL THEN
    DELETE FROM seen_urls s
     WHERE s.url LIKE 'http://%'
       AND EXISTS (SELECT 1 FROM seen_urls t WHERE t.site = s.site AND t.url = 'https://' || substr(s.url, 8));
    UPDATE seen_urls SET url = 'https://' || substr(url, 8) WHERE url LIKE 'http://%';
  END IF;
END $$;

-- Links inside the stored digests. Only this host: another http link there is the publisher's own.
UPDATE tldr_digests
   SET items = replace(items::text, '"http://www.zerodayinitiative.com/', '"https://www.zerodayinitiative.com/')::jsonb
 WHERE items::text LIKE '%"http://www.zerodayinitiative.com/%';
UPDATE weekly_summaries
   SET stories = replace(stories::text, '"http://www.zerodayinitiative.com/', '"https://www.zerodayinitiative.com/')::jsonb
 WHERE stories::text LIKE '%"http://www.zerodayinitiative.com/%';
