// Files the user chose in a native dialog. The screen only gets the path back, so a call that carries a path
// the user never picked (a compromised page asking for C:\...\secret.docx) is refused. Each pick works once.
const picked = new Map(); // path -> expiry time
const TTL_MS = 10 * 60 * 1000;
const MAX_PICKS = 50;

function remember(filePath) {
  const now = Date.now();
  for (const [key, expires] of picked) if (expires < now) picked.delete(key);
  if (picked.size >= MAX_PICKS) picked.delete(picked.keys().next().value);
  picked.set(filePath, now + TTL_MS);
}

// True once per pick: a second use of the same path needs a new dialog.
function consume(filePath) {
  const expires = picked.get(filePath);
  picked.delete(filePath);
  return typeof expires === 'number' && expires >= Date.now();
}

module.exports = { remember, consume };
