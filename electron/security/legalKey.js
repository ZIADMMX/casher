// The one key behind everything sealed for the law-firm sector: archived case documents and the sensitive
// columns (national id, power-of-attorney number, case notes). It lives in <userData>/case-documents/.dek,
// itself sealed by the vault (Windows safeStorage), so it is tied to this PC and Windows user.
//
// To open a backup on a new PC the owner holds a RECOVERY CODE (FXR-XXXX-...). The code alone opens nothing:
// code XOR share = key, and the share is kept on the license server (services/legalCloud.service.js), which hands it
// over once, to one device, after the vendor released the key. The share also sits sealed in <userData>/case-documents/.share.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { encryptSecret, decryptSecret } = require('./vault');
const { keyIdOf, formatRecoveryKey, parseRecoveryKey } = require('./backupCrypto');

const UNREADABLE = 'مفتاح تشفير ملفات المكتب تالف أو غير متاح على هذا الجهاز. استخدم مفتاح الاسترداد';
const NOT_ENROLLED = 'مفتاح الاسترداد لسه ماتسجلش على خادم الترخيص';
let cached = null;
let cachedShare = null;

function folder() {
  let userData = null;
  try {
    const electron = require('electron');
    userData = electron.app?.getPath ? electron.app.getPath('userData') : null;
  } catch {
    // Headless run: no electron.
  }
  // Tests without electron keep the key in memory instead of writing into a real profile.
  if (!userData && process.env.JEST_WORKER_ID) return null;
  if (!userData) userData = path.join(process.env.APPDATA || __dirname, 'kashiear');
  return path.join(userData, 'case-documents');
}

const fileOf = (name) => (folder() ? path.join(folder(), name) : null);

function writeSealed(file, buffer) {
  if (!file) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, encryptSecret(buffer.toString('hex')), { mode: 0o600 });
}

function readSealed(file) {
  if (!file || !fs.existsSync(file)) return undefined; // undefined = no file; null = a file that cannot be read
  const hex = decryptSecret(fs.readFileSync(file, 'utf8').trim());
  return hex && /^[0-9a-f]{64}$/i.test(hex) ? Buffer.from(hex, 'hex') : null;
}

function getLegalKey() {
  if (cached) return cached;
  const stored = readSealed(fileOf('.dek'));
  // Never make a new key over an unreadable one: that would orphan everything sealed with the old key.
  if (stored === null) throw new Error(UNREADABLE);
  if (stored) {
    cached = stored;
    return cached;
  }
  cached = crypto.randomBytes(32);
  writeSealed(fileOf('.dek'), cached);
  return cached;
}

/** Short public id of the key, written next to backups so a restore knows which key it needs. */
function getKeyId() {
  return keyIdOf(getLegalKey()).toString('hex');
}

/** The server's half of the recovery code, as hex; null until this PC registered the key with the server. */
function getShare() {
  if (cachedShare) return cachedShare.toString('hex');
  const stored = readSealed(fileOf('.share'));
  if (!stored) return null;
  cachedShare = stored;
  return stored.toString('hex');
}

function setShare(hex) {
  cachedShare = Buffer.from(hex, 'hex');
  writeSealed(fileOf('.share'), cachedShare);
}

const xor = (a, b) => Buffer.from(a.map((byte, index) => byte ^ b[index]));

/** The code the owner keeps. Only exists once the share is registered, so it is never a stand-alone key. */
function exportRecoveryKey() {
  const share = getShare();
  if (!share) throw new Error(NOT_ENROLLED);
  return formatRecoveryKey(xor(getLegalKey(), Buffer.from(share, 'hex')));
}

/** code + share -> key. Throws on a mistyped code, or when the result is not the key the backup was made with. */
function combine(recoveryText, shareHex, expectedKeyId) {
  const key = xor(parseRecoveryKey(recoveryText), Buffer.from(shareHex, 'hex'));
  if (keyIdOf(key).toString('hex') !== expectedKeyId) throw new Error('مفتاح الاسترداد ده مش بتاع النسخة المختارة');
  return key;
}

/** Makes `key` this PC's key (restoring a backup made on another PC). The key it had before is kept aside. */
function adoptKey(key, shareHex) {
  const file = fileOf('.dek');
  if (file && fs.existsSync(file)) fs.copyFileSync(file, `${file}.replaced-${Date.now()}`);
  writeSealed(file, key);
  cached = key;
  setShare(shareHex);
}

module.exports = {
  getLegalKey,
  getKeyId,
  getShare,
  setShare,
  exportRecoveryKey,
  combine,
  adoptKey,
  UNREADABLE,
  NOT_ENROLLED,
  _resetCache: () => { cached = null; cachedShare = null; },
};
