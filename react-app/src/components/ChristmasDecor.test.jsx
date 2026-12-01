import fs from 'node:fs';
import path from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import ChristmasDecor, { isChristmasSeason } from './ChristmasDecor.jsx';

const setReducedMotion = (matches) => {
  vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches }));
};

describe('isChristmasSeason', () => {
  it('covers December through January 1st only', () => {
    expect(isChristmasSeason(new Date(2026, 10, 30))).toBe(false);
    expect(isChristmasSeason(new Date(2026, 11, 1))).toBe(true);
    expect(isChristmasSeason(new Date(2026, 11, 25))).toBe(true);
    expect(isChristmasSeason(new Date(2026, 11, 31))).toBe(true);
    expect(isChristmasSeason(new Date(2027, 0, 1))).toBe(true);
    expect(isChristmasSeason(new Date(2027, 0, 2))).toBe(false);
  });
});

describe('ChristmasDecor', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const renderOn = (date) => {
    vi.useFakeTimers({ now: date, toFake: ['Date'] });
    return render(<ChristmasDecor />);
  };

  it('renders nothing out of season', () => {
    setReducedMotion(false);
    const { container } = renderOn(new Date(2026, 5, 15));
    expect(container).toBeEmptyDOMElement();
  });

  it('is hidden from assistive technology and snows in season', () => {
    setReducedMotion(false);
    const { container } = renderOn(new Date(2026, 11, 25));
    expect(container.querySelector('.christmas-decor')).toHaveAttribute('aria-hidden', 'true');
    expect(container.querySelector('.christmas-light')).toBeInTheDocument();
    expect(container.querySelector('.christmas-flake')).toBeInTheDocument();
  });

  it('keeps the lights but drops the snow for reduced motion', () => {
    setReducedMotion(true);
    const { container } = renderOn(new Date(2026, 11, 25));
    expect(container.querySelector('.christmas-light')).toBeInTheDocument();
    expect(container.querySelector('.christmas-flake')).not.toBeInTheDocument();
  });
});

// The loading scenes are dressed by public/loader/pick.js, a plain script that
// cannot import isChristmasSeason. The two must name the same dates, or the
// loader and the page it reveals would disagree about whether it is Christmas.
describe('loading scenes', () => {
  const read = (file) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');

  it('are dressed on the same dates as the pages', () => {
    expect(read('public/loader/pick.js')).toContain(
      'today.getMonth() === 11 || (today.getMonth() === 0 && today.getDate() === 1)',
    );
  });

  it('hang the same string of lights as the pages', () => {
    const count = (source) => Number(/LIGHT_COUNT = (\d+)/.exec(source)[1]);
    expect(count(read('public/loader/festive.js'))).toBe(count(read('src/components/ChristmasDecor.jsx')));
  });
});
