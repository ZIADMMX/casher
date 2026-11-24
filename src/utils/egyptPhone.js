// Egyptian mobile numbers: 01[0125] + 8 digits. Mirrors normalizeEgyptPhone in electron/repositories/dental.repository.js.

/** Live input filter: Arabic digits become Latin, everything except digits and a leading + is dropped. */
export function cleanPhoneInput(raw) {
  const latin = String(raw ?? '').replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660));
  const plus = latin.trimStart().startsWith('+') ? '+' : '';
  return (plus + latin.replace(/\D/g, '')).slice(0, 14);
}

/** Returns 01XXXXXXXXX, or null when it is not a valid Egyptian mobile number. */
export function normalizeEgyptPhone(raw) {
  let d = cleanPhoneInput(raw);
  if (d.startsWith('+20')) d = `0${d.slice(3)}`;
  else if (d.startsWith('0020')) d = `0${d.slice(4)}`;
  else if (/^1[0125]\d{8}$/.test(d)) d = `0${d}`;
  return /^01[0125]\d{8}$/.test(d) ? d : null;
}
