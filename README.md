# Precis Web Application

This is a React web application that displays news blog items from the Precis Scraper database.

## Requirements

- Node.js 24.x for Vercel deployment. The app should also be tested locally on newer Node releases such as Node 26 before switching production when Vercel supports them.
- PostgreSQL database with the scraper schema from `blogscraper.storage.Storage`

## Setup Instructions

1. **Install dependencies for API server:**
   ```bash
   cd precis_web
   npm install
   ```

2. **Start the API server:**
   ```bash
   cp .env.example .env
   # edit .env and set DATABASE_URL to the pooled hosted Postgres URL (Supabase in production)
   npm start
   ```
   
   This will start the server on http://localhost:5000

3. **In a separate terminal, start the Vite React application:**
   ```bash
   cd precis_web/react-app
   npm install
   npm start
   ```

   This will start the React app on http://localhost:5173

## API Endpoints

- `GET /api/health` - Public liveness check returning only `{ "ok": true }`
- `GET /api/status` - Uncached newest public article fetch timestamp (`newest_fetched_at`,
  ISO timestamp or `null` for an empty view). No parameters; not a pipeline success signal.
- `GET /api/articles` - Get articles as `{ items, facets }`, optionally filtered/paginated with
  `?topic=...&source=...&tags=...&not_tags=...&limit=50&offset=0`
- `GET /api/articles/:site` - Get articles from specific site, with the same `topic`, `tags`,
  `not_tags`, `limit` and `offset` parameters (`not_site` does not apply)
- `GET /api/article-count` - Count articles for a candidate filter combination
- `GET /api/sites` - Get list of all available sites
- `GET /api/topics` - Get list of all available topics
- `GET /api/trending?limit=60&articles_per_entity=20` - Heat-ranked entities with their
  articles. Both parameters require decimal integers (`limit` 1–200, `articles_per_entity`
  1–20); repeated values, exponents and hexadecimal are rejected with `400`.
- `GET /api/topic-trends?limit=5` - Rising subject tags over 24h / 7d / 30d, as
  `{ generated_at, windows, totals }`. Shares and smoothing use each topic's articles;
  a mixed story counts once in each applicable topic and once in `All`. `totals` still
  reports the combined `{now, prev}` per window. In 24h, tags with fewer than three
  current mentions only fill unused slots. Date-only publications use noon UTC, capped
  at fetch time; undated articles are excluded. `limit` is a decimal integer (1–50).
  Needs `sql/grants.sql` and the `published_ts` public view column.
- `GET /api/tldr?topic=AI` - The latest digest for the topic (`AI` or `Cyber Security`);
  omit `topic` for both. Items whose article is no longer public are omitted, preserving
  the remaining items' order. A digest can therefore have an empty `items` array.
- `GET /api/weekly?week=YYYY-MM-DD` - The weekly summary, as `{ weeks, week_start, summaries }`:
  the weeks that have one (newest first, with their topics), and that week's summary per topic
  (intro, write-up, and the stories with links to their sources). `week` is the week's Monday;
  without it the newest week is returned. A story with a source that is no longer public, or whose
  article was corrected, is left out with the intro and write-up, and counted in `withheld_stories`. Needs `sql/migrations/2026-12-13_weekly_summaries.sql` and
  `sql/grants.sql` applied to the hosted database.
- `GET /api/image-proxy?url=...` - Proxy remote article images for browser display

### Article filters

Every include list is OR within itself and AND across groups; an empty group is no constraint,
never "match nothing". All accept a single comma-separated value.

| Parameter | Meaning |
| --- | --- |
| `topic=AI,Cyber Security` | article topic, OR within |
| `site=open_ai,nvidia` | source, OR within |
| `not_site=sploitus,oss_security` | sources to remove, always AND NOT (`/api/articles` and `/api/article-count` only) |
| `tags=zero-day-exploit,ransomware` | tag slugs, OR within |
| `not_tags=advisory` | tag slugs to remove, always AND NOT |

Selecting more tags always widens the result — there is no intersection mode. A `tags_mode`
parameter existed briefly and is now ignored; the web app strips it from the URL on the next
write, so older links keep working and quietly lose it.

Tags travel as **slugs** — lowercase, hyphenated, derived from the display label
(`Zero-Day / Exploit` → `zero-day-exploit`). The label stays on the article record and is never
round-tripped through a URL. Exclusion is evaluated before inclusion and wins: a slug in both
`tags` and `not_tags` is dropped from `tags`.

The `facets` block carries the day's totals for all three groups as `{ slug, label, count }`,
tallied from the very items in the same response so a count and the rows behind it cannot
disagree. The web app filters and recounts that array in the browser as the user works.

Article list pagination and filters are strictly validated. `limit` must be an integer from 1 to
300, `offset` must be an integer from 0 to 10000, and `site`/`topic`/`tags`/`not_tags` values
must be 120 characters or fewer with at most 25 values each. Invalid values return
`400 Bad Request` instead of being silently ignored.

## Features

- Responsive grid layout for displaying blog articles
- Filter by source website
- Displays title, author, publish date, and article excerpt
- Clean modern UI with hover effects and proper spacing

## Notes

The local API and Vercel Serverless Functions read from `DATABASE_URL`, `POSTGRES_URL`, `POSTGRES_PRISMA_URL`, `DATABASE_URL_UNPOOLED`, or `POSTGRES_URL_NON_POOLING`.
If neither is set, local development falls back to `postgresql://localhost:5432/Precis_Scraper`. Production fails closed with a clear configuration error when no database environment variable is set.

Production database TLS verifies server certificates by default. Use a provider connection string with `sslmode=require`, `verify-ca`, or `verify-full`. If your database provider requires a custom CA, set `PG_SSL_CA` or `POSTGRES_CA_CERT` to the PEM bundle. `PG_SSL_ALLOW_UNAUTHORIZED=true` is an explicit insecure opt-in for exceptional provider compatibility only and should not be used for normal production.

Keep real database credentials only in private settings. Use `sql/install-web-role.sql` for the
Vercel login: `sql/grants.sql` lists its allowed read models and search function. It cannot
read the underlying articles table; `public.public_articles` exposes an excerpt and excludes
held or hidden articles. See [DEPLOYMENT.md §3](DEPLOYMENT.md) for role installation and verification.

The current moderation model is automatic publication for scraper records with `needs_review = FALSE`; scraper-flagged records are held from the public view until reviewed or re-extracted. See `docs/content-moderation.md`. Before adding admin/write features, implement the authentication, authorization, CSRF, and audit-log readiness criteria in `docs/auth-readiness.md`.

The frontend uses Vite. Set `VITE_API_BASE_URL` only when you need the browser to call a separate API origin; leave it unset on Vercel for same-origin `/api/*` calls. The local Express API allows the Vite dev origins by default. In production, Express CORS defaults to no cross-origin browser access; set `CORS_ALLOWED_ORIGINS` to exact trusted origins only if you intentionally deploy a separate frontend origin.

Page titles and link previews: the SPA serves one `index.html`, which link-preview bots and most crawlers read without running JavaScript. `npm run build` therefore runs `scripts/render-pages.js` after the Vite build. It writes `public/<route>/index.html` for each page in `react-app/src/pageMeta.json`, each with its own title, description, canonical link and Open Graph/Twitter tags (`lib/pageMeta.js`), and writes `public/sitemap.xml`. `vercel.json` routes `/tldr`, `/trending`, `/threats`, `/privacy` and `/terms` to those files. To add a page, add it to `pageMeta.json` and to that route pattern. The preview image `react-app/public/og-default.png` is rendered from `assets/og-default.svg` by `scripts/render-og-image.js` (see that script for how to re-run it).

For production deployment details, including how to keep the scraper local while hosting the site and database, see `DEPLOYMENT.md`.

## Security validation

Run the backend security tests from the repository root:

```bash
npm run test:backend
```

Run the frontend security tests from `react-app/`:

```bash
npm test -- --run
```

The GitHub Actions workflow at `.github/workflows/security-ci.yml` runs backend tests, frontend tests, `npm audit --omit=dev` for both package roots, the production build, and Gitleaks secret scanning. Dependabot is configured in `.github/dependabot.yml` for backend, frontend, and GitHub Actions dependency updates.

Production monitoring and abuse-alert guidance is documented in `docs/monitoring.md`.