# Vercel Deployment Plan

This plan deploys only the public Precis web UI and read-only API to Vercel. The Python scraper stays local and writes into the same hosted PostgreSQL database that the Vercel API reads from.

> Runtime note: the codebase is intended to stay compatible with current Node releases, including Node 26 locally. Vercel currently supports Node `24.x`, `22.x`, and `20.x` for builds/functions, so production is pinned to Node `24.x` until Vercel adds Node 26 support.

## Target architecture

```text
Local machine
  local staging ── publisher / PUBLISHER_DATABASE_URL ──► Hosted PostgreSQL

Vercel
  Vite React static site ── /api/* ──► Vercel Serverless Functions ── DATABASE_URL/POSTGRES_URL / read-only role ──► Hosted PostgreSQL
```

## What changed to make this deployable

- `precis_web/api/*` exposes Vercel Serverless Functions for:
  - `GET /api/articles`
  - `GET /api/articles?topic=...&site=...&tags=...&not_tags=...&limit=50&offset=0`
  - `GET /api/articles/:site?topic=...&tags=...&not_tags=...&limit=50&offset=0`
  - `GET /api/article-count`
  - `GET /api/sites`
  - `GET /api/topics`
  - `GET /api/health`
  - `GET /api/image-proxy?url=...`
- `precis_web/lib/*` centralizes DB queries and image proxy behavior so local Express and Vercel use the same logic.
- `precis_web/react-app` uses Vite, same-origin API routes in production, and `http://localhost:5000` as the local dev default.
- `precis_web/vercel.json` builds the Vite app, copies `react-app/dist` to Vercel's root `public/` directory, rewrites `/api/*` to serverless functions, and serves React routes from `index.html`.

## Deployment steps

### 1. Create or select a hosted PostgreSQL database

Use Vercel Postgres/Neon/Supabase/Railway or another provider that allows external connections from both:

- Vercel Serverless Functions
- Your local machine running the scraper

Production uses Supabase. Prefer the provider's pooled connection string for Vercel, with `sslmode=require` or stricter.

### 2. Initialize the database schema

Keep staging and ops local. On an existing deployment apply the reviewed schema
migrations as the hosted **owner**. On a fresh database only, an operator can use
`publish --init-remote --remote-dsn 'service=precis_owner'` from the scraper CLI
with local staging and ops configured. This initializes **and publishes**; it is
not a dry run. On an empty database initialize the content schema as owner and
install the web objects before attempting a publish that requires them. Use a
private libpq service/password file; never put owner credentials in compose.

### 3. Create the public read model and dedicated read-only web database role

Before deploying a reader that orders by `trend_leaderboard.board_rank`, install
`public_articles` (including its visibility rules), then run
`psql "$ADMIN_DATABASE_URL" -f sql/create-public-trending-view.sql` as the owner.
Keep `sql/trend-leaderboard.sql` beside the installer. The QA board on staging
uses the same definition. Only positive latest scores participate in either rank;
`/api/trending` uses the shared order, with no response-shape change.

Install the current content schema (including `published_ts`, `tag_topics.position`
and `weekly_summaries`) and read models before the roles. `ADMIN_DATABASE_URL`
in older migration examples means a manually supplied **owner** connection, not
the `precis_admin` editorial login.

**Existing deployments must run the topic-lead migration before re-running the view script.** The migrations create the independent AI and Cyber Security lead lists (each topic can hold several leads, which the front page rotates through); the view exposes them as `lead_topics`. `CREATE OR REPLACE VIEW` appends the column in place and keeps the existing grants, so no role changes are needed:

```bash
psql "$ADMIN_DATABASE_URL" -f sql/migrations/2026-09-19_topic_article_leads.sql
psql "$ADMIN_DATABASE_URL" -f sql/migrations/2026-09-22_multiple_topic_leads.sql
psql "$ADMIN_DATABASE_URL" -f sql/create-public-articles-view.sql
```

When raising the web working-set limit, apply the matching search-function clamp
to hosted databases as well. The application rejects over-limit article requests
itself, but `public.search_public_articles` also has a defensive SQL-side clamp:

```bash
psql "$ADMIN_DATABASE_URL" -f sql/migrations/2026-09-09_search_articles_limit_5000.sql
```

Both public read paths also honour two hide lists, `public.hidden_sites` (whole sources) and
`public.article_exclusions` (rules matching titles/URLs, e.g. Schneier's "Friday Squid
Blogging"). The view and search scripts reference both tables, so on a fresh database create
them first, in this order, before re-running either script on its own:

```bash
psql "$ADMIN_DATABASE_URL" -f sql/migrations/2026-09-16_hidden_sites.sql
psql "$ADMIN_DATABASE_URL" -f sql/migrations/2026-09-19_article_exclusions.sql
```

`2026-09-16_hidden_sites.sql` re-applies the current view, so on a fresh database it fails at
that step. The table is still created, and the next command then installs everything. Manage
exclusion rules with `scraper/scripts/exclusions.py list | add | remove`.

**Role cutover (owner only; no live action is automated).** Pause publishes and
editorial changes during cutover. From the web repo, using private libpq service
aliases on the owner's machine (substitute your own):

```bash
psql -X 'service=precis_owner' -f sql/install-web-role.sql
psql -X 'service=precis_owner' -f sql/install-hosted-writers.sql
```

The tracked installers take **no passwords** and may be rerun. On first setup use
interactive psql `\password precis_web_readonly`, `\password precis_publisher` and
`\password precis_admin` as owner; existing passwords are preserved. Retire old
ignored `create-readonly-web-role.sql` copies: use `install-web-role.sql` instead
(or replace the private script locally with `\ir install-web-role.sql`). Reapply the
installer after recreating the search function or views. `grants.sql` is the one
web allowlist; the installer verifies it in the same transaction. If an inherited
or PUBLIC grant, unexpected public-schema function or role membership fails the
check, inspect it as owner; don't grant broad access just to pass. Check that
these logins own no objects and have no rights in other application schemas.

```bash
psql -X 'service=precis_web_readonly' -f sql/verify-readonly-web-role.sql
```

1. Set Vercel's server-only `DATABASE_URL` to the read-only login. Put **only**
   `PUBLISHER_DATABASE_URL` (publisher) and `ADMIN_REMOTE_DATABASE_URL` (editor)
   in the private `infra/.env`; remove legacy owner/Neon settings. Recreate only
   `scraper-scheduler` and `admin`; restart desktop Admin. No worker gets a hosted
   DSN. Use session/direct connections for writers (the exclusion sync needs a
   transaction-local temp table). `--init-remote` requires explicit `--remote-dsn`.
2. Confirm Vercel articles, search, trending, topic trends, TLDR and weekly reads.
   With owner approval run a scheduler publish `--dry-run`, then an incremental
   publish; the dry run alone does not exercise hosted grants. Check Admin lead,
   exclusion, hidden-site and weekly operations. Publish missing stories before
   reordering leads. No role needs TRUNCATE; hosted TLDR runs don't use the staging
   draft/cache tables. The exclusions identity needs no direct sequence grant.
3. If validation fails, pause writers, restore the last known-good **scoped**
   settings and rerun the installers/verification after fixing schema drift.
   Don't restore owner DSNs to application services. Remove or rotate retired
   shared credentials after checking all consumers. Never dump the environment.

**Supabase Data API — owner action only:** In the correct hosted project open
[Data API settings](https://supabase.com/dashboard/project/_/integrations/data_api/settings),
switch **Enable Data API** off and save. Confirm
the setting remains off and the site's direct PostgreSQL reads still work.
PrecisNews doesn't use PostgREST. No RLS, `anon`/`authenticated` ACL or other
dashboard change is part of this rollout.

### 4. Configure Vercel project

In Vercel:

1. Import the Git repository.
2. Set **Root Directory** to `precis_web`.
3. Use the repo settings from `vercel.json` or set the framework as a static Vite app.
4. Set **Node.js Version** to `24.x`. Switch this to `26.x` only after Vercel officially supports Node 26 for builds/functions.
5. Set environment variables:

| Variable | Where | Purpose |
| --- | --- | --- |
| `DATABASE_URL` or `POSTGRES_URL` | Vercel Production/Preview | Pooled hosted PostgreSQL connection string for API functions using the dedicated read-only web role |
| `POSTGRES_PRISMA_URL` | Vercel Production/Preview, optional | Alternative pooled URL with connection timeout |
| `DATABASE_URL_UNPOOLED` or `POSTGRES_URL_NON_POOLING` | Local/admin jobs only, optional | Direct database connection for uses that require no pooler |
| `PGSSLMODE=require` | Vercel Production/Preview, if your URL does not include `sslmode=require` | Enables verified SSL for hosted Postgres |
| `PG_SSL_CA` or `POSTGRES_CA_CERT` | Vercel Production/Preview, provider-dependent | Optional PEM CA bundle when your DB provider requires a custom CA for certificate verification |
| `PG_SSL_ALLOW_UNAUTHORIZED=false` | Avoid in production | Explicit insecure opt-in only for exceptional provider compatibility; default production behavior verifies DB certificates |
| `PG_POOL_MAX=1` | Vercel Production/Preview | Keeps serverless Postgres connection usage low unless you use a pooled DB URL |
| `PG_QUERY_TIMEOUT_MS=15000` | Optional | Client-side query deadline in milliseconds. Does not set a server startup parameter on the transaction pooler. |
| `VITE_API_BASE_URL` | Usually unset on Vercel | Leave blank so the browser calls same-origin `/api/*` |
| `VITE_GA_MEASUREMENT_ID` | Vercel Production, optional | GA4 measurement ID; unset falls back to the default in `react-app/src/analytics.js`. Set it to an empty string on Preview so preview builds stay out of the analytics property |
| `SITE_URL` | Build, optional | Origin written into canonical links, Open Graph tags and `sitemap.xml` by `scripts/render-pages.js`. Defaults to `https://precisnews.vercel.app`; must be a bare `https://host` with no path. `react-app/public/robots.txt` names the sitemap URL separately, so change both if the domain moves |
| `CORS_ALLOWED_ORIGINS` | Usually unset on Vercel | Comma-separated exact origins only when a separate frontend origin must call the Express API; same-origin Vercel `/api` calls do not need CORS |
| `IMAGE_PROXY_TIMEOUT_MS=5000` | Optional | Limits remote image fetch time |
| `IMAGE_PROXY_MAX_BYTES=5242880` | Optional | Limits proxied image size to 5 MB |
| `IMAGE_PROXY_ALLOWED_HOSTS` | Vercel Production/Preview | Required comma-separated hostname allowlist for proxied images |

The current value, generated from every distinct `image_url` host in the database, lives in [docs/image-proxy-allowlist.md](docs/image-proxy-allowlist.md) — copy it from there and regenerate after adding scraper configs. Values should match the image CDN hostnames emitted by your scraper configs: start with the exact hostnames observed in stored `image_url` values, then add only trusted parent domains when subdomains are required. Example:

```text
IMAGE_PROXY_ALLOWED_HOSTS=images.ctfassets.net,blogs.nvidia.com,storage.googleapis.com,www.marktechpost.com,opengraph.githubassets.com
```

`opengraph.githubassets.com` serves the GitHub repository preview cards on `/threats`; without it those covers fall back to the drawn threat card.

The image proxy intentionally rejects private-network targets, revalidates every redirect hop, blocks SVG responses, limits downloads to `IMAGE_PROXY_MAX_BYTES`, and sends `X-Content-Type-Options: nosniff` plus a restrictive image-response CSP. If `IMAGE_PROXY_ALLOWED_HOSTS` is missing in production, image proxy requests fail closed with `503`.

Database connections fail closed in production when no database URL or `POSTGRES_HOST`/`POSTGRES_USER`/`POSTGRES_DATABASE` values are configured. Local development may still use `postgresql://localhost:5432/Precis_Scraper` when no DB env vars are set. Query parameters for article APIs are rejected with `400 Bad Request` when malformed or outside documented ranges (`limit` 1-100, `offset` 0-10000, `site`/`topic` length up to 120 characters).

The local Express API permits the Vite dev origins (`http://localhost:5173`, `http://127.0.0.1:5173`) by default. In production, cross-origin browser requests are denied unless `CORS_ALLOWED_ORIGINS` explicitly lists trusted origins. Vercel serverless functions are normally same-origin and do not require CORS.

Public abuse controls are implemented in-process with the following starting limits per client IP:

- `/api/image-proxy`: 45 requests/minute
- `/api/articles`, `/api/articles/:site`, `/api/sites`, `/api/topics`: 120 requests/minute
- `/api/health`: 20 requests/minute

These limits are sufficient for local Express and provide best-effort protection for warm Vercel function instances. For high-traffic production, add Vercel Firewall/WAF or an external shared rate-limit store for globally consistent enforcement.

### 5. Deploy

```bash
cd precis_web
npm install
npm run build
npm test
```

GitHub Actions also runs these checks on pushes and pull requests through `.github/workflows/security-ci.yml`: backend security tests, frontend tests, backend/frontend `npm audit --omit=dev`, production build verification, and Gitleaks secret scanning. Dependabot updates are configured in `.github/dependabot.yml`.

Then deploy from Vercel UI or CLI. If using CLI:

```bash
cd precis_web
npx vercel
```

### 6. Keep scraper local

Use the hosted DB connection string whenever you run the scraper locally:

```bash
export BLOGSCRAPER_DATABASE_URL='postgresql://USER:PASSWORD@HOST:PORT/DATABASE?sslmode=require'
python -m blogscraper run -c configs/nvidia.json -c configs/alibaba.json
```

The web deployment does not need scraper configs or local snapshots. HTML snapshots remain local under `data/snapshots/`; only article metadata/content stored in PostgreSQL is displayed on Vercel.

### 7. Configure production monitoring

Use `docs/monitoring.md` as the monitoring runbook. At minimum, configure dashboards and alerts for `/api/image-proxy` volume/upstream hosts, API 4xx/5xx rates, database latency and connection count, Vercel function duration/timeouts, bandwidth/egress, and `rate_limit_exceeded` log events.

## Verification checklist

- Visit `https://your-project.vercel.app/api/health` and confirm it returns exactly `{ "ok": true }` and does not expose Node/runtime/database details.
- Visit `https://your-project.vercel.app/api/sites` and confirm it returns a JSON array.
- Visit `https://your-project.vercel.app/api/articles?limit=10` and confirm articles are returned.
- Confirm article list responses include `excerpt` and `tags` and do not include `body_text`.
- Confirm `GET /api/articles?limit=10` returns `{ items, facets }` and that `facets.tags` entries
  carry a slug, a label and a count. An empty `facets.tags` means the view has not been recreated
  since the tag column was added — re-run `sql/create-public-articles-view.sql`.
- Visit `https://your-project.vercel.app/api/articles?tags=zero-day-exploit&limit=10` and confirm
  every returned article carries that tag. Swap it for `?not_tags=zero-day-exploit` and confirm
  none of them do. Passing the same slug in both is not an empty result: `not_tags` wins and the
  slug is dropped from `tags`, so the response is every article *without* that tag.
- Confirm `psql "$WEB_READONLY_DATABASE_URL" -f sql/verify-readonly-web-role.sql` passes, including direct `articles` table denial and `public.public_articles` access.
- Confirm records with `needs_review = TRUE` do not appear through `/api/articles`, `/api/sites`, or `/api/topics`; see `docs/content-moderation.md`.
- Confirm invalid article query parameters such as `?limit=abc`, `?offset=-1`, and excessively long `topic` values return `400 Bad Request`.
- Open the home page and verify filters, images, and article links work.
- Confirm `curl -s https://<domain>/tldr | grep -E '<title>|og:'` shows the TL;DR page's own title and
  Open Graph tags (not the home page's), that `/sitemap.xml` lists every page, and that
  `/og-default.png` loads. Check a link preview in the Facebook Sharing Debugger or LinkedIn Post
  Inspector; both also refresh their cached copy of the page.
- Confirm response headers include `Content-Security-Policy`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security`, and `X-Frame-Options`.
- Confirm production starts only when a production DB URL/env tuple is present and that DB TLS certificate verification is enabled or configured with your provider CA.
- Confirm repeated requests beyond the documented limits receive `429 Too Many Requests`.
- Confirm CI security gates are required before merging deployment changes.
- Confirm dashboards and alert routes from `docs/monitoring.md` are active.
- Run the local scraper against the hosted DB and refresh Vercel after ~1 minute; new articles should appear after cache revalidation.

## Important security note

Do not commit real database credentials. Store production credentials only in Vercel Environment Variables and local shell/private `.env` files. `.env`, `.env.*`, `.vercel/`, key/certificate files, and common secret files are ignored. If any real database password has been committed previously or shared outside a trusted channel, rotate it before deploying publicly.