\set ON_ERROR_STOP on

-- Apply before deploying the publisher. Its next taxonomy pass copies the
-- staging positions, including changes to the primary topic of an existing tag.
ALTER TABLE public.tag_topics
  ADD COLUMN IF NOT EXISTS position integer NOT NULL DEFAULT 0;
