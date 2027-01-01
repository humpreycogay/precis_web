import {
  fireEvent, render, screen, waitFor,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  beforeEach, describe, expect, test, vi,
} from 'vitest';

vi.mock('axios', () => ({
  default: { get: vi.fn() },
}));

const axios = (await import('axios')).default;
const { default: WeeklyPage, displayHeadline, formatWeekRange } = await import('./WeeklyPage.jsx');

const WEEKS = [
  { week_start: '2026-12-07', topics: ['AI', 'Cyber Security'] },
  { week_start: '2026-11-30', topics: ['AI'] },
];

const summary = (topic, weekStart, overrides = {}) => ({
  topic,
  week_start: weekStart,
  intro: `${topic} intro for ${weekStart}.`,
  body: 'First paragraph of the write-up.\n\nSecond paragraph of the write-up.',
  composed: true,
  article_count: 588,
  generated_at: new Date().toISOString(),
  stories: [
    {
      title: `${topic} headline`,
      summary: 'What happened, in a sentence.',
      site_count: 6,
      sources: [
        { publisher: 'Example News', url: 'https://example.com/story' },
        { publisher: 'Bad Link', url: 'javascript:alert(1)' },
      ],
    },
  ],
  ...overrides,
});

const RESPONSES = {
  '': {
    weeks: WEEKS,
    week_start: '2026-12-07',
    summaries: { AI: summary('AI', '2026-12-07'), 'Cyber Security': summary('Cyber Security', '2026-12-07') },
  },
  '2026-11-30': {
    weeks: WEEKS,
    week_start: '2026-11-30',
    summaries: { AI: summary('AI', '2026-11-30'), 'Cyber Security': null },
  },
};

const renderPage = (path = '/weekly') => render(
  <MemoryRouter initialEntries={[path]}>
    <WeeklyPage />
  </MemoryRouter>,
);

beforeEach(() => {
  axios.get.mockReset();
  axios.get.mockImplementation(async (_url, config) => ({ data: RESPONSES[config?.params?.week || ''] }));
});

describe('formatWeekRange', () => {
  test.each([
    ['2026-12-07', 'Dec 7 – 13, 2026'],
    ['2026-11-30', 'Nov 30 – Dec 6, 2026'],
    ['2026-12-28', 'Dec 28, 2026 – Jan 3, 2027'],
    ['not-a-date', 'not-a-date'],
  ])('%s -> %s', (weekStart, expected) => {
    expect(formatWeekRange(weekStart)).toBe(expected);
  });
});

describe('displayHeadline', () => {
  const sources = [{ publisher: 'Google Cloud AI', url: 'https://cloud.google.com/blog/nano-banana-3' }];

  test.each([
    // The site's own name, matched on the publisher's web address.
    ['Announcing Nano Banana 3 | Google Cloud Blog', 'Announcing Nano Banana 3'],
    // Not one of this story's publishers: it may be part of the headline.
    ['Rust | Go: which is faster', 'Rust | Go: which is faster'],
    ['Announcing Nano Banana 3', 'Announcing Nano Banana 3'],
    ['| Google Cloud Blog', '| Google Cloud Blog'],
  ])('%s -> %s', (title, expected) => {
    expect(displayHeadline(title, sources)).toBe(expected);
  });
});

const meta = () => document.querySelector('.weekly-meta').textContent;

describe('WeeklyPage', () => {
  test('says when a story is withheld, and shows the others without the intro', async () => {
    const ai = summary('AI', '2026-12-07', { intro: '', body: '', withheld_stories: 1 });
    axios.get.mockResolvedValue({ data: { weeks: WEEKS, week_start: '2026-12-07', summaries: { AI: ai, 'Cyber Security': null } } });
    renderPage();
    expect(await screen.findByText(/1 story is withheld from this week/)).toBeInTheDocument();
    expect(screen.getByText(/What happened, in a/)).toBeInTheDocument();
    expect(meta()).toContain('1 story ');
  });

  test('says nothing about withheld stories when there are none', async () => {
    renderPage();
    await screen.findByText('AI intro for 2026-12-07.');
    expect(screen.queryByText(/withheld/)).not.toBeInTheDocument();
  });

  test('opens on the latest week with its intro, numbered summary and source links', async () => {
    renderPage();

    expect(await screen.findByText('AI intro for 2026-12-07.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'The Week in Review' })).toBeInTheDocument();
    expect(meta()).toMatch(/^December 7 – 13, 2026\. 1 story from 588 AI articles, updated /);

    // The summary is the story's own, told once, and ends in the jump to its sources.
    expect(screen.getAllByText(/What happened, in a/)).toHaveLength(1);
    expect(screen.queryByText('Second paragraph of the write-up.')).toBeNull();
    const ref = screen.getByRole('link', { name: 'Sources for story 1' });
    expect(ref).toHaveAttribute('href', '#weekly-read-1');
    expect(document.getElementById('weekly-read-1')).toHaveTextContent('AI headline');

    // The strip and the picture both jump to the story's paragraph.
    expect(screen.getByRole('link', { name: 'Story 1, AI headline, 6 sites' })).toHaveAttribute('href', '#weekly-story-1');
    expect(document.getElementById('weekly-story-1')).toHaveTextContent('What happened, in a sentence.');

    expect(screen.getByRole('heading', { level: 2, name: 'Read the full stories' })).toBeInTheDocument();
    const headline = screen.getByRole('heading', { level: 3, name: 'AI headline' });
    expect(headline.querySelector('a')).toHaveAttribute('href', 'https://example.com/story');
    expect(screen.getByRole('link', { name: 'Example News' })).toHaveAttribute('href', 'https://example.com/story');
    // A source that is not a plain web address is not rendered at all.
    expect(screen.queryByText('Bad Link')).toBeNull();
    // The summary is generated: the page says so.
    expect(screen.getByText(/fact-checked by AI models/)).toBeInTheDocument();
    expect(axios.get).toHaveBeenCalledTimes(1);
    expect(axios.get.mock.calls[0][1]).toEqual({ params: undefined });
  });

  test('a story shows its publisher image through the proxy, a short name and a bold phrase when it has them', async () => {
    const story = {
      ...summary('AI', '2026-12-07').stories[0],
      image_url: 'https://example.com/a.png',
      short_name: 'Short name',
      key_phrase: 'happened',
    };
    axios.get.mockResolvedValue({
      data: {
        ...RESPONSES[''],
        summaries: { AI: summary('AI', '2026-12-07', { stories: [story] }), 'Cyber Security': null },
      },
    });
    renderPage();

    expect(await screen.findByRole('link', { name: 'Story 1, Short name, 6 sites' })).toBeInTheDocument();
    expect(document.querySelector('.weekly-graphic img').getAttribute('src'))
      .toContain(`/api/image-proxy?url=${encodeURIComponent('https://example.com/a.png')}`);
    expect(document.querySelector('.weekly-para strong')).toHaveTextContent('happened');

    // An image that does not load gives way to the plain tile.
    fireEvent.error(document.querySelector('.weekly-graphic img'));
    expect(document.querySelector('.weekly-graphic img')).toBeNull();
    expect(document.querySelector('.weekly-graphic-name')).toHaveTextContent('Short name');
  });

  test('a week whose stories carry no summaries shows its write-up without numbers', async () => {
    const stories = summary('AI', '2026-12-07').stories.map((story) => ({ ...story, summary: '' }));
    axios.get.mockResolvedValue({
      data: {
        ...RESPONSES[''],
        summaries: { AI: summary('AI', '2026-12-07', { stories }), 'Cyber Security': null },
      },
    });
    renderPage();

    expect(await screen.findByText('Second paragraph of the write-up.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Sources for story 1' })).toBeNull();
    // The source list still works, and the strip jumps to it instead.
    expect(screen.getByRole('link', { name: 'Story 1, AI headline, 6 sites' })).toHaveAttribute('href', '#weekly-read-1');
  });

  test('the week picker lists every week and loads the chosen one', async () => {
    renderPage();
    const select = await screen.findByLabelText('Choose a week');

    expect([...select.options].map((option) => option.textContent)).toEqual([
      'Dec 7 – 13, 2026 (latest)',
      'Nov 30 – Dec 6, 2026',
    ]);
    expect(screen.getByRole('button', { name: 'Next week' })).toBeDisabled();

    fireEvent.change(select, { target: { value: '2026-11-30' } });

    await waitFor(() => expect(meta()).toMatch(/^November 30 – December 6, 2026\./));
    expect(axios.get.mock.calls.at(-1)[1]).toEqual({ params: { week: '2026-11-30' } });
    expect(screen.getByRole('button', { name: 'Previous week' })).toBeDisabled();
    // The earliest week has no previous week to offer.
    expect(screen.queryByRole('link', { name: /Previous week/ })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Next week' }));
    await waitFor(() => expect(meta()).toMatch(/^December 7 – 13, 2026\./));
  });

  test('the previous week link opens the week before, on the same topic', async () => {
    renderPage();

    fireEvent.click(await screen.findByRole('link', { name: /Previous week\s*Nov 30 – Dec 6, 2026/ }));

    await waitFor(() => expect(meta()).toMatch(/^November 30 – December 6, 2026\./));
    expect(axios.get.mock.calls.at(-1)[1]).toEqual({ params: { week: '2026-11-30' } });
  });

  test('a topic link opens that tab, and the arrow keys move between tabs', async () => {
    renderPage('/weekly?topic=cyber-security');

    expect(await screen.findByText('Cyber Security intro for 2026-12-07.')).toBeInTheDocument();
    const tab = screen.getByRole('tab', { name: /Cyber Security/ });
    expect(tab).toHaveAttribute('aria-selected', 'true');

    fireEvent.keyDown(tab, { key: 'ArrowLeft' });
    expect(await screen.findByText('AI intro for 2026-12-07.')).toBeInTheDocument();
  });

  test('a topic with no summary that week says so and offers its latest week', async () => {
    renderPage('/weekly?week=2026-11-30&topic=cyber-security');

    expect(await screen.findByText('No Cyber Security summary was published for this week.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Open the latest Cyber Security week/ }));

    expect(await screen.findByText('Cyber Security intro for 2026-12-07.')).toBeInTheDocument();
  });

  test('a malformed ?week= is not sent to the API', async () => {
    renderPage('/weekly?week=last-week');

    await screen.findByText('AI intro for 2026-12-07.');
    expect(axios.get.mock.calls[0][1]).toEqual({ params: undefined });
  });

  test('shows the empty and error states', async () => {
    axios.get.mockResolvedValueOnce({ data: { weeks: [], week_start: null, summaries: {} } });
    const { unmount } = renderPage();
    expect(await screen.findByText('No weekly summary has been published yet.')).toBeInTheDocument();
    unmount();

    axios.get.mockRejectedValueOnce(new Error('offline'));
    renderPage();
    await waitFor(() => expect(screen.getByText(/Could not load the weekly summary/)).toBeInTheDocument());
  });
});
