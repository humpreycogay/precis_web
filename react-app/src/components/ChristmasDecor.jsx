// Date-gated so the decoration retires itself after the holidays and returns next
// December, with no deploy needed either way. December plus New Year's Day: the
// same dates as FESTIVE in public/loader/pick.js, which dresses the loading
// scenes. Change both together.
export const isChristmasSeason = (date = new Date()) => (
  date.getMonth() === 11 || (date.getMonth() === 0 && date.getDate() === 1)
);

// Same count and spacing as the string the loading scenes hang
// (public/loader/festive.js and .xm__light in festive.css). The scene fades out
// over the page it was covering, so its bulbs have to be where these are.
const LIGHT_COUNT = 48;
const LIGHTS = Array.from({ length: LIGHT_COUNT }, (_, index) => index);

const FLAKE_COUNT = 26;

// A fixed sequence rather than Math.random(): the flakes are laid out once, at
// import, and a re-render must not send every one of them back to the top.
const sequence = (seed) => {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
};

const buildFlakes = () => {
  const next = sequence(1225);
  return Array.from({ length: FLAKE_COUNT }, (_, index) => {
    const fall = 11 + next() * 10;
    return {
      key: index,
      style: {
        '--x': `${(next() * 100).toFixed(2)}%`,
        '--size': `${(3 + next() * 4).toFixed(1)}px`,
        '--sway': `${(next() * 60 - 30).toFixed(0)}px`,
        '--fall': `${fall.toFixed(2)}s`,
        // Negative, so the sky is already full on the first paint.
        '--delay': `${(-next() * fall).toFixed(2)}s`,
        '--fade': (0.4 + next() * 0.45).toFixed(2),
      },
    };
  });
};

const FLAKES = buildFlakes();

// One leaf pointing along +x from the stem at the origin; the sprig is the same
// leaf three times, turned about that stem.
const HOLLY_LEAF = 'M0 0C6 -10 12 -6 15 -13C19 -6 26 -8 30 -14C33 -6 40 -8 45 -12'
  + 'C47 -5 54 -3 62 0C54 3 47 5 45 12C40 8 33 6 30 14C26 8 19 6 15 13C12 6 6 10 0 0Z';
const HOLLY_LEAF_ANGLES = [-78, -42, -6];
const HOLLY_BERRIES = [[9, -3], [3, -11], [13, -12]];

const Holly = () => (
  <svg className="christmas-holly" viewBox="-6 -70 80 76" aria-hidden="true">
    {HOLLY_LEAF_ANGLES.map((angle) => (
      <g key={angle} transform={`rotate(${angle})`}>
        <path className="christmas-holly-leaf" d={HOLLY_LEAF} />
        <path className="christmas-holly-vein" d="M3 0H56" />
      </g>
    ))}
    {HOLLY_BERRIES.map(([x, y]) => (
      <circle key={`${x},${y}`} className="christmas-holly-berry" cx={x} cy={y} r="5.5" />
    ))}
  </svg>
);

const prefersReducedMotion = () => (
  typeof window.matchMedia === 'function'
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches
);

// Purely decorative: aria-hidden, and pointer-events: none in App.css, so it is
// invisible to screen readers and never takes a click meant for the page beneath.
// Mounted once, beside the routes in main.jsx, so it covers every page and the
// snow does not start over on each navigation.
const ChristmasDecor = () => {
  if (!isChristmasSeason()) return null;

  return (
    <div className="christmas-decor" aria-hidden="true">
      <div className="christmas-lights">
        {LIGHTS.map((index) => <span key={index} className="christmas-light" />)}
      </div>
      {/* Readers who ask for reduced motion keep the lights, the baubles and the
          holly, all held still in App.css. Snow is nothing but motion, so there
          is no still version of it to show. */}
      {!prefersReducedMotion() && (
        <div className="christmas-snow">
          {FLAKES.map(({ key, style }) => (
            <span key={key} className="christmas-flake" style={style} />
          ))}
        </div>
      )}
      <span className="christmas-bauble christmas-bauble--red" />
      <span className="christmas-bauble christmas-bauble--gold" />
      <Holly />
    </div>
  );
};

export default ChristmasDecor;
