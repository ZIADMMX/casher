const Database = require('better-sqlite3');
const { db } = require('../../electron/database/db');
const {
  acquireKey,
  completeKey,
  releaseKey,
  computeHash,
} = require('../../electron/services/idempotency.service');

describe('Race Conditions & Idempotency Key Hardening', () => {
  let inMemoryDb;

  beforeEach(() => {
    try {
      db.prepare("DELETE FROM idempotency_keys WHERE idempotency_key LIKE 'test-%'").run();
    } catch {
      void 0;
    }

    inMemoryDb = new Database(':memory:');
    inMemoryDb.exec(`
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

      CREATE TABLE IF NOT EXISTS customers (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          loyalty_points INTEGER DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS loyalty_ledger (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          customer_id INTEGER NOT NULL,
          sale_id INTEGER,
          points INTEGER NOT NULL,
          reason TEXT NOT NULL,
          base_amount REAL,
          balance_after INTEGER,
          note TEXT,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS customer_subscriptions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          customer_id INTEGER NOT NULL,
          package_type TEXT NOT NULL,
          remaining_credits INTEGER DEFAULT 0,
          status TEXT NOT NULL DEFAULT 'active'
      );
    `);
  });

  afterEach(() => {
    inMemoryDb.close();
  });

  describe('Idempotency Service Unit Tests', () => {
    test('computes deterministic SHA-256 hashes for equivalent payloads regardless of key order', () => {
      const payload1 = { items: [{ id: 1, qty: 2 }], total: 100, note: 'order' };
      const payload2 = { note: 'order', total: 100, items: [{ id: 1, qty: 2 }] };
      expect(computeHash(payload1)).toBe(computeHash(payload2));
    });

    test('replays completed response without re-executing transaction', () => {
      const key = 'test-idempotency-key-1';
      const payload = { amount: 500, customerId: 10 };
      const originalResult = { saleId: 999, total: 500, status: 'success' };

      // First call: acquires key
      const firstCheck = acquireKey(key, { payload });
      expect(firstCheck.active).toBe(true);
      expect(firstCheck.isReplay).toBe(false);

      // Mark completed
      completeKey(key, originalResult);

      // Second call: exact same key and payload replays response
      const secondCheck = acquireKey(key, { payload });
      expect(secondCheck.active).toBe(true);
      expect(secondCheck.isReplay).toBe(true);
      expect(secondCheck.response).toEqual(originalResult);
    });

    test('rejects re-use of same idempotency key with different payload (Payload Mismatch)', () => {
      const key = 'test-idempotency-key-2';
      const payload1 = { amount: 500 };
      const payload2 = { amount: 1000 };

      acquireKey(key, { payload: payload1 });
      completeKey(key, { saleId: 123 });

      expect(() => {
        acquireKey(key, { payload: payload2 });
      }).toThrow('مفتاح منع التكرار (Idempotency Key) تم استخدامه مسبقاً لطلب مختلف');
    });

    test('blocks concurrent in-flight requests with HTTP 409 Conflict', () => {
      const key = 'test-idempotency-key-concurrent';
      const payload = { amount: 200 };

      // First worker acquires lock
      const lock1 = acquireKey(key, { payload });
      expect(lock1.active).toBe(true);

      // Concurrent second worker tries to acquire lock while in_flight
      expect(() => {
        acquireKey(key, { payload });
      }).toThrow('العملية قيد المعالجة بالفعل من جهاز أو طلب متزامن آخر. يرجى الانتظار.');

      // Release key on failure allows subsequent attempt
      releaseKey(key);
      const lock2 = acquireKey(key, { payload });
      expect(lock2.active).toBe(true);
    });
  });

  describe('Atomic Operations against Race Conditions (TOCTOU)', () => {
    test('atomic loyalty point deduction prevents negative balance and double-spending', () => {
      // Setup customer with 100 points
      inMemoryDb.prepare("INSERT INTO customers (id, name, loyalty_points) VALUES (1, 'Test User', 100)").run();

      const deductPointsAtomic = (customerId, points) => {
        return inMemoryDb.transaction(() => {
          const result = inMemoryDb.prepare(`
            UPDATE customers
            SET loyalty_points = loyalty_points - ?
            WHERE id = ? AND loyalty_points >= ?
          `).run(points, customerId, points);

          if (result.changes === 0) {
            throw new Error('رصيد نقاط الولاء غير كافٍ أو تم استخدامه في عملية أخرى بالتزامن');
          }

          const balance = inMemoryDb.prepare('SELECT loyalty_points FROM customers WHERE id = ?').get(customerId).loyalty_points;
          inMemoryDb.prepare(`
            INSERT INTO loyalty_ledger (customer_id, points, reason, balance_after)
            VALUES (?, ?, 'redeem', ?)
          `).run(customerId, -points, balance);

          return balance;
        })();
      };

      // First deduction of 100 points succeeds
      const balance1 = deductPointsAtomic(1, 100);
      expect(balance1).toBe(0);

      // Second concurrent deduction of 100 points fails immediately (Zero changes)
      expect(() => {
        deductPointsAtomic(1, 100);
      }).toThrow('رصيد نقاط الولاء غير كافٍ أو تم استخدامه في عملية أخرى بالتزامن');

      // Final balance is strictly 0 and never negative
      const finalCustomer = inMemoryDb.prepare('SELECT loyalty_points FROM customers WHERE id = 1').get();
      expect(finalCustomer.loyalty_points).toBe(0);
    });

    test('atomic subscription credit deduction prevents session overdraw', () => {
      // Setup subscription with 1 session remaining
      inMemoryDb.prepare(`
        INSERT INTO customer_subscriptions (id, customer_id, package_type, remaining_credits, status)
        VALUES (1, 10, 'session_based', 1, 'active')
      `).run();

      const consumeCreditAtomic = (subId, credits) => {
        return inMemoryDb.transaction(() => {
          const result = inMemoryDb.prepare(`
            UPDATE customer_subscriptions
            SET remaining_credits = remaining_credits - ?,
                status = CASE
                  WHEN package_type = 'session_based' AND remaining_credits - ? = 0 THEN 'depleted'
                  ELSE status
                END
            WHERE id = ? AND status = 'active'
              AND (package_type != 'session_based' OR remaining_credits >= ?)
          `).run(credits, credits, subId, credits);

          if (result.changes === 0) {
            throw new Error('تعذر خصم الجلسات: رصيد الاشتراك غير كافٍ أو حالته لم تعد نشطة');
          }

          return inMemoryDb.prepare('SELECT remaining_credits, status FROM customer_subscriptions WHERE id = ?').get(subId);
        })();
      };

      // First worker uses the last session
      const subAfter1 = consumeCreditAtomic(1, 1);
      expect(subAfter1.remaining_credits).toBe(0);
      expect(subAfter1.status).toBe('depleted');

      // Second concurrent worker attempts to use session on depleted subscription: immediately rejected
      expect(() => {
        consumeCreditAtomic(1, 1);
      }).toThrow('تعذر خصم الجلسات: رصيد الاشتراك غير كافٍ أو حالته لم تعد نشطة');
    });
  });
});
