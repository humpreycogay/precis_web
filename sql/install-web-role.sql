\set ON_ERROR_STOP on
\if :{?web_role}
\else
  \set web_role precis_web_readonly
\endif
BEGIN;
SELECT format('CREATE ROLE %I LOGIN', :'web_role')
 WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = :'web_role') \gexec
-- Never accept a password in a script or reset an existing login's password.
\ir grants.sql
COMMIT;
