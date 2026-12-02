// Seals single sensitive values (national id, power-of-attorney number, case notes) inside the database
// with the legal key (security/legalKey.js), so a backup can be opened on another PC with the recovery key.
// Values sealed earlier by the vault itself (enc:ss: / enc:gcm:) and plain values still read back as they are.
const crypto = require('node:crypto');
const { decryptSecret } = require('./vault');
const { getLegalKey } = require('./legalKey');
const { logWarn } = require('../services/logger.service');

const PREFIX = 'enc:lk:';
const isCurrent = (value) => typeof value === 'string' && value.startsWith(PREFIX);
const isLegacy = (value) => typeof value === 'string' && (value.startsWith('enc:ss:') || value.startsWith('enc:gcm:'));
const isSealed = (value) => isCurrent(value) || isLegacy(value);

function openField(value) {
  if (isLegacy(value)) return decryptSecret(value);
  if (!isCurrent(value)) return value;
  const [iv, tag, body] = value.slice(PREFIX.length).split(':');
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', getLegalKey(), Buffer.from(iv, 'hex'));
    decipher.setAuthTag(Buffer.from(tag, 'hex'));
    return Buffer.concat([decipher.update(Buffer.from(body, 'hex')), decipher.final()]).toString('utf8');
  } catch (error) {
    logWarn('Could not open a sealed legal field:', error.message);
    return null;
  }
}

/** Empty values stay empty, so "no value" is still a NULL in the table. A legacy-sealed value is re-sealed with the legal key. */
function sealField(value) {
  if (value === null || value === undefined || value === '') return value;
  if (isCurrent(value)) return value;
  const plain = isLegacy(value) ? openField(value) : String(value);
  if (plain === null) return value; // unreadable legacy value: keep it rather than lose it
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getLegalKey(), iv);
  const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return `${PREFIX}${iv.toString('hex')}:${cipher.getAuthTag().toString('hex')}:${body.toString('hex')}`;
}

function openFields(row, keys) {
  if (!row) return row;
  const out = { ...row };
  for (const key of keys) if (key in out) out[key] = openField(out[key]);
  return out;
}

/** The national id sits inside the legal_profile JSON text of a customer. */
function sealProfileJson(json) {
  let profile;
  try { profile = JSON.parse(json); } catch { return json; }
  if (profile && profile.national_id) profile.national_id = sealField(profile.national_id);
  return JSON.stringify(profile);
}

function openProfileJson(json) {
  if (typeof json !== 'string' || !json.includes('enc:')) return json;
  try {
    const profile = JSON.parse(json);
    profile.national_id = openField(profile.national_id) || undefined;
    return JSON.stringify(profile);
  } catch {
    return json;
  }
}

function openCustomer(row) {
  return row && row.legal_profile ? { ...row, legal_profile: openProfileJson(row.legal_profile) } : row;
}

module.exports = { sealField, openField, openFields, sealProfileJson, openProfileJson, openCustomer, isSealed, isCurrent };
