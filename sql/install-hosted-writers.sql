\set ON_ERROR_STOP on
BEGIN;
SELECT format('CREATE ROLE %I LOGIN', name)
FROM (VALUES ('precis_publisher'), ('precis_admin')) roles(name)
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname=name) \gexec

-- Refuse an existing privileged login rather than silently repurpose it.
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT * FROM pg_roles WHERE rolname IN ('precis_publisher','precis_admin') LOOP
    IF NOT r.rolcanlogin OR r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication OR r.rolbypassrls
       OR EXISTS (SELECT FROM pg_namespace WHERE nspowner=r.oid)
       OR EXISTS (SELECT FROM pg_auth_members WHERE member=r.oid)
       OR has_database_privilege(r.oid,current_database(),'CREATE')
       OR has_schema_privilege(r.oid,'public','CREATE')
       OR EXISTS (SELECT FROM pg_class WHERE relowner=r.oid AND relnamespace='public'::regnamespace)
       OR EXISTS (SELECT FROM pg_proc WHERE proowner=r.oid AND pronamespace='public'::regnamespace)
       THEN RAISE EXCEPTION 'Unsafe existing role or PUBLIC privileges: %', r.rolname; END IF;
  END LOOP;
END $$;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM precis_publisher, precis_admin;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM precis_publisher, precis_admin;
REVOKE ALL ON ALL ROUTINES IN SCHEMA public FROM precis_publisher, precis_admin;
GRANT USAGE ON SCHEMA public TO precis_publisher, precis_admin;
SELECT format('GRANT CONNECT,TEMP ON DATABASE %I TO precis_publisher,precis_admin',current_database()) \gexec

-- The publisher upsert references EXCLUDED values (requiring SELECT on those
-- columns). hide_articles additionally reads and updates flag_reason.
\set payload 'site,topic,title,author,published_at,published_ts,image_url,body_text,excerpt,summary,fetched_at,needs_review,is_lead,threat,tags,tag_confidence,tagged_at,tag_models'
GRANT SELECT(url,:payload,flag_reason), INSERT(url,:payload), UPDATE(:payload,flag_reason)
  ON public.articles TO precis_publisher;
GRANT INSERT(name), SELECT(name) ON public.topics TO precis_publisher;
GRANT INSERT(name,display_order), SELECT(name,display_order), UPDATE(display_order) ON public.tags TO precis_publisher;
GRANT SELECT, INSERT, DELETE, UPDATE(position) ON public.tag_topics TO precis_publisher;
GRANT INSERT, DELETE, SELECT(article_url,selected_at) ON public.article_leads TO precis_publisher;
GRANT INSERT(candidate_key,tokens,display_name,representative_url,representative_title,
  discovery_query,lift,mention_count,baseline_count,distinct_source_count,sources,topics,tags,
  priority,score_state,first_seen_at,last_seen_at,computed_at), DELETE
  ON public.entity_candidates TO precis_publisher;
GRANT INSERT, DELETE ON public.entity_candidate_articles,public.entity_candidate_scores TO precis_publisher;
GRANT INSERT(topic,generated_at,items,model,prompt_version), DELETE ON public.tldr_digests TO precis_publisher;
-- To mark the sources of a weekly story whose article was corrected (publish.py, withdraw_weekly).
GRANT SELECT(topic,week_start,generated_at,stories), UPDATE(stories) ON public.weekly_summaries TO precis_publisher;
-- Candidate selection for tldr_all --remote, not permissions to score or claim jobs.
GRANT SELECT(candidate_key, heat, board_rank) ON public.trend_leaderboard TO precis_publisher;
GRANT SELECT(site) ON public.hidden_sites TO precis_publisher;
GRANT SELECT ON public.entity_candidate_articles TO precis_publisher;
GRANT USAGE ON SEQUENCE public.tldr_digests_id_seq TO precis_publisher;

-- Both writers reconcile exclusions using a transaction-local temp table. The
-- exclusions id is GENERATED ALWAYS AS IDENTITY, not a serial nextval default.
GRANT INSERT(site,title_pattern,url_pattern,reason,created_at), DELETE, SELECT(site,title_pattern,url_pattern,reason,created_at),
  UPDATE(reason,created_at) ON public.article_exclusions TO precis_admin,precis_publisher;
-- The publisher's exclusions.py list/add/remove also returns ids.
GRANT SELECT(id) ON public.article_exclusions TO precis_publisher;
GRANT SELECT(url,is_lead), UPDATE(is_lead) ON public.articles TO precis_admin;
GRANT SELECT, INSERT, DELETE, UPDATE(selected_at) ON public.article_leads TO precis_admin;
GRANT SELECT(site,reason), INSERT(site,reason), UPDATE(reason), DELETE ON public.hidden_sites TO precis_admin;
GRANT SELECT, INSERT, UPDATE(intro,body,stories,composed,article_count,big_story_count,
  writer_model,checker_model,prompt_version,generated_at) ON public.weekly_summaries TO precis_admin;
COMMIT;
