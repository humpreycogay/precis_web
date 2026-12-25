// CommonJS twin of articleDates.mjs for the API: Vercel's @vercel/node functions
// failed to load when lib/articles.js require()d the ES module. The React app
// imports the .mjs; tests/articleDates.test.js keeps the two bodies identical.
// Legacy display strings are still part of the public API. Never infer a year or
// a host timezone from a partial publisher date.
function parsePublicationDate(value) {
  if (value instanceof Date) return value.getTime();
  if (typeof value !== 'string' || !/\b\d{4}\b|^\d{4}-/.test(value)) return NaN;
  let text = value.trim().replace(/^(?:(?:published|posted|updated|on)\b[\s:]*)+/i, '')
    .replace(/(?<=\d)(?:st|nd|rd|th)\b/gi, '')
    .replace(/\bSept\.?(?=\s)/gi, 'Sep');
  if (/^\d{4}[-/]\d{1,2}$/.test(text) || /^\w+\.?\s+\d{4}$/.test(text)) return NaN;
  if (!/(?:Z|[+-]\d{2}:?\d{2}|[A-Z]{2,4})$/i.test(text) || /\b(?:am|pm)$/i.test(text)) {
    text = /^\d{4}-\d\d-\d\dT/i.test(text) ? `${text}Z` : `${text} UTC`;
  }
  return Date.parse(text);
}

module.exports = { parsePublicationDate };
