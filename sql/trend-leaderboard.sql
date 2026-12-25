-- Also shipped in precis_web/sql for independent installation; the fixture checks parity.
CREATE OR REPLACE VIEW public.trend_leaderboard AS
WITH latest AS (
  SELECT c.*, s.trending_score, s.trend_score, s.momentum, s.momentum_label,
         s.velocity_direction, s.confidence, s.active_sources, s.scored_at
  FROM public.entity_candidates c
  JOIN LATERAL (
    SELECT * FROM public.entity_candidate_scores s
    WHERE s.candidate_key = c.candidate_key AND s.scored_at >= now() - interval '48 hours'
    ORDER BY s.scored_at DESC LIMIT 1
  ) s ON TRUE
  -- One 12h extraction gap plus slack, relative to the last extraction, not now().
  WHERE c.last_seen_at >= (SELECT max(last_seen_at) FROM public.entity_candidates) - interval '13 hours'
    -- Filter AFTER choosing the latest score (never resurrect an older positive score)
    -- but BEFORE ranking, so an unconfirmed high-lift entity cannot displace another.
    AND s.trending_score > 0
    AND EXISTS (SELECT 1 FROM public.public_articles a WHERE a.url = c.representative_url)
), ranked AS (
  SELECT *, rank() OVER (ORDER BY lift DESC NULLS LAST) AS r_lift,
            rank() OVER (ORDER BY trending_score DESC NULLS LAST) AS r_score
  FROM latest
), board AS (
  SELECT display_name AS entity, distinct_source_count AS srcs, round(lift::numeric, 1) AS lift,
         trending_score, round((1.0/(10 + r_lift) + 1.0/(10 + r_score))::numeric, 5) AS heat,
         r_lift, r_score, mention_count AS now_n, baseline_count AS base_n,
         round(priority::numeric, 2) AS priority, trend_score, momentum, momentum_label,
         velocity_direction, round(confidence::numeric, 2) AS confidence,
         array_length(active_sources, 1) AS sources_ok, topics, tags, score_state,
         scored_at, discovery_query, candidate_key
  FROM ranked
)
SELECT board.*, row_number() OVER (ORDER BY heat DESC, candidate_key COLLATE "C") AS board_rank
FROM board ORDER BY board_rank;
