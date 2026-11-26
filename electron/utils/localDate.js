// Calendar days in the shop's own time zone. `toISOString()` gives the UTC day, which in Egypt (UTC+2/+3)
// is yesterday between midnight and 2-3 AM and shifts a computed date by one day.
const pad = (n) => String(n).padStart(2, '0');

const localIso = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// "YYYY-MM-DD" as a local date (new Date('YYYY-MM-DD') would be UTC midnight).
const parseLocalIso = (iso) => {
  const [y, m, d] = String(iso).split('-').map(Number);
  return new Date(y, m - 1, d);
};

function addDaysIso(iso, days) {
  const d = parseLocalIso(iso);
  d.setDate(d.getDate() + days);
  return localIso(d);
}

// Month arithmetic clamps to the last day: 31 Jan + 1 month is 28/29 Feb, not 3 March.
function addMonthsIso(iso, months) {
  const d = parseLocalIso(iso);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + months);
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return localIso(d);
}

module.exports = { localIso, parseLocalIso, addDaysIso, addMonthsIso };

// "YYYY-MM-DDTHH:mm:ss" in local time: the same shape the screens' datetime fields send, with no "Z" to mis-parse.
const localTimestamp = (d = new Date()) => `${localIso(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;

module.exports.localTimestamp = localTimestamp;
