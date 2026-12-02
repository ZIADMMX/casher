// A backup of the law-firm data survives the loss of the PC. The recovery code is only half of the key (the other half,
// the share, is on the license server), and that half goes once, to one new PC, after the vendor released the key.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { installFakeLegalKeyServer } = require('../helpers/fakeLegalKeyServer');

const originalUserDataDir = process.env.FOX_USER_DATA_DIR;
process.env.FOX_USER_DATA_DIR = ':memory:';
const mockRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'fox-legal-backup-'));
const mockState = { userData: path.join(mockRoot, 'pc-a'), device: 'a'.repeat(64) };
const mockDocs = new Map();
jest.mock('electron', () => ({
  app: { getPath: () => mockState.userData },
  shell: { openPath: jest.fn(async () => '') },
}));
jest.mock('../../electron/security/deviceId', () => ({ getDeviceId: () => mockState.device }));
jest.mock('../../electron/services/licenseClock.service', () => ({ getTimeEndpoint: () => 'https://fox.example.workers.dev/api/license/time' }));
jest.mock('../../electron/repositories/cases.repository', () => ({
  createDocument: (data) => { mockDocs.set(1, { id: 1, ...data }); return mockDocs.get(1); },
  getDocumentById: (id) => mockDocs.get(Number(id)),
  getDocumentVersion: () => null,
}));
const { runAllMigrations, closeDatabase } = require('../../electron/database/db');
if (originalUserDataDir === undefined) delete process.env.FOX_USER_DATA_DIR;
else process.env.FOX_USER_DATA_DIR = originalUserDataDir;

const legalKey = require('../../electron/security/legalKey');
const legalBackup = require('../../electron/services/legalBackup.service');
const documents = require('../../electron/services/caseDocuments.service');
const fieldCrypto = require('../../electron/security/fieldCrypto');

const PLAIN = Buffer.from('privileged statement, never leaves the firm unsealed');

function useMachine(name, device) {
  mockState.userData = path.join(mockRoot, name);
  mockState.device = device;
  fs.mkdirSync(mockState.userData, { recursive: true });
  legalKey._resetCache();
}

describe('legal backup', () => {
  let server;
  let source;
  let backupFile;
  let recoveryKey;
  let keyId;
  let sealedNote;

  beforeAll(async () => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
    runAllMigrations();
    server = installFakeLegalKeyServer();
    useMachine('pc-a', 'a'.repeat(64));
    source = path.join(mockRoot, 'statement.txt');
    fs.writeFileSync(source, PLAIN);
    documents.createDocument({ case_id: 7, title: 'statement', source_path: source });
    sealedNote = fieldCrypto.sealField('client phone note');
    backupFile = path.join(mockRoot, 'backup.db');
    fs.writeFileSync(backupFile, 'db placeholder');
    keyId = legalKey.getKeyId();
  });
  afterAll(() => {
    console.log.mockRestore();
    closeDatabase();
    fs.rmSync(mockRoot, { recursive: true, force: true });
  });

  it('there is no recovery code until this PC registered its key with the server', async () => {
    expect(() => legalKey.exportRecoveryKey()).toThrow(legalKey.NOT_ENROLLED);
    expect(legalBackup.getStatus().enrolled).toBe(false);
    server.offline = true;
    await expect(legalBackup.exportRecoveryKey()).rejects.toMatchObject({ code: 'OFFLINE' });
    expect(legalBackup.getStatus().exportedAt).toBeNull();
    server.offline = false;

    recoveryKey = await legalBackup.exportRecoveryKey();
    expect(recoveryKey).toMatch(/^FXR-/);
    expect(legalBackup.getStatus()).toMatchObject({ enrolled: true });
    expect(legalBackup.getStatus().exportedAt).not.toBeNull();
    expect(server.keys.get(keyId).device).toBe('a'.repeat(64));
  });

  it('the code is not the key: it differs from it and opens nothing without the server share', () => {
    const { parseRecoveryKey } = require('../../electron/security/backupCrypto');
    expect(parseRecoveryKey(recoveryKey).equals(legalKey.getLegalKey())).toBe(false);
    expect(() => legalKey.combine(recoveryKey, '0'.repeat(64), keyId)).toThrow('مش بتاع النسخة');
  });

  it('exporting again gives the same code', async () => {
    expect(await legalBackup.exportRecoveryKey()).toBe(recoveryKey);
  });

  it('a backup holds the sealed documents and the key id, never the key or the code', () => {
    expect(legalBackup.backupBeside(backupFile)).toMatchObject({ success: true, copied: 1 });
    const text = fs.readFileSync(`${backupFile}.legal.json`, 'utf8');
    expect(JSON.parse(text).keyId).toBe(keyId);
    expect(text).not.toContain(recoveryKey);
    expect(fs.existsSync(path.join(`${backupFile}.case-documents`, '.dek'))).toBe(false);
    expect(fs.existsSync(path.join(`${backupFile}.case-documents`, '.share'))).toBe(false);
    expect(legalBackup.backupBeside(backupFile)).toMatchObject({ success: true, copied: 0 });
  });

  it('on the same PC a restore needs no recovery code and no server', async () => {
    server.offline = true;
    await expect(legalBackup.prepareRestore(backupFile)).resolves.toMatchObject({ keyId, adopt: null });
    server.offline = false;
  });

  it('on a new PC the restore asks for the code, then needs the vendor release, and changes nothing meanwhile', async () => {
    useMachine('pc-b', 'b'.repeat(64));
    const ownId = legalKey.getKeyId();
    await expect(legalBackup.prepareRestore(backupFile)).rejects.toMatchObject({ code: 'RECOVERY_KEY_REQUIRED' });
    await expect(legalBackup.prepareRestore(backupFile, { recoveryKey: 'FXR-AAAA-BBBB' })).rejects.toThrow();
    await expect(legalBackup.prepareRestore(backupFile, { recoveryKey })).rejects.toMatchObject({ code: 'NOT_RELEASED' });
    server.offline = true;
    await expect(legalBackup.prepareRestore(backupFile, { recoveryKey })).rejects.toMatchObject({ code: 'OFFLINE' });
    server.offline = false;
    expect(legalKey.getKeyId()).toBe(ownId);
    expect(server.keys.get(keyId).device).toBe('a'.repeat(64));
  });

  it('once released, the new PC opens the documents and fields; the key then works on no other PC', async () => {
    server.release(keyId);
    const plan = await legalBackup.prepareRestore(backupFile, { recoveryKey });
    plan.adopt();
    expect(legalBackup.restoreDocuments(backupFile)).toBeGreaterThan(0);

    const target = path.join(mockRoot, 'restored.txt');
    documents.downloadDocument(1, target);
    expect(fs.readFileSync(target).equals(PLAIN)).toBe(true);
    expect(fieldCrypto.openField(sealedNote)).toBe('client phone note');
    expect(server.keys.get(keyId).device).toBe('b'.repeat(64));
    expect(legalKey.getShare()).not.toBeNull();

    // A second PC with the same code and the same backup is refused: the release was spent.
    useMachine('pc-c', 'c'.repeat(64));
    await expect(legalBackup.prepareRestore(backupFile, { recoveryKey })).rejects.toMatchObject({ code: 'NOT_RELEASED' });
    // The PC that took it over can still retry its own restore (a failed first attempt is not a lock-out).
    useMachine('pc-b', 'b'.repeat(64));
    await expect(legalBackup.prepareRestore(backupFile, { recoveryKey })).resolves.toMatchObject({ keyId });
  });

  it('the old PC can no longer register or take the key back', async () => {
    useMachine('pc-a', 'a'.repeat(64));
    legalKey._resetCache();
    // Its own share file is still there, but the server now says another PC holds the key.
    const { redeemShare } = require('../../electron/services/legalCloud.service');
    await expect(redeemShare(keyId)).rejects.toMatchObject({ code: 'NOT_RELEASED' });
  });

  it('an unreadable key file is never replaced by a new key', () => {
    useMachine('pc-d', 'd'.repeat(64));
    legalKey.getLegalKey();
    fs.writeFileSync(path.join(mockState.userData, 'case-documents', '.dek'), 'garbage');
    legalKey._resetCache();
    expect(() => legalKey.getLegalKey()).toThrow();
    expect(legalBackup.getStatus().keyReadable).toBe(false);
    expect(fs.readFileSync(path.join(mockState.userData, 'case-documents', '.dek'), 'utf8')).toBe('garbage');
  });
});
