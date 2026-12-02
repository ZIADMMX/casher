// Backup and restore of what the law-firm sector keeps outside the database file: the archived case documents
// (sealed files in <userData>/case-documents) and the id of the legal key that seals them and the sensitive columns.
// A backup carries the documents and the key ID, never the key: the owner's recovery key (FXR-...) opens it on a new PC.
const fs = require('node:fs');
const path = require('node:path');
const { app } = require('electron');
const { db } = require('../database/db');
const legalKey = require('../security/legalKey');
const legalCloud = require('./legalCloud.service');
const SettingsRepository = require('../repositories/settings.repository');

const DOCS_FOLDER = 'case-documents';
const INFO_FILE = 'legal.json';
const EXPORTED_AT = 'legal_key_exported_at';

class RecoveryKeyRequiredError extends Error {
  constructor(keyId) {
    super('النسخة دي متشفرة بمفتاح مكتب تاني. اكتب مفتاح الاسترداد (FXR-...) اللي حفظته عشان تكمل الاستعادة');
    this.code = 'RECOVERY_KEY_REQUIRED';
    this.keyId = keyId;
  }
}

const docsDir = () => path.join(app.getPath('userData'), DOCS_FOLDER);

/** Whether this database holds law-firm data worth a key: any case, or any archived document. */
function hasLegalData() {
  try {
    if (db.prepare('SELECT 1 FROM legal_cases LIMIT 1').get()) return true;
  } catch {
    // No legal tables in this database.
  }
  return fs.existsSync(docsDir());
}

// Archived files never change once written (random names), so a mirror only has to add the missing ones.
function mirrorDocuments(destDir) {
  const source = docsDir();
  if (!fs.existsSync(source)) return 0;
  let copied = 0;
  for (const folder of fs.readdirSync(source, { withFileTypes: true })) {
    if (!folder.isDirectory()) continue; // skips the .dek key file at the root
    const from = path.join(source, folder.name);
    const to = path.join(destDir, folder.name);
    fs.mkdirSync(to, { recursive: true });
    for (const name of fs.readdirSync(from)) {
      if (name.endsWith('.tmp') || fs.existsSync(path.join(to, name))) continue;
      fs.copyFileSync(path.join(from, name), path.join(to, name));
      copied += 1;
    }
  }
  return copied;
}

function writeInfo(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ keyId: legalKey.getKeyId(), savedAt: new Date().toISOString() }));
}

/** Manual backup: `<file>.case-documents/` and `<file>.legal.json` next to `<file>`. Never throws. */
function backupBeside(dbFilePath) {
  try {
    if (!hasLegalData()) return { skipped: true };
    const copied = mirrorDocuments(`${dbFilePath}.${DOCS_FOLDER}`);
    writeInfo(`${dbFilePath}.${INFO_FILE}`);
    return { success: true, copied };
  } catch (error) {
    return { success: false, message: error.message };
  }
}

/** Automatic backups share one folder: `<folder>/case-documents/` and `<folder>/legal.json`. Never throws. */
function backupInto(folder) {
  try {
    if (!hasLegalData()) return { skipped: true };
    const copied = mirrorDocuments(path.join(folder, DOCS_FOLDER));
    writeInfo(path.join(folder, INFO_FILE));
    return { success: true, copied };
  } catch (error) {
    return { success: false, message: error.message };
  }
}

function findBeside(dbFilePath, ownName, sharedName) {
  const own = `${dbFilePath}.${ownName}`;
  if (fs.existsSync(own)) return own;
  const shared = path.join(path.dirname(dbFilePath), sharedName);
  return fs.existsSync(shared) ? shared : null;
}

function readKeyId(dbFilePath) {
  const file = findBeside(dbFilePath, INFO_FILE, INFO_FILE);
  if (!file) return null;
  try {
    const keyId = JSON.parse(fs.readFileSync(file, 'utf8')).keyId;
    return /^[0-9a-f]{16}$/.test(keyId) ? keyId : null;
  } catch {
    return null;
  }
}

/**
 * Runs BEFORE the database is replaced: if the backup was sealed by another key, this PC must have the recovery key,
 * otherwise the restore stops with RECOVERY_KEY_REQUIRED and nothing has changed yet.
 * The recovery code is only half of the key: the other half (the share) comes from the license server, which gives it
 * once, to one PC, after the vendor released the key. The returned adopt() puts the key in place; call it only once the database was replaced, so a failed
 * restore (which rolls back to the old database) never leaves the old data under a different key.
 */
async function prepareRestore(dbFilePath, { recoveryKey } = {}) {
  const needed = readKeyId(dbFilePath);
  if (!needed) return { keyId: null, adopt: null };
  let current = null;
  try {
    current = legalKey.getKeyId();
  } catch {
    // This PC's key is unreadable: the recovery key is the way in.
  }
  if (current === needed) return { keyId: needed, adopt: null };
  if (!recoveryKey) throw new RecoveryKeyRequiredError(needed);
  require('../security/backupCrypto').parseRecoveryKey(recoveryKey); // a mistyped code stops here, before the server is asked
  const share = await legalCloud.redeemShare(needed);
  const key = legalKey.combine(recoveryKey, share, needed); // throws when the code is not this backup's
  return { keyId: needed, adopt: () => legalKey.adoptKey(key, share) };
}

/** After the database is back: puts the archived documents of that backup in place (existing files are kept). */
function restoreDocuments(dbFilePath) {
  const source = findBeside(dbFilePath, DOCS_FOLDER, DOCS_FOLDER);
  if (!source || !fs.statSync(source).isDirectory()) return 0;
  fs.cpSync(source, docsDir(), { recursive: true, force: false });
  return fs.readdirSync(source).length;
}

/** Once a day at most, while the owner has not saved the recovery key: a dead PC would otherwise take the documents along. */
function remindKeyNotSaved() {
  try {
    if (SettingsRepository.get(EXPORTED_AT)) return null;
    return require('./notifications.service').notify({
      type: 'warning',
      title: 'احفظ مفتاح استرداد ملفات المكتب',
      message: 'مستندات القضايا مشفّرة. لو الجهاز باظ، النسخة الاحتياطية مش هتتفتح بدون مفتاح الاسترداد. خده من الإعدادات ← النسخ الاحتياطي.',
      linkPage: 'settings',
      dedupeKey: 'legal-key-not-saved',
    });
  } catch {
    return null; // a reminder must never break an upload
  }
}

function getStatus() {
  const used = hasLegalData();
  let keyId = null;
  let readable = true;
  if (used) {
    try {
      keyId = legalKey.getKeyId();
    } catch {
      readable = false;
    }
  }
  return { hasLegalData: used, keyId, keyReadable: readable, enrolled: Boolean(used && readable && legalKey.getShare()), exportedAt: SettingsRepository.get(EXPORTED_AT) || null };
}

/** The recovery key, shown to the owner after they re-type their password (checked in the handler). */
async function exportRecoveryKey() {
  await legalCloud.enroll(); // registers this PC as the holder; offline or already taken elsewhere stops here
  const key = legalKey.exportRecoveryKey();
  SettingsRepository.set(EXPORTED_AT, new Date().toISOString());
  return key;
}

module.exports = {
  RecoveryKeyRequiredError,
  hasLegalData,
  mirrorDocuments,
  backupBeside,
  backupInto,
  readKeyId,
  prepareRestore,
  restoreDocuments,
  getStatus,
  exportRecoveryKey,
  remindKeyNotSaved,
};
