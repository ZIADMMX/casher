const fmt = (n) => Number(n.toFixed(1));
const sorted = (xs) => [...xs].sort((a, b) => a - b);
const median = (xs) => { const s = sorted(xs); return s.length ? s[Math.floor(s.length / 2)] : 0; };
const percentile = (xs, p) => { const s = sorted(xs); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : 0; };
const mad = (xs) => { const m = median(xs); return median(xs.map((x) => Math.abs(x - m))); };
const sigmoid = (z) => 1 / (1 + Math.exp(-z));
const utc = (s) => Date.parse(`${String(s).replace(' ', 'T')}Z`); // CURRENT_TIMESTAMP columns are UTC
const HOUR = 3600000;
const DAY = 86400000;

module.exports = { fmt, median, percentile, mad, sigmoid, utc, HOUR, DAY };
