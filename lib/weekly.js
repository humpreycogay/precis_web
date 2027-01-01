const { query } = require('./db');
const { QueryValidationError } = require('./articles');
const { KNOWN_TOPICS } = require('./tldr');

// Read model for the weekly summary: weekly_summaries, one row per topic and
// Monday-to-Sunday week, written by the Admin desktop app once a person has passed
// the fact check (../Admin/lib/weekly_db.dart; sql/migrations/2026-12-13_weekly_summaries.sql).
// A row is a short intro, a write-up, and the verified stories behind it with links
// to their originals. This module only reads: the list of weeks that have a summary,
// and one week's summaries for every topic.

// How far back the week picker goes: three years of weeks. A bound rather than a
// page, because the list is one short string per week.
const MAX_WEEKS = 156;
const WEEK_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

// `week` is the week's Monday as YYYY-MM-DD. Only the shape and that the date
// exists are checked: a real date with no summary is an empty week (200, nulls),
// not a bad request, so a link to a week that was later withdrawn still opens.
function validateWeek(week) {
  if (Array.isArray(week)) {
    throw new QueryValidationError('week must be provided only once', 'week');
  }

  if (week === undefined || week === null || week === '') {
    return undefined;
  }

  const normalized = String(week).trim();
  const match = WEEK_PATTERN.exec(normalized);
  if (!match) {
    throw new QueryValidationError('week must be a date in YYYY-MM-DD form', 'week');
  }

  // Date.UTC rolls 2026-02-31 over into March; a date that does not come back as
  // itself is not on the calendar.
  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    throw new QueryValidationError('week must be a real calendar date', 'week');
  }

  return normalized;
}

// week_start is a DATE; node-pg would hand it back as a Date at local midnight,
// which a server in another timezone shifts by a day. It travels as text instead.
async function fetchWeeks() {
  const result = await query(
    `
    SELECT
      to_char(week_start, 'YYYY-MM-DD') AS week_start,
      array_agg(topic ORDER BY topic) AS topics
    FROM weekly_summaries
    WHERE topic = ANY($1::text[])
    GROUP BY week_start
    ORDER BY week_start DESC
    LIMIT $2
    `,
    [KNOWN_TOPICS, MAX_WEEKS],
  );

  return result.rows;
}

// A story stands on the articles it was written from, which are checked when it is read, not
// when the summary was written. Each has to be in public_articles still, and not marked
// `corrected` by the publish (withdraw_weekly in ../scraper/blogscraper/publish.py: its text
// changed since). If one is not, the whole story is withheld, not just its link: which source
// a figure came from is not recorded, so what is left could stand beside a claim it never
// made. The intro and the composed body tell of every story, so they go as soon as one does.
// Nothing is deleted: the row keeps it all, and a source that returns brings it back.
// `withheld_stories` says how many, for the page to say so.
//
// The model names and prompt version stay in the database; the page has no use for them.
//
// image_url is the picture of the story's first listed article that has one, read
// from the same view in the same lookup: it is the publisher's own image, never
// stored with the summary, so it goes when the article does.
//
// The CASE guards keep one malformed row from failing the whole response:
// jsonb_array_elements raises on anything that is not an array.
async function fetchWeekRows(week) {
  const result = await query(
    `
    SELECT
      w.topic,
      to_char(w.week_start, 'YYYY-MM-DD') AS week_start,
      CASE WHEN told.withheld = 0 THEN w.intro ELSE '' END AS intro,
      CASE WHEN told.withheld = 0 THEN w.body ELSE '' END AS body,
      w.composed,
      w.article_count,
      w.generated_at,
      told.stories,
      told.withheld AS withheld_stories
    FROM weekly_summaries w
    CROSS JOIN LATERAL (
      SELECT COALESCE(
               jsonb_agg(
                 jsonb_build_object(
                   'title', s.story->>'title',
                   'summary', s.story->>'summary',
                   -- Optional, and absent from every row so far: a label for the
                   -- story and the phrase of its summary to set in bold.
                   'short_name', s.story->>'short_name',
                   'key_phrase', s.story->>'key_phrase',
                   'site_count', s.story->'site_count',
                   'sources', visible.sources,
                   'image_url', visible.image_url
                 )
                 ORDER BY s.ord
               ) FILTER (WHERE visible.intact),
               '[]'::jsonb
             ) AS stories,
             (count(*) FILTER (WHERE NOT visible.intact))::int AS withheld
        FROM jsonb_array_elements(
               CASE WHEN jsonb_typeof(w.stories) = 'array' THEN w.stories ELSE '[]'::jsonb END
             ) WITH ORDINALITY AS s(story, ord)
       CROSS JOIN LATERAL (
              SELECT jsonb_agg(
                       jsonb_build_object('publisher', src.source->'publisher', 'url', src.source->'url')
                       ORDER BY src.ord
                     ) AS sources,
                     (array_agg(shown.image_url ORDER BY src.ord)
                        FILTER (WHERE shown.image_url <> ''))[1] AS image_url,
                     -- No source at all is not intact either: the page promises one.
                     count(*) > 0 AND bool_and(
                       shown.url IS NOT NULL AND src.source->'corrected' IS DISTINCT FROM 'true'::jsonb
                     ) AS intact
                FROM jsonb_array_elements(
                       CASE WHEN jsonb_typeof(s.story->'sources') = 'array'
                            THEN s.story->'sources' ELSE '[]'::jsonb END
                     ) WITH ORDINALITY AS src(source, ord)
                -- LIMIT 1 so a URL can never count twice.
                LEFT JOIN LATERAL (
                       SELECT p.url, p.image_url FROM public_articles p WHERE p.url = src.source->>'url'
                        LIMIT 1
                     ) AS shown ON TRUE
            ) AS visible
    ) AS told
    WHERE w.week_start = $1::date
      AND w.topic = ANY($2::text[])
    `,
    [week, KNOWN_TOPICS],
  );

  return new Map(result.rows.map((row) => [row.topic, row]));
}

// { week } -> that week; no week -> the newest one that has a summary. Either way
// the answer carries the list of weeks, so the page fills its week picker and its
// content from one request, and every known topic appears in `summaries` (null
// where that topic has no summary for the week).
//
// Two queries one after the other, not in parallel: on Vercel the pool is a single
// connection (see lib/db.js).
async function fetchWeekly({ week } = {}) {
  const requestedWeek = validateWeek(week);
  const weeks = await fetchWeeks();
  const weekStart = requestedWeek ?? weeks[0]?.week_start ?? null;

  const rows = weekStart ? await fetchWeekRows(weekStart) : new Map();
  const summaries = {};
  for (const topic of KNOWN_TOPICS) {
    summaries[topic] = rows.get(topic) || null;
  }

  return { weeks, week_start: weekStart, summaries };
}

module.exports = {
  MAX_WEEKS,
  fetchWeekly,
};
