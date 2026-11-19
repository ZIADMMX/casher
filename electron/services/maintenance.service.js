// Unattended upkeep so a shop that never calls support keeps working for years:
// keeps the WAL file small, keeps SQLite's query planner fresh, notices a damaged
// database or a nearly full disk while a good backup still exists, and warns the owner.
const fs = require('node:fs');
const { db } = require('../database/db');
const { logError } = require('./logger.service');
const NotificationsService = require('./notifications.service');

const MIN_FREE_BYTES = 500 * 1024 * 1024;

function freeBytes(dir) {
  try {
    const s = fs.statfsSync(dir);
    return s.bavail * s.bsize;
  } catch {
    return null; // shortcut: unknown on this platform, skip the disk check
  }
}

// Runs every step; one failing never stops the others. Returns what it found.
function runMaintenance({ dbDir } = {}) {
  const result = { checkpointed: false, optimized: false, healthy: true, lowDisk: false };

  try {
    // Unlike the PASSIVE checkpoint at shutdown, TRUNCATE also resets the file, so it cannot grow for months.
    db.pragma('wal_checkpoint(TRUNCATE)');
    result.checkpointed = true;
  } catch (err) { logError('MaintenanceCheckpoint', err); }

  try {
    db.pragma('optimize');
    result.optimized = true;
  } catch (err) { logError('MaintenanceOptimize', err); }

  try {
    result.healthy = db.pragma('quick_check', { simple: true }) === 'ok';
  } catch (err) {
    result.healthy = false;
    logError('MaintenanceQuickCheck', err);
  }
  if (!result.healthy) {
    NotificationsService.notify({
      type: 'danger', title: 'قاعدة البيانات تحتاج فحص',
      message: 'الفحص الذاتي لقاعدة البيانات لقى مشكلة. خد نسخة احتياطية الآن وتواصل مع الدعم قبل ما تكمل شغل.',
    });
  }

  const free = dbDir ? freeBytes(dbDir) : null;
  if (free !== null && free < MIN_FREE_BYTES) {
    result.lowDisk = true;
    NotificationsService.notify({
      type: 'warning', title: 'مساحة القرص قاربت تخلص',
      message: 'المساحة الفاضية أقل من 500 ميجا، وكده النسخ الاحتياطي والحفظ ممكن يفشل. فضّي مساحة.',
    });
  }

  return result;
}

module.exports = { runMaintenance };
