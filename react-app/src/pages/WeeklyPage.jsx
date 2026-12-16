import { useEffect, useRef, useState } from 'react';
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

export const WeeklyStory = ({ story, rank }) => {
  const sources = sourcesOf(story);
  const lead = sources[0]?.url;
  const siteCount = Number(story.site_count) || 0;

  return (
    <li className="weekly-story">
      <span className="weekly-story-rank" aria-hidden="true">{String(rank).padStart(2, '0')}</span>
      <div className="weekly-story-body">
        {/* The headline is the publisher's own, so it links to that publisher. */}
        <h4 className="weekly-story-title">
          {lead ? (
            <a href={lead} target="_blank" rel="noopener noreferrer">{story.title}</a>
          ) : (
            story.title
          )}
        </h4>
        <p className="weekly-story-summary">{story.summary}</p>
        <p className="weekly-story-sources">
          {siteCount > 1 && <span className="weekly-story-count">{siteCount} sites</span>}
          {sources.length > 0 && <span className="weekly-story-read">Read at</span>}
          {sources.map((source, index) => (
            <span key={source.url}>
              {index > 0 && <span aria-hidden="true"> &middot; </span>}
              <a href={source.url} target="_blank" rel="noopener noreferrer">
                {source.publisher || new URL(source.url).hostname}
              </a>
            </span>
          ))}
        </p>
      </div>
    </li>
  );
};

const WeeklyPanel = ({
  section, summary, weekStart, latestForTopic, onOpenWeek,
}) => {
  const stories = storiesOf(summary);
  const intro = String(summary?.intro || '').trim();
  // When the composed write-up failed its check, `body` is the story summaries
  // joined together: the list beside it already says exactly that.
  const paragraphs = summary?.composed ? paragraphsOf(summary.body) : [];
  const hasEssay = Boolean(intro) || paragraphs.length > 0;
  const articleCount = Number(summary?.article_count) || 0;

  return (
    <section
      className="weekly-section"
      role="tabpanel"
      id={`weekly-panel-${section.slug}`}
      aria-labelledby={`weekly-tab-${section.slug}`}
    >
      <header className="weekly-head">
        <h2 className="weekly-dateline">{formatWeekRange(weekStart, 'long')}</h2>
        {summary && (
          <p className="weekly-meta">
            {stories.length} {stories.length === 1 ? 'story' : 'stories'}
            {articleCount > 0 && ` from ${articleCount.toLocaleString('en-US')} ${section.title} articles`}
            <span aria-hidden="true"> &middot; </span>
            Updated {formatRelativeTime(summary.generated_at)}
          </p>
        )}
      </header>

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

      {summary && (
        <div className="weekly-edition">
          {hasEssay && (
            <article className="frame weekly-read" aria-label="The week in brief">
              <p className="weekly-label">The week in brief</p>
              {intro && <p className="weekly-lede">{intro}</p>}
              {paragraphs.length > 0 && (
                <div className="weekly-paras">
                  {paragraphs.map((paragraph) => (
                    <p key={paragraph} className="weekly-para">{paragraph}</p>
                  ))}
                </div>
              )}
              <p className="weekly-disclosure">
                Written and fact-checked by AI models from the articles linked under each story.
                Headlines are the publishers&rsquo; own.
              </p>
            </article>
          )}

          <div className="weekly-stories">
            <div className="weekly-stories-head">
              <h3>The week&rsquo;s top stories</h3>
            </div>
            {stories.length === 0 ? (
              <p className="tldr-note">This week&rsquo;s stories are no longer available.</p>
            ) : (
              <ol className="weekly-story-list">
                {stories.map((story, index) => (
                  <WeeklyStory key={`${index}-${story.title}`} story={story} rank={index + 1} />
                ))}
              </ol>
            )}
            {!hasEssay && (
              <p className="weekly-disclosure">
                Summaries are written and fact-checked by AI models from the linked articles.
                Headlines are the publishers&rsquo; own.
              </p>
            )}
          </div>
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

      <main className="trending-main tldr-main">
        <section className="trend-masthead">
          <p className="masthead-kicker">The week in review</p>
          <h1 className="trend-title">Weekly</h1>
        </section>

        <div className="tldr-controls">
          <div className="segmented-tabs" role="tablist" aria-label="Summary topic" onKeyDown={handleTabKeyDown}>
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
                  className="segmented-tab"
                  aria-selected={selected}
                  aria-controls={`weekly-panel-${section.slug}`}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => selectTab(section)}
                >
                  {section.title}
                  {hasData && count > 0 && (
                    <span className="segmented-tab-count" aria-label={`${count} stories`}>{count}</span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="tldr-actions weekly-actions">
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
                  <span className="week-select-caret"><ChevronRightIcon /></span>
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
              className="tldr-share-btn"
            />
          </div>
        </div>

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
              weekStart={weekStart}
              latestForTopic={latestForTopic}
              onOpenWeek={openWeek}
            />
          </div>
        )}
      </main>
      <SiteFooter />
    </div>
  );
};

export default WeeklyPage;
