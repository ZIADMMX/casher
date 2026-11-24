/**
 * Kashiear POS - High-Performance Idempotency Service
 * Prevents duplicate transactions, double spending, and race conditions (TOCTOU).
 */

const crypto = require('node:crypto');
const { db } = require('../database/db');

function initIdempotencyTable() {
  if (!db || typeof db.exec !== 'function') return;
  db.exec(`
    CREATE TABLE IF NOT EXISTS idempotency_keys (
        idempotency_key TEXT PRIMARY KEY,
        user_id INTEGER,
        action_type TEXT NOT NULL DEFAULT 'financial_tx',
        request_hash TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('in_flight', 'completed', 'failed')),
        response_json TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        completed_at DATETIME
    );
    CREATE INDEX IF NOT EXISTS idx_idempotency_created ON idempotency_keys(created_at);
  `);
}

// Auto-initialize table on load
initIdempotencyTable();

function computeHash(payload) {
  try {
    const serialized = JSON.stringify(payload || {}, Object.keys(payload || {}).sort());
    return crypto.createHash('sha256').update(serialized).digest('hex');
  } catch {
    return crypto.createHash('sha256').update(String(payload || '')).digest('hex');
  }
}

/**
 * Acquire an idempotency key.
 *
 * @param {string|null} key Idempotency key from client
 * @param {Object} options
 * @param {number} [options.userId]
 * @param {string} [options.actionType='sale']
 * @param {any} [options.payload]
 * @param {number} [options.timeoutSec=30]
 * @returns {{ active: boolean, isReplay: boolean, response?: any }}
 */
function acquireKey(key, { userId = null, actionType = 'sale', payload = null, timeoutSec = 30 } = {}) {
  if (!key || typeof key !== 'string' || !key.trim() || !db || typeof db.prepare !== 'function') {
    return { active: false, isReplay: false };
  }

  const cleanKey = key.trim().slice(0, 255);
  const requestHash = computeHash(payload);

  const existing = db.prepare('SELECT * FROM idempotency_keys WHERE idempotency_key = ?').get(cleanKey);

  if (existing) {
    if (existing.status === 'completed') {
      if (existing.request_hash !== requestHash) {
        const error = new Error('مفتاح منع التكرار (Idempotency Key) تم استخدامه مسبقاً لطلب مختلف');
        error.statusCode = 422;
        error.code = 'IDEMPOTENCY_PAYLOAD_MISMATCH';
        throw error;
      }

      let parsedResponse = null;
      try {
        parsedResponse = JSON.parse(existing.response_json);
      } catch {
        parsedResponse = { error: 'استجابة سابقة غير صالحة' };
      }

      return {
        active: true,
        isReplay: true,
        response: parsedResponse,
      };
    }

    if (existing.status === 'in_flight') {
      let createdAt = Date.now();
      if (existing.created_at) {
        const iso = String(existing.created_at).includes('T')
          ? existing.created_at
          : String(existing.created_at).replace(' ', 'T') + 'Z';
        const parsed = new Date(iso).getTime();
        if (!Number.isNaN(parsed)) createdAt = parsed;
      }
      const ageMs = Math.max(0, Date.now() - createdAt);
      if (ageMs < timeoutSec * 1000) {
        const error = new Error('العملية قيد المعالجة بالفعل من جهاز أو طلب متزامن آخر. يرجى الانتظار.');
        error.statusCode = 409;
        error.code = 'IDEMPOTENCY_IN_FLIGHT';
        throw error;
      }

      // Expired in-flight row: remove stale row so retry can proceed
      db.prepare('DELETE FROM idempotency_keys WHERE idempotency_key = ?').run(cleanKey);
    } else if (existing.status === 'failed') {
      // Allow retry after failed previous attempt
      db.prepare('DELETE FROM idempotency_keys WHERE idempotency_key = ?').run(cleanKey);
    }
  }

  // Attempt to acquire lock atomically
  try {
    db.prepare(`
      INSERT INTO idempotency_keys (idempotency_key, user_id, action_type, request_hash, status)
      VALUES (?, ?, ?, ?, 'in_flight')
    `).run(cleanKey, userId, actionType, requestHash);
    return { active: true, isReplay: false };
  } catch (err) {
    if (err.message?.includes('UNIQUE') || err.message?.includes('PRIMARY')) {
      const error = new Error('العملية قيد المعالجة بالفعل من جهاز أو طلب متزامن آخر. يرجى الانتظار.');
      error.statusCode = 409;
      error.code = 'IDEMPOTENCY_CONCURRENT_RACE';
      throw error;
    }
    throw err;
  }
}

/**
 * Mark idempotency key as completed and record response.
 */
function completeKey(key, response) {
  if (!key || typeof key !== 'string' || !db || typeof db.prepare !== 'function') return;
  const cleanKey = key.trim();
  const responseJson = JSON.stringify(response ?? null);

  db.prepare(`
    UPDATE idempotency_keys
    SET status = 'completed', response_json = ?, completed_at = CURRENT_TIMESTAMP
    WHERE idempotency_key = ?
  `).run(responseJson, cleanKey);
}

/**
 * Release/fail idempotency key on transaction failure so client can retry.
 */
function releaseKey(key) {
  if (!key || typeof key !== 'string' || !db || typeof db.prepare !== 'function') return;
  const cleanKey = key.trim();

  db.prepare(`
    DELETE FROM idempotency_keys
    WHERE idempotency_key = ? AND status = 'in_flight'
  `).run(cleanKey);
}

/**
 * Clean up old keys older than retention period (default 7 days).
 */
function cleanupOldKeys(maxAgeDays = 7) {
  if (!db || typeof db.prepare !== 'function') return;
  db.prepare(`
    DELETE FROM idempotency_keys
    WHERE created_at < datetime('now', '-' || ? || ' days')
  `).run(maxAgeDays);
}

module.exports = {
  initIdempotencyTable,
  acquireKey,
  completeKey,
  releaseKey,
  cleanupOldKeys,
  computeHash,
};
