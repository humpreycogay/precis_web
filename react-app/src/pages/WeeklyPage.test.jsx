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
const { default: WeeklyPage, formatWeekRange } = await import('./WeeklyPage.jsx');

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

describe('WeeklyPage', () => {
  test('opens on the latest week with its write-up, stories and source links', async () => {
    renderPage();

    expect(await screen.findByRole('heading', { level: 2, name: 'December 7 – 13, 2026' })).toBeInTheDocument();
    expect(screen.getByText('AI intro for 2026-12-07.')).toBeInTheDocument();
    expect(screen.getByText('Second paragraph of the write-up.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'AI headline' })).toHaveAttribute('href', 'https://example.com/story');
    expect(screen.getByRole('link', { name: 'Example News' })).toHaveAttribute('href', 'https://example.com/story');
    // A source that is not a plain web address is not rendered at all.
    expect(screen.queryByText('Bad Link')).toBeNull();
    // The summary is generated: the page says so.
    expect(screen.getByText(/fact-checked by AI models/)).toBeInTheDocument();
    expect(axios.get).toHaveBeenCalledTimes(1);
    expect(axios.get.mock.calls[0][1]).toEqual({ params: undefined });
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

    expect(await screen.findByRole('heading', { level: 2, name: 'November 30 – December 6, 2026' })).toBeInTheDocument();
    expect(axios.get.mock.calls.at(-1)[1]).toEqual({ params: { week: '2026-11-30' } });
    expect(screen.getByRole('button', { name: 'Previous week' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Next week' }));
    expect(await screen.findByRole('heading', { level: 2, name: 'December 7 – 13, 2026' })).toBeInTheDocument();
  });

  test('a topic with no summary that week says so and offers its latest week', async () => {
    renderPage('/weekly?week=2026-11-30&topic=cyber-security');

    expect(await screen.findByText('No Cyber Security summary was published for this week.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Open the latest Cyber Security week/ }));

    expect(await screen.findByText('Cyber Security intro for 2026-12-07.')).toBeInTheDocument();
  });

  test('a write-up that failed its check is not shown beside the summaries it repeats', async () => {
    axios.get.mockResolvedValue({
      data: {
        ...RESPONSES[''],
        summaries: { AI: summary('AI', '2026-12-07', { composed: false, intro: '' }), 'Cyber Security': null },
      },
    });
    renderPage();

    expect(await screen.findByRole('link', { name: 'AI headline' })).toBeInTheDocument();
    expect(screen.queryByText('First paragraph of the write-up.')).toBeNull();
    expect(screen.getByText(/fact-checked by AI models/)).toBeInTheDocument();
  });

  test('a malformed ?week= is not sent to the API', async () => {
    renderPage('/weekly?week=last-week');

    await screen.findByRole('heading', { level: 2, name: 'December 7 – 13, 2026' });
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
