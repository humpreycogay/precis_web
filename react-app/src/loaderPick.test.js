import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

// pick.js is a plain script outside the bundle, so it is run here as one.
const source = readFileSync(resolve(process.cwd(), 'public/loader/pick.js'), 'utf8');

const pick = (date, search = '') => {
  vi.useFakeTimers();
  vi.setSystemTime(date);
  const write = vi.fn();
  new Function('window', 'document', source)({ location: { search } }, { write });
  const html = write.mock.calls[0][0];
  return { scene: /loader\/(?!festive)([a-z]+)\.js/.exec(html)[1], festive: html.includes('festive.js') };
};

afterEach(() => vi.useRealTimers());

describe('loading scene picker', () => {
  it.each([
    ['27 December', new Date(2026, 11, 27)],
    ['New Year’s Day', new Date(2027, 0, 1)],
    ['the end of 7 January', new Date(2027, 0, 7, 23, 59)],
  ])('shows the fireworks, undressed, on %s', (_, date) => {
    expect(pick(date)).toEqual({ scene: 'fireworks', festive: false });
  });

  it.each([
    ['26 December', new Date(2026, 11, 26, 23, 59), true],
    ['8 January', new Date(2027, 0, 8), false],
  ])('brings the usual scenes back on %s', (_, date, festive) => {
    const picked = pick(date);
    expect(['loader', 'sorter', 'crew']).toContain(picked.scene);
    expect(picked.festive).toBe(festive);
  });

  it('lets the address choose any known scene, and nothing else', () => {
    expect(pick(new Date(2026, 11, 31), '?loader=crew').scene).toBe('crew');
    expect(pick(new Date(2027, 5, 1), '?loader=fireworks').scene).toBe('fireworks');
    expect(pick(new Date(2026, 11, 31), '?loader=nope').scene).toBe('fireworks');
  });
});
