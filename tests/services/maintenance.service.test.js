const { initDatabase } = require('../../electron/database/db');
initDatabase();

const { runMaintenance } = require('../../electron/services/maintenance.service');

describe('maintenance service', () => {
  test('runs checkpoint, optimize and health check on a healthy database', () => {
    const r = runMaintenance();
    expect(r).toMatchObject({ optimized: true, healthy: true, lowDisk: false });
  });

  test('does not flag low disk when the folder is unknown', () => {
    expect(runMaintenance({ dbDir: 'Z:\\does-not-exist' }).lowDisk).toBe(false);
  });
});
