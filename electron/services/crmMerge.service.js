const repo = require('../repositories/crm/merge');
const crmCache = require('./crm.cache');

const digits = (value) => String(value ?? '').replace(/\D/g, '');
// The last 10 digits, so "+20 100 123 4567" and "0100 123 4567" meet; too-short numbers never match.
const phoneKey = (value) => (digits(value).length >= 7 ? `p:${digits(value).slice(-10)}` : null);
const emailKey = (value) => {
  const email = String(value ?? '').trim().toLowerCase();
  return email.includes('@') ? `e:${email}` : null;
};

/** The keys a new contact would collide on, used by the import to skip rows that already exist. */
function contactKeys(phone, email) {
  return [phoneKey(phone), emailKey(email)].filter(Boolean);
}

function kindOf(value) {
  if (value !== 'customer' && value !== 'lead') throw new Error('نوع السجل غير صحيح');
  return value;
}

function positiveInt(value, label) {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1) throw new Error(`${label} غير صحيح`);
  return id;
}

/** Why a group matched, and the shared value to show: a phone if any two share one, else an email. */
function matchOf(group) {
  const phones = new Map();
  const emails = new Map();
  for (const record of group) {
    const phone = phoneKey(record.phone);
    const email = emailKey(record.email);
    if (phone) phones.set(phone, [...(phones.get(phone) || []), record]);
    if (email) emails.set(email, [...(emails.get(email) || []), record]);
  }
  const phone = [...phones.values()].find((list) => list.length > 1);
  if (phone) return { reason: 'phone', key: phone[0].phone };
  const email = [...emails.values()].find((list) => list.length > 1);
  return { reason: 'email', key: email ? email[0].email : '' };
}

/** Groups records that share a phone or an email; two records linked through different keys land in one group. */
function findDuplicates(kind) {
  const records = repo.listRecords(kindOf(kind));
  const parent = new Map(records.map((record) => [record.id, record.id]));
  const find = (id) => {
    while (parent.get(id) !== id) { parent.set(id, parent.get(parent.get(id))); id = parent.get(id); }
    return id;
  };
  const owner = new Map();
  for (const record of records) {
    for (const key of contactKeys(record.phone, record.email)) {
      if (owner.has(key)) parent.set(find(record.id), find(owner.get(key)));
      else owner.set(key, record.id);
    }
  }
  const groups = new Map();
  for (const record of records) {
    const root = find(record.id);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(record);
  }
  return [...groups.values()].filter((group) => group.length > 1).map((group) => ({ ...matchOf(group), records: group }));
}

function preview(data) {
  if (!data || typeof data !== 'object') throw new Error('بيانات الدمج غير صحيحة');
  const kind = kindOf(data.kind);
  const keepId = positiveInt(data.keep_id, 'السجل المُبقى');
  if (!Array.isArray(data.drop_ids) || data.drop_ids.length === 0 || data.drop_ids.length > 50) throw new Error('اختار سجلات للدمج');
  const dropIds = [...new Set(data.drop_ids.map((id) => positiveInt(id, 'السجل المدموج')))];
  if (dropIds.includes(keepId)) throw new Error('اختار سجلين مختلفين للدمج');
  return repo.previewMerge(kind, keepId, dropIds);
}

function merge(data, userId) {
  if (!data || typeof data !== 'object') throw new Error('بيانات الدمج غير صحيحة');
  const kind = kindOf(data.kind);
  const keepId = positiveInt(data.keep_id, 'السجل المُبقى');
  const dropId = positiveInt(data.drop_id, 'السجل المدموج');
  if (keepId === dropId) throw new Error('اختار سجلين مختلفين للدمج');
  const merged = repo.mergeRecords(kind, keepId, dropId, userId);
  crmCache.invalidate();
  return merged;
}

module.exports = { findDuplicates, preview, merge, contactKeys };
