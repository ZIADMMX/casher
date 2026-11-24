const { db } = require('../connection');

/**
 * Migration for Adaptive Intelligence & Telemetry tables.
 * Safe & idempotent: ensures tables and indexes exist without altering or breaking existing data.
 */
function migrateIntelligenceTables(dbInstance = db) {
  dbInstance.exec(`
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
}

module.exports = {
  migrateIntelligenceTables,
};
