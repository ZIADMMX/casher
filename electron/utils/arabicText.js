// Arabic-aware text matching for names and free text: diacritics, tatweel, alef/yaa/taa-marbuta spellings and Arabic digits
// are folded so "أحمد" finds "احمد" and "١٢٣" finds "123".
const DIGITS = { '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9' };

function normalizeArabic(value) {
  return String(value ?? '')
    .replace(/[ً-ٰٟـ]/g, '')
    .replace(/[٠-٩]/g, (digit) => DIGITS[digit])
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Every word of the query must appear somewhere in the text (order does not matter). */
function matchesAllWords(haystack, query) {
  const text = normalizeArabic(haystack);
  const words = normalizeArabic(query).split(' ').filter(Boolean);
  return words.length > 0 && words.every((word) => text.includes(word));
}

/** Two party names are the same person when they are equal after folding, or one contains the other (at least 5 letters). */
function sameParty(a, b) {
  const left = normalizeArabic(a);
  const right = normalizeArabic(b);
  if (!left || !right) return false;
  if (left === right) return true;
  const [short, long] = left.length <= right.length ? [left, right] : [right, left];
  return short.length >= 5 && long.includes(short);
}

module.exports = { normalizeArabic, matchesAllWords, sameParty };
