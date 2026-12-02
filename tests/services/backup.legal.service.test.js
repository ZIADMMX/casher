// The real backup and restore flow with case documents: a restore on a new PC asks for the recovery key first and
// changes nothing until it is right.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Database = require('better-sqlite3');
const { installFakeLegalKeyServer } = require('../helpers/fakeLegalKeyServer');

const mockRoot = path.join(os.tmpdir(), `fox-backup-legal-${process.pid}`);
const mockState = { userData: path.join(mockRoot, 'pc-a'), device: 'a'.repeat(64) };
const mockDbPath = path.join(mockRoot, 'live', 'shop.db');
const CORE = 'CREATE TABLE users (id INTEGER PRIMARY KEY); CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT); CREATE TABLE sales (id INTEGER PRIMARY KEY);';

jest.mock('electron', () => ({
  dialog: { showSaveDialogSync: jest.fn(), showOpenDialogSync: jest.fn() },
  app: { relaunch: jest.fn(), exit: jest.fn(), getPath: jest.fn(() => mockState.userData) },
  shell: { openPath: jest.fn() },
}));
jest.mock('../../electron/database/db', () => ({
  db: {
    prepare: () => ({ get: () => ({ 1: 1 }) }), // "there are cases": the legal part of the backup applies
    backup: jest.fn(async (dest) => {
      const Local = require('better-sqlite3');
      const source = new Local(mockDbPath);
      try { await source.backup(dest); } finally { source.close(); }
    }),
  },
  dbPath: mockDbPath,
  closeDatabase: jest.fn(),
}));
jest.mock('../../electron/security/deviceId', () => ({ getDeviceId: () => mockState.device }));
jest.mock('../../electron/services/licenseClock.service', () => ({ getTimeEndpoint: () => 'https://fox.example.workers.dev/api/license/time' }));
jest.mock('../../electron/services/logger.service', () => ({ logError: jest.fn(), logWarn: jest.fn() }));
jest.mock('../../electron/repositories/settings.repository', () => ({ get: jest.fn(() => null), set: jest.fn() }));
jest.mock('../../electron/services/session.service', () => ({ rotateSecret: jest.fn() }));

const legalKey = require('../../electron/security/legalKey');
const backupService = require('../../electron/services/backup.service');
const legalBackup = require('../../electron/services/legalBackup.service');

function sealedFile(machine, name, bytes) {
  const dir = path.join(mockRoot, machine, 'case-documents', 'case-1');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), bytes);
}
function useMachine(name, device) {
  mockState.userData = path.join(mockRoot, name);
  mockState.device = device;
  fs.mkdirSync(mockState.userData, { recursive: true });
  legalKey._resetCache();
}

describe('backup and restore with the law-firm documents', () => {
  let recoveryKey;
  let backupFile;
  let server;

  beforeAll(async () => {
    fs.mkdirSync(path.dirname(mockDbPath), { recursive: true });
    const live = new Database(mockDbPath);
    live.exec(`${CORE} INSERT INTO settings VALUES ('who', 'pc-a')`);
    live.close();
    server = installFakeLegalKeyServer();
    useMachine('pc-a', 'a'.repeat(64));
    sealedFile('pc-a', 'doc1.pdf', Buffer.from('FXE1-sealed-bytes'));
    recoveryKey = await legalBackup.exportRecoveryKey();
    backupFile = path.join(mockRoot, 'manual.db');
    const result = await backupService.backupNow(backupFile);
    expect(result).toMatchObject({ success: true, legal: { success: true, copied: 1 } });
  });
  afterAll(() => fs.rmSync(mockRoot, { recursive: true, force: true }));

  test('the backup carries the documents and the key id, not the key', () => {
    expect(fs.existsSync(path.join(`${backupFile}.case-documents`, 'case-1', 'doc1.pdf'))).toBe(true);
    const info = JSON.parse(fs.readFileSync(`${backupFile}.legal.json`, 'utf8'));
    expect(info.keyId).toBe(legalKey.getKeyId());
    expect(fs.readFileSync(`${backupFile}.legal.json`, 'utf8')).not.toContain(recoveryKey);
  });

  test('on a new PC the restore stops for the recovery key and the live database is untouched', async () => {
    useMachine('pc-b', 'b'.repeat(64));
    const { closeDatabase } = require('../../electron/database/db');
    await expect(backupService.restoreDatabase(backupFile)).rejects.toMatchObject({ code: 'RECOVERY_KEY_REQUIRED' });
    await expect(backupService.restoreDatabase(backupFile, { recoveryKey: 'FXR-AAAA-BBBB-CCCC' })).rejects.toThrow();
    // The right code is still refused until the vendor released the key.
    await expect(backupService.restoreDatabase(backupFile, { recoveryKey })).rejects.toMatchObject({ code: 'NOT_RELEASED' });
    expect(closeDatabase).not.toHaveBeenCalled();
  });

  test('once released, the database, the documents and the key come back on the new PC', async () => {
    useMachine('pc-b', 'b'.repeat(64));
    server.release([...server.keys.keys()][0]);
    const result = await backupService.restoreDatabase(backupFile, { recoveryKey });
    expect(result.success).toBe(true);
    expect(fs.existsSync(path.join(mockRoot, 'pc-b', 'case-documents', 'case-1', 'doc1.pdf'))).toBe(true);
    legalKey._resetCache();
    expect(legalKey.exportRecoveryKey()).toBe(recoveryKey);
    // The next PC with the same code is refused: the release was spent.
    useMachine('pc-c', 'c'.repeat(64));
    await expect(backupService.restoreDatabase(backupFile, { recoveryKey })).rejects.toMatchObject({ code: 'NOT_RELEASED' });
  });

  test('a backup of a shop with no law-firm data gets no legal files', async () => {
    const { db } = require('../../electron/database/db');
    const original = db.prepare;
    db.prepare = () => ({ get: () => undefined });
    useMachine('pc-e', 'e'.repeat(64)); // no case-documents folder either
    const plain = path.join(mockRoot, 'plain.db');
    const result = await backupService.backupNow(plain);
    db.prepare = original;
    expect(result.legal).toBeUndefined();
    expect(fs.existsSync(`${plain}.legal.json`)).toBe(false);
  });
});
