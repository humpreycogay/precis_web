import {
  useEffect, useLayoutEffect, useRef, useState,
} from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import axios from 'axios';

import SiteFooter from '../components/SiteFooter.jsx';
import ShareButton from '../components/ShareButton.jsx';
import ThemeToggle from '../components/ThemeToggle.jsx';
import { formatRelativeTime, safeHttpUrl } from '../App.jsx';
import { ChevronLeftIcon, ChevronRightIcon } from '../icons.jsx';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL
  || (import.meta.env.DEV ? 'http://localhost:5000' : '');

// The same two subjects, order and URL slugs as the TL;DR page (pages/TldrPage.jsx).
const SECTIONS = [
  { topic: 'AI', title: 'AI', slug: 'ai' },
  { topic: 'Cyber Security', title: 'Cyber Security', slug: 'cyber-security' },
];

const WEEK_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

const storiesOf = (summary) => (Array.isArray(summary?.stories) ? summary.stories : []);

// A week is named by its Monday (YYYY-MM-DD) and runs to the Sunday after it. The
// date is read as UTC so the label is the same calendar week for every reader: at
// local midnight a reader west of Greenwich would see it start on a Sunday.
//   2026-12-07 -> "Dec 7 – 13, 2026"        2026-11-30 -> "Nov 30 – Dec 6, 2026"
//   2026-12-28 -> "Dec 28, 2026 – Jan 3, 2027"
export const formatWeekRange = (weekStart, monthStyle = 'short') => {
  const start = WEEK_PATTERN.test(weekStart || '') ? new Date(`${weekStart}T00:00:00Z`) : null;
  if (!start || Number.isNaN(start.getTime())) {
    return weekStart || '';
  }

  const end = new Date(start.getTime() + 6 * DAY_MS);
  const monthDay = (date) => date.toLocaleDateString('en-US', { month: monthStyle, day: 'numeric', timeZone: 'UTC' });
  const startYear = start.getUTCFullYear();
  const endYear = end.getUTCFullYear();

  if (startYear !== endYear) {
    return `${monthDay(start)}, ${startYear} – ${monthDay(end)}, ${endYear}`;
  }

  const endLabel = start.getUTCMonth() === end.getUTCMonth() ? end.getUTCDate() : monthDay(end);
  return `${monthDay(start)} – ${endLabel}, ${endYear}`;
};

// The write-up is stored as plain text, one paragraph per blank line.
const paragraphsOf = (text) => String(text || '').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);

// Publishers' links come out of the database, so each goes through safeHttpUrl and
// is rendered as text: one that is not a plain web address is shown without a link.
const sourcesOf = (story) => (Array.isArray(story?.sources) ? story.sources : [])
  .map((source) => ({ publisher: String(source?.publisher || '').trim(), url: safeHttpUrl(source?.url) }))
  .filter((source) => source.url);

const hostnameOf = (url) => {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
};

const wordsOf = (text) => String(text || '').toLowerCase().match(/[a-z0-9]+/g) || [];

// Words a site adds to its own name in a page title; they say nothing about whose
// name it is, so they are not what the match is made on.
const TITLE_FILLER = new Set(['blog', 'news', 'the', 'official', 'newsroom']);

// "Announcing Nano Banana 3 | Google Cloud Blog" -> "Announcing Nano Banana 3".
// A publisher's page title often ends with its own name, which the source list
// already gives. The text after the last "|" is dropped only when it names one of
// this story's own publishers (by display name or web address); anything else after
// a "|" may be part of the headline and is left alone. Display only: the stored
// headline is not changed.
export const displayHeadline = (title, sources = []) => {
  const text = String(title || '').trim();
  const cut = text.lastIndexOf('|');
  if (cut <= 0) {
    return text;
  }

  const head = text.slice(0, cut).trim();
  const tail = wordsOf(text.slice(cut + 1)).filter((word) => !TITLE_FILLER.has(word));
  if (!head || tail.length === 0) {
    return text;
  }

  const named = sources.some((source) => {
    const known = new Set([...wordsOf(source.publisher), ...wordsOf(hostnameOf(source.url))]);
    return tail.every((word) => known.has(word));
  });
  return named ? head : text;
};

// What the page needs of one story, read once. short_name and key_phrase are
// optional: no summary carries them yet, and each has a plain fallback below.
const readStory = (story, index) => {
  const sources = sourcesOf(story);
  const summary = String(story?.summary || '').trim();
  const keyPhrase = String(story?.key_phrase || '').trim();

  return {
    rank: index + 1,
    headline: displayHeadline(story?.title, sources),
    shortName: String(story?.short_name || '').trim(),
    summary,
    // Bold only what is really in the text; a phrase that is not there is ignored.
    keyPhrase: keyPhrase && summary.includes(keyPhrase) ? keyPhrase : '',
    siteCount: Number(story?.site_count) || 0,
    sources,
    imageUrl: safeHttpUrl(story?.image_url),
  };
};

// The publisher's image goes through the same-origin proxy, as on the TL;DR page:
// the CSP only allows img-src 'self'.
const proxiedImageUrl = (url) => (url ? `${API_BASE_URL}/api/image-proxy?url=${encodeURIComponent(url)}` : '');

const summaryId = (rank) => `weekly-story-${rank}`;
const sourceId = (rank) => `weekly-read-${rank}`;

// One block per story, as wide as the number of sites that covered it. A story's
// short name sits under its block when every name fits; they are hidden together
// when one does not, because half a row of labels reads as missing data.
const CoverageStrip = ({ stories, targetOf }) => {
  const strip = useRef(null);
  const [labelsFit, setLabelsFit] = useState(true);
  const hasLabels = stories.some((story) => story.shortName);

  useLayoutEffect(() => {
    const node = strip.current;
    if (!node || !hasLabels) {
      return undefined;
    }

    // Hidden labels keep their boxes (see .weekly-strip-label), so they can be
    // measured again when the window widens.
    const measure = () => {
      const labels = Array.from(node.querySelectorAll('.weekly-strip-label'));
      setLabelsFit(labels.every((label) => label.scrollWidth <= label.clientWidth));
    };
    measure();

    if (typeof ResizeObserver === 'undefined') {
      return undefined;
    }
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [stories, hasLabels]);

  return (
    <div className="weekly-coverage">
      <p className="weekly-coverage-caption">Wider means more sites covered the story</p>
      <nav
        ref={strip}
        className={`weekly-strip${hasLabels && labelsFit ? '' : ' weekly-strip--bare'}`}
        aria-label="Jump to a story"
        style={{
          gridTemplateColumns: stories
            .map((story) => `minmax(24px, ${Math.max(story.siteCount, 1)}fr)`)
            .join(' '),
        }}
      >
        {stories.map((story) => (
          <a
            key={story.rank}
            href={`#${targetOf(story.rank)}`}
            className={`weekly-strip-item${story.rank <= 2 ? ' weekly-strip-item--lead' : ''}`}
            aria-label={`Story ${story.rank}, ${story.shortName || story.headline}, ${siteLabel(story.siteCount)}`}
          >
            <span className="weekly-strip-block">{story.rank}</span>
            {hasLabels && <span className="weekly-strip-label">{story.shortName}</span>}
          </a>
        ))}
      </nav>
    </div>
  );
};

const siteLabel = (count) => `${count} ${count === 1 ? 'site' : 'sites'}`;

// The picture for one of the week's two biggest stories: the publisher's own image
// when it has one and it loads, otherwise a plain tile with the story's name.
const StoryGraphic = ({ story, href }) => {
  const [failed, setFailed] = useState(false);
  const src = proxiedImageUrl(story.imageUrl);
  const name = story.shortName || story.headline;

  return (
    <a className="weekly-graphic" href={href}>
      <span className="weekly-graphic-tile">
        {/* The name is always there and the image is laid over it, so a slow
            image shows the plain tile while it loads, not an empty box. */}
        <span className="weekly-graphic-name" aria-hidden="true">{name}</span>
        {src && !failed && (
          <img src={src} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} />
        )}
      </span>
      <span className="weekly-graphic-caption">
        <span className="weekly-graphic-rank">{story.rank}</span>
        <span>{name}</span>
      </span>
    </a>
  );
};

// One story's paragraph, ending in the number that jumps to its sources. The last
// word and the number are kept together so the number never starts a line alone.
const StoryParagraph = ({ story }) => {
  const { summary, keyPhrase } = story;
  const lastSpace = summary.lastIndexOf(' ');
  const lead = summary.slice(0, lastSpace + 1);
  const lastWord = summary.slice(lastSpace + 1);
  const at = keyPhrase ? lead.indexOf(keyPhrase) : -1;

  return (
    <p className="weekly-para">
      <span id={summaryId(story.rank)} className="weekly-jump-target">
        {at >= 0 ? (
          <>
            {lead.slice(0, at)}
            <strong>{keyPhrase}</strong>
            {lead.slice(at + keyPhrase.length)}
          </>
        ) : lead}
        <span className="weekly-para-end">
          {lastWord}
          {' '}
          <a className="weekly-ref" href={`#${sourceId(story.rank)}`} aria-label={`Sources for story ${story.rank}`}>
            {story.rank}
          </a>
        </span>
      </span>
    </p>
  );
};

export const WeeklySource = ({ story }) => {
  const lead = story.sources[0]?.url;

  return (
    <li className="weekly-source weekly-jump-target" id={sourceId(story.rank)}>
      <span className="weekly-source-rank" aria-hidden="true">{story.rank}</span>
      <div className="weekly-source-body">
        {/* The headline is the publisher's own, so it links to that publisher. */}
        <h3 className="weekly-source-title">
          {lead ? (
            <a href={lead} target="_blank" rel="noopener noreferrer">{story.headline}</a>
          ) : (
            story.headline
          )}
        </h3>
        <p className="weekly-source-links">
          {story.siteCount > 0 && <span className="weekly-source-count">{siteLabel(story.siteCount)}</span>}
          {story.sources.map((source) => (
            <a key={source.url} href={source.url} target="_blank" rel="noopener noreferrer">
              {source.publisher || hostnameOf(source.url)}
            </a>
          ))}
        </p>
      </div>
    </li>
  );
};

const WeeklyPanel = ({
  section, summary, stories, weekStart, latestForTopic, onOpenWeek, perStory, jumpTarget,
}) => {
  const intro = String(summary?.intro || '').trim();
  // A week whose stories do not each carry a summary is shown as the write-up it
  // was saved with, without numbers: where one story ends in it is not known. When
  // that write-up failed its check, `body` is only the summaries joined.
  const paragraphs = !perStory && summary?.composed ? paragraphsOf(summary.body) : [];
  const hasText = perStory || paragraphs.length > 0;
  const withheld = Number(summary?.withheld_stories) || 0;

  return (
    <section
      className="weekly-panel"
      role="tabpanel"
      id={`weekly-panel-${section.slug}`}
      aria-labelledby={`weekly-tab-${section.slug}`}
    >
      {!summary && (
        <div className="weekly-empty">
          <p className="tldr-note">No {section.title} summary was published for this week.</p>
          {latestForTopic && latestForTopic !== weekStart && (
            <button type="button" className="tldr-export-btn" onClick={() => onOpenWeek(latestForTopic)}>
              Open the latest {section.title} week ({formatWeekRange(latestForTopic)})
            </button>
          )}
        </div>
      )}

      {summary && intro && <p className="weekly-lede">{intro}</p>}

      {withheld > 0 && (
        <p className="tldr-note" role="note">
          {withheld === 1 ? '1 story is' : `${withheld} stories are`} withheld from this week, because an
          article behind {withheld === 1 ? 'it' : 'them'} was corrected or withdrawn after the
          summary was written.
        </p>
      )}

      {summary && stories.length > 0 && (
        <div className="weekly-graphics">
          {stories.slice(0, 2).map((story) => (
            <StoryGraphic key={story.rank} story={story} href={`#${jumpTarget(story.rank)}`} />
          ))}
        </div>
      )}

      {summary && (
        <div className="weekly-columns">
          {hasText && (
            <article className="weekly-read" aria-label="The week's summary">
              {perStory
                ? stories.map((story) => <StoryParagraph key={story.rank} story={story} />)
                : paragraphs.map((paragraph) => <p key={paragraph} className="weekly-para">{paragraph}</p>)}
              <p className="weekly-disclosure">
                Summaries are written and fact-checked by AI models from the linked articles.
                Headlines are the publishers&rsquo; own.
              </p>
            </article>
          )}

          <section className="weekly-sources" aria-labelledby="weekly-read-title">
            <h2 id="weekly-read-title">Read the full stories</h2>
            {stories.length === 0 ? (
              <p className="tldr-note">This week&rsquo;s stories are no longer available.</p>
            ) : (
              <ol className="weekly-source-list">
                {stories.map((story) => <WeeklySource key={story.rank} story={story} />)}
              </ol>
            )}
          </section>
        </div>
      )}
    </section>
  );
};

const WeeklyPage = () => {
  const [data, setData] = useState(null);
  const [status, setStatus] = useState('loading');
  const [searchParams, setSearchParams] = useSearchParams();
  const tabRefs = useRef({});

  // A ?week= that is not a date is dropped rather than sent: the API would answer
  // 400, and a mistyped link is better served by the latest week than by an error.
  const weekParam = searchParams.get('week') || '';
  const requestedWeek = WEEK_PATTERN.test(weekParam) ? weekParam : '';
  const requestedSlug = searchParams.get('topic');
  const activeSection = SECTIONS.find((section) => section.slug === requestedSlug) ?? SECTIONS[0];

  useEffect(() => {
    let cancelled = false;
    setStatus((current) => (current === 'ready' ? 'refreshing' : 'loading'));

    (async () => {
      try {
        const response = await axios.get(`${API_BASE_URL}/api/weekly`, {
          params: requestedWeek ? { week: requestedWeek } : undefined,
        });
        if (!cancelled) {
          setData(response.data || {});
          setStatus('ready');
        }
      } catch {
        if (!cancelled) {
          setStatus('error');
        }
      }
    })();

    return () => { cancelled = true; };
  }, [requestedWeek]);

  const weeks = Array.isArray(data?.weeks) ? data.weeks : [];
  const weekStart = data?.week_start || '';
  const latestWeek = weeks[0]?.week_start || '';
  const summaries = data?.summaries || {};
  const activeSummary = summaries[activeSection.topic] || null;

  // Weeks are listed newest first. The shown week is normally one of them; a link
  // to a week with no summary still steps to its nearest neighbours.
  const weekIndex = weeks.findIndex((week) => week.week_start === weekStart);
  const newerWeek = weekIndex >= 0
    ? weeks[weekIndex - 1]?.week_start
    : weeks.filter((week) => week.week_start > weekStart).at(-1)?.week_start;
  const olderWeek = weekIndex >= 0
    ? weeks[weekIndex + 1]?.week_start
    : weeks.find((week) => week.week_start < weekStart)?.week_start;

  const paramsFor = (week, section) => ({
    // The latest week and the first topic are the absence of a parameter, so a plain
    // /weekly link stays plain and always opens on the newest summary.
    ...(week && week !== latestWeek ? { week } : {}),
    ...(section !== SECTIONS[0] ? { topic: section.slug } : {}),
  });

  // Pushed, not replaced: a week is a different page of the archive, and Back
  // should return to the one the reader came from.
  const openWeek = (week) => setSearchParams(paramsFor(week, activeSection));

  // replace: switching tabs is not navigation the back button should replay.
  const selectTab = (section) => {
    setSearchParams(paramsFor(weekStart, section), { replace: true });
  };

  // Arrow keys move between tabs and follow focus, per the WAI-ARIA tabs pattern.
  const handleTabKeyDown = (event) => {
    const index = SECTIONS.indexOf(activeSection);
    const nextIndex = {
      ArrowRight: (index + 1) % SECTIONS.length,
      ArrowLeft: (index - 1 + SECTIONS.length) % SECTIONS.length,
      Home: 0,
      End: SECTIONS.length - 1,
    }[event.key];

    if (nextIndex === undefined) {
      return;
    }

    event.preventDefault();
    const next = SECTIONS[nextIndex];
    selectTab(next);
    tabRefs.current[next.slug]?.focus();
  };

  // The shared link always names its week: a bare /weekly link means "the latest",
  // which is a different summary by the time it is opened next Monday.
  const shareUrl = (() => {
    const params = new URLSearchParams({
      ...(weekStart ? { week: weekStart } : {}),
      ...(activeSection !== SECTIONS[0] ? { topic: activeSection.slug } : {}),
    }).toString();
    return `${window.location.origin}/weekly${params ? `?${params}` : ''}`;
  })();

  const latestForTopic = weeks.find((week) => week.topics?.includes(activeSection.topic))?.week_start;
  const hasData = data !== null;

  const stories = storiesOf(activeSummary).map(readStory);
  // Numbered paragraphs need a summary for every story; see WeeklyPanel.
  const perStory = stories.length > 0 && stories.every((story) => story.summary);
  // Without them the strip and the graphics jump to the story's sources instead.
  const jumpTarget = perStory ? summaryId : sourceId;
  const articleCount = Number(activeSummary?.article_count) || 0;

  // The boot splash (index.html, public/loader/) mounts late enough to land on a
  // page that is already showing its stories. Once they are here it goes at once,
  // without its exit animation.
  useEffect(() => {
    if (hasData) {
      window.PrecisLoader?.destroy('#precis-loader', { immediate: true });
    }
  }, [hasData]);

  return (
    <div className="trending-page tldr-page weekly-page">
      <header className="site-header" id="top">
        <Link className="brand" to="/" aria-label="Precis home">
          <span>PR&Eacute;CIS</span>
        </Link>
        <nav className="site-nav" aria-label="Primary">
          <Link to="/" className="site-nav-link">Today</Link>
          <Link to="/tldr" className="site-nav-link">TL;DR</Link>
          <span className="site-nav-link active" aria-current="page">Weekly</span>
          <Link to="/trending" className="site-nav-link">Trending</Link>
          <Link to="/threats" className="site-nav-link">Threats</Link>
        </nav>
        <div className="site-header-actions">
          <ThemeToggle />
        </div>
      </header>

      <main className="weekly-main">
        <div className="weekly-masthead">
          <div className="weekly-wrap weekly-masthead-inner">
            <div className="weekly-heading">
              <p className="masthead-kicker">Seven days in one read</p>
              <h1 className="weekly-title">The Week in Review</h1>
              {weekStart && (
                <p className="weekly-meta">
                  {formatWeekRange(weekStart, 'long')}.
                  {activeSummary && (
                    <>
                      {' '}
                      {stories.length} {stories.length === 1 ? 'story' : 'stories'}
                      {articleCount > 0 && ` from ${articleCount.toLocaleString('en-US')} ${activeSection.title} articles`}
                      , updated {formatRelativeTime(activeSummary.generated_at)}.
                    </>
                  )}
                </p>
              )}
            </div>

            <div className="weekly-controls">
              <div className="weekly-tabs" role="tablist" aria-label="Summary topic" onKeyDown={handleTabKeyDown}>
                {SECTIONS.map((section) => {
                  const selected = section === activeSection;
                  const count = storiesOf(summaries[section.topic]).length;

                  return (
                    <button
                      key={section.slug}
                      ref={(node) => { tabRefs.current[section.slug] = node; }}
                      type="button"
                      role="tab"
                      id={`weekly-tab-${section.slug}`}
                      className="weekly-tab"
                      aria-selected={selected}
                      aria-controls={`weekly-panel-${section.slug}`}
                      tabIndex={selected ? 0 : -1}
                      onClick={() => selectTab(section)}
                    >
                      {section.title}
                      {hasData && count > 0 && (
                        <span className="weekly-tab-count" aria-label={`${count} stories`}>{count}</span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="weekly-actions">
                {weeks.length > 0 && (
                  <div className="week-picker" role="group" aria-label="Week">
                    <button
                      type="button"
                      className="week-step"
                      onClick={() => openWeek(olderWeek)}
                      disabled={!olderWeek}
                      aria-label="Previous week"
                      title={olderWeek ? formatWeekRange(olderWeek) : 'This is the earliest week'}
                    >
                      <ChevronLeftIcon />
                    </button>
                    <label className="week-select">
                      <span className="sr-only">Choose a week</span>
                      <select value={weekStart} onChange={(event) => openWeek(event.target.value)}>
                        {/* A linked week with no summary is not in the list; it still
                            needs an option, or the control would name another week. */}
                        {weekIndex < 0 && weekStart && (
                          <option value={weekStart}>{formatWeekRange(weekStart)}</option>
                        )}
                        {weeks.map((week) => (
                          <option key={week.week_start} value={week.week_start}>
                            {formatWeekRange(week.week_start)}
                            {week.week_start === latestWeek ? ' (latest)' : ''}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      type="button"
                      className="week-step"
                      onClick={() => openWeek(newerWeek)}
                      disabled={!newerWeek}
                      aria-label="Next week"
                      title={newerWeek ? formatWeekRange(newerWeek) : 'This is the latest week'}
                    >
                      <ChevronRightIcon />
                    </button>
                  </div>
                )}
                <ShareButton
                  url={shareUrl}
                  title={weekStart ? `Precis Weekly: ${formatWeekRange(weekStart)}` : 'Precis Weekly'}
                  contentType="weekly"
                  iconOnly
                  className="weekly-share-btn"
                />
              </div>
            </div>

            {stories.length > 0 && <CoverageStrip stories={stories} targetOf={jumpTarget} />}
          </div>
        </div>

        <div className="weekly-wrap weekly-content">
          {!hasData && status === 'loading' && <p className="trend-note">Loading the week&hellip;</p>}
          {status === 'error' && (
            <p className="trend-note trend-note--error">
              Could not load the weekly summary. Is the API running?
            </p>
          )}
          {hasData && status !== 'error' && !weekStart && (
            <p className="trend-note">No weekly summary has been published yet.</p>
          )}
          {hasData && status !== 'error' && weekStart && (
            <div className="weekly-body" aria-busy={status === 'refreshing'}>
              <WeeklyPanel
                section={activeSection}
                summary={activeSummary}
                stories={stories}
                weekStart={weekStart}
                latestForTopic={latestForTopic}
                onOpenWeek={openWeek}
                perStory={perStory}
                jumpTarget={jumpTarget}
              />
              {olderWeek && (
                // A link, not a button: it is another page of the archive, and it
                // opens at the top like one.
                <Link
                  className="weekly-previous"
                  to={{ search: new URLSearchParams(paramsFor(olderWeek, activeSection)).toString() }}
                  onClick={() => document.getElementById('top')?.scrollIntoView?.()}
                >
                  <ChevronLeftIcon />
                  <span className="weekly-previous-text">
                    <span className="weekly-previous-label">Previous week</span>
                    <span className="weekly-previous-range">{formatWeekRange(olderWeek)}</span>
                  </span>
                </Link>
              )}
            </div>
          )}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
};

export default WeeklyPage;
