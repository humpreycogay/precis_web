\set ON_ERROR_STOP on
\if :{?web_role}
\else
  \set web_role precis_web_readonly
\endif

-- Invoke with psql -1 when applying this file directly. Do not wipe other roles'
-- ACLs. Unexpected inherited/PUBLIC permissions fail verification instead.
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM :"web_role";
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM :"web_role";
REVOKE ALL ON ALL ROUTINES IN SCHEMA public FROM :"web_role";
REVOKE ALL ON SCHEMA public FROM :"web_role";
GRANT USAGE ON SCHEMA public TO :"web_role";
SELECT format('GRANT CONNECT ON DATABASE %I TO %I',current_database(),:'web_role') \gexec
GRANT SELECT ON public.public_articles, public.tag_topics, public.tldr_digests,
  public.weekly_summaries, public.trend_leaderboard, public.entity_candidates,
  public.entity_candidate_articles TO :"web_role";
-- The trigger is not a callable web API. Its existing trigger still fires.
REVOKE EXECUTE ON FUNCTION public.validate_article_tags() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.search_public_articles(text,text[],text[],text[],text[],integer,integer)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.search_public_articles(text,text[],text[],text[],text[],integer,integer)
  TO :"web_role";
ALTER ROLE :"web_role" SET statement_timeout = '15s';
SET ROLE :"web_role";
\ir verify-readonly-web-role.sql
RESET ROLE;
