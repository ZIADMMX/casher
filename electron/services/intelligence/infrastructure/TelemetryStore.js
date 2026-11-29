let defaultDb = null;
try {
  defaultDb = require('../../../database/connection').db;
} catch {
  defaultDb = null;
}
const { logWarn } = require('../../logger.service');
const { transactionOf } = require('../../../database/transaction');

/**
 * TelemetryStore
 * Infrastructure layer for storing and querying admin interaction logs.
 * Designed to be fail-safe, non-blocking, and cleanly testable via dependency injection.
 */
class TelemetryStore {
  /**
   * @param {Object} [options]
   * @param {import('better-sqlite3').Database} [options.db]
   */
  constructor({ db = defaultDb } = {}) {
    this.db = db;
    this._insertStmt = null;
    this._ensureTable();
  }

  _ensureTable() {
    if (!this.db) return;
    try {
      this.db.exec(`
        CREATE TABLE IF NOT EXISTS admin_telemetry_events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER,
            action_type TEXT NOT NULL,
            entity_type TEXT,
            entity_id TEXT,
            metadata_json TEXT DEFAULT '{}',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_telemetry_user_action 
          ON admin_telemetry_events(user_id, action_type);
        CREATE INDEX IF NOT EXISTS idx_telemetry_created_at 
          ON admin_telemetry_events(created_at);
        CREATE INDEX IF NOT EXISTS idx_telemetry_action_type 
          ON admin_telemetry_events(action_type);
      `);
    } catch {}
  }

  get insertStmt() {
    if (!this._insertStmt && this.db) {
      this._insertStmt = this.db.prepare(`
        INSERT INTO admin_telemetry_events (
          user_id, action_type, entity_type, entity_id, metadata_json, created_at
        ) VALUES (?, ?, ?, ?, ?, COALESCE(?, CURRENT_TIMESTAMP))
      `);
    }
    return this._insertStmt;
  }

  /**
   * Safely record a telemetry event.
   * Guaranteed never to throw or disrupt host processes.
   *
   * @param {Object} event
   * @param {number|null} [event.userId]
   * @param {string} event.actionType
   * @param {string} [event.entityType]
   * @param {string|number} [event.entityId]
   * @param {Object} [event.metadata]
   * @param {string} [event.timestamp] ISO String or SQLite datetime
   * @returns {boolean} Whether event was recorded successfully
   */
  recordEvent(event) {
    if (!event || typeof event.actionType !== 'string' || !event.actionType.trim()) {
      return false;
    }

    try {
      const userId = event.userId != null ? Number(event.userId) : null;
      const actionType = event.actionType.trim();
      const entityType = event.entityType ? String(event.entityType).trim() : null;
      const entityId = event.entityId != null ? String(event.entityId) : null;
      const metadataJson = event.metadata ? JSON.stringify(event.metadata) : '{}';
      const timestamp = event.timestamp || null;

      this.insertStmt.run(userId, actionType, entityType, entityId, metadataJson, timestamp);
      return true;
    } catch (err) {
      // Defensive logging: Fail-safe guarantee
      logWarn('[TelemetryStore] Failed to record event:', err?.message || err);
      return false;
    }
  }

  /**
   * Batch recording of multiple events inside a single transaction for efficiency
   * @param {Array<Object>} events
   * @returns {number} count of successfully inserted events
   */
  recordEventsBatch(events) {
    if (!Array.isArray(events) || events.length === 0) return 0;

    try {
      const insert = this.insertStmt;
      const insertMany = transactionOf(this.db).wrap((batch) => {
        let count = 0;
        for (const ev of batch) {
          if (!ev || typeof ev.actionType !== 'string') continue;
          const userId = ev.userId != null ? Number(ev.userId) : null;
          const actionType = ev.actionType.trim();
          const entityType = ev.entityType ? String(ev.entityType).trim() : null;
          const entityId = ev.entityId != null ? String(ev.entityId) : null;
          const metadataJson = ev.metadata ? JSON.stringify(ev.metadata) : '{}';
          const timestamp = ev.timestamp || null;

          insert.run(userId, actionType, entityType, entityId, metadataJson, timestamp);
          count++;
        }
        return count;
      });

      return insertMany(events);
    } catch (err) {
      logWarn('[TelemetryStore] Batch recording failed:', err?.message || err);
      return 0;
    }
  }

  /**
   * Retrieve recent raw events
   */
  getRecentEvents({ userId = null, actionType = null, limit = 500, since = null } = {}) {
    try {
      const conditions = [];
      const params = [];

      if (userId != null) {
        conditions.push('user_id = ?');
        params.push(userId);
      }
      if (actionType) {
        conditions.push('action_type = ?');
        params.push(actionType);
      }
      if (since) {
        conditions.push('created_at >= ?');
        params.push(since);
      }

      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const query = `
        SELECT id, user_id, action_type, entity_type, entity_id, metadata_json, created_at
        FROM admin_telemetry_events
        ${whereClause}
        ORDER BY created_at DESC, id DESC
        LIMIT ?
      `;
      params.push(Math.max(1, Math.min(limit, 5000)));

      const rows = this.db.prepare(query).all(...params);
      return rows.map((r) => {
        let metadata = {};
        try {
          metadata = JSON.parse(r.metadata_json || '{}');
        } catch {}
        return {
          id: r.id,
          userId: r.user_id,
          actionType: r.action_type,
          entityType: r.entity_type,
          entityId: r.entity_id,
          metadata,
          createdAt: r.created_at,
        };
      });
    } catch (err) {
      logWarn('[TelemetryStore] getRecentEvents failed:', err?.message || err);
      return [];
    }
  }

  /**
   * Extract sequential action pairs (A -> B) within a time window for Markov transition training
   * @param {Object} options
   * @param {number|null} [options.userId]
   * @param {number} [options.maxIntervalSeconds]
   * @param {number} [options.limit]
   */
  getSequentialPairs({ userId = null, maxIntervalSeconds = 300, limit = 1000 } = {}) {
    try {
      const userCondition = userId != null ? 'AND e1.user_id = ?' : '';
      const query = `
        SELECT 
          e1.action_type AS from_action,
          e2.action_type AS to_action,
          (strftime('%s', e2.created_at) - strftime('%s', e1.created_at)) AS duration_seconds
        FROM admin_telemetry_events e1
        JOIN admin_telemetry_events e2 
          ON e2.id = (
            SELECT id FROM admin_telemetry_events 
            WHERE id > e1.id 
              ${userId != null ? 'AND user_id = e1.user_id' : ''}
            ORDER BY id ASC 
            LIMIT 1
          )
        WHERE (strftime('%s', e2.created_at) - strftime('%s', e1.created_at)) BETWEEN 0 AND ?
          ${userCondition}
        ORDER BY e1.id DESC
        LIMIT ?
      `;

      const params = [maxIntervalSeconds];
      if (userId != null) params.push(userId);
      params.push(Math.max(1, Math.min(limit, 5000)));

      return this.db.prepare(query).all(...params);
    } catch (err) {
      logWarn('[TelemetryStore] getSequentialPairs failed:', err?.message || err);
      return [];
    }
  }

  /**
   * Retrieve history of numeric metadata values (e.g. amount, discount, quantity)
   * for statistical anomaly detection.
   *
   * @param {Object} options
   * @param {string} options.actionType
   * @param {string} [options.entityType]
   * @param {string} [options.metricField='amount']
   * @param {number} [options.limit=100]
   * @returns {Array<number>} list of historical numeric values
   */
  getNumericHistory({ actionType, entityType = null, metricField = 'amount', limit = 100 } = {}) {
    if (!actionType) return [];

    try {
      const conditions = ['action_type = ?'];
      const params = [actionType];

      if (entityType) {
        conditions.push('entity_type = ?');
        params.push(entityType);
      }

      const query = `
        SELECT json_extract(metadata_json, '$.' || ?) AS metric_val
        FROM admin_telemetry_events
        WHERE ${conditions.join(' AND ')}
          AND json_extract(metadata_json, '$.' || ?) IS NOT NULL
        ORDER BY created_at DESC, id DESC
        LIMIT ?
      `;

      const rows = this.db.prepare(query).all(metricField, ...params, metricField, limit);
      return rows
        .map((r) => Number(r.metric_val))
        .filter((val) => typeof val === 'number' && !Number.isNaN(val) && Number.isFinite(val));
    } catch (err) {
      logWarn('[TelemetryStore] getNumericHistory failed:', err?.message || err);
      return [];
    }
  }

  /**
   * Prune old events to keep database size healthy and performant
   * @param {Object} [options]
   * @param {number} [options.retentionDays=90]
   * @param {number} [options.maxRecords=50000]
   */
  prune({ retentionDays = 90, maxRecords = 50000 } = {}) {
    try {
      // 1. Delete older than retention days
      this.db
        .prepare(`
        DELETE FROM admin_telemetry_events
        WHERE created_at < datetime('now', '-' || ? || ' days')
      `)
        .run(Math.max(1, retentionDays));

      // 2. Cap total records
      const totalCount = this.db
        .prepare('SELECT COUNT(*) AS total FROM admin_telemetry_events')
        .get().total;

      if (totalCount > maxRecords) {
        const excess = totalCount - maxRecords;
        this.db
          .prepare(`
          DELETE FROM admin_telemetry_events
          WHERE id IN (
            SELECT id FROM admin_telemetry_events
            ORDER BY id ASC
            LIMIT ?
          )
        `)
          .run(excess);
      }

      return true;
    } catch (err) {
      logWarn('[TelemetryStore] Pruning failed:', err?.message || err);
      return false;
    }
  }
}

module.exports = { TelemetryStore };
