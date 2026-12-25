\set ON_ERROR_STOP on
-- Run as the actual web login (or SET ROLE). Check effective rights including
-- PUBLIC, inherited and column-only grants, not just information_schema rows.
DO $$
DECLARE
  allowed regclass[] := ARRAY[
    'public.public_articles'::regclass, 'public.tag_topics'::regclass,
    'public.tldr_digests'::regclass, 'public.weekly_summaries'::regclass,
    'public.trend_leaderboard'::regclass, 'public.entity_candidates'::regclass,
    'public.entity_candidate_articles'::regclass];
  search_fn regprocedure := 'public.search_public_articles(text,text[],text[],text[],text[],integer,integer)'::regprocedure;
  obj record;
  priv text;
BEGIN
  IF NOT has_schema_privilege('public','USAGE') OR has_schema_privilege('public','CREATE')
     OR has_database_privilege(current_database(),'CREATE')
     OR EXISTS (SELECT FROM pg_roles WHERE rolname=current_user AND
                (NOT rolcanlogin OR rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls))
     OR EXISTS (SELECT FROM pg_class WHERE relnamespace='public'::regnamespace
                AND relowner=current_user::regrole)
     OR EXISTS (SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace
                AND proowner=current_user::regrole)
     OR EXISTS (SELECT FROM pg_namespace WHERE nspowner=current_user::regrole)
     OR EXISTS (SELECT FROM pg_auth_members WHERE member=current_user::regrole) THEN
    RAISE EXCEPTION 'Unsafe database role: %', current_user;
  END IF;
  FOR obj IN SELECT oid, relname FROM pg_class WHERE relnamespace='public'::regnamespace
               AND relkind IN ('r','v','m','f','p') LOOP
    FOR priv IN SELECT privilege_type FROM aclexplode(acldefault('r', current_user::regrole))
    LOOP
      IF has_table_privilege(obj.oid, priv) <> (obj.oid=ANY(allowed) AND priv='SELECT')
         OR has_table_privilege(obj.oid, priv || ' WITH GRANT OPTION') THEN
        RAISE EXCEPTION 'Unexpected table ACL: % %', obj.relname, priv;
      END IF;
    END LOOP;
    FOREACH priv IN ARRAY ARRAY['SELECT','INSERT','UPDATE','REFERENCES'] LOOP
      IF has_any_column_privilege(obj.oid, priv) <> (obj.oid=ANY(allowed) AND priv='SELECT')
         OR has_any_column_privilege(obj.oid, priv || ' WITH GRANT OPTION') THEN
        RAISE EXCEPTION 'Unexpected column ACL: % %', obj.relname, priv;
      END IF;
    END LOOP;
  END LOOP;
  IF EXISTS (SELECT FROM pg_class WHERE relnamespace='public'::regnamespace
             AND CASE WHEN relkind='S' THEN has_sequence_privilege(oid,'SELECT,UPDATE,USAGE') END) THEN
    RAISE EXCEPTION 'Unexpected sequence access';
  END IF;
  FOR obj IN SELECT oid FROM pg_proc WHERE pronamespace='public'::regnamespace LOOP
    IF has_function_privilege(obj.oid,'EXECUTE') <> (obj.oid=search_fn)
       OR has_function_privilege(obj.oid,'EXECUTE WITH GRANT OPTION') THEN
      RAISE EXCEPTION 'Unexpected function ACL: %', obj.oid::regprocedure;
    END IF;
  END LOOP;
END $$;
