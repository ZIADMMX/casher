const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const os = require('node:os');
const { app, shell } = require('electron');
const { getLegalKey } = require('../security/legalKey');
const casesRepository = require('../repositories/cases.repository');

const OPEN_COPY_LIFETIME_MS = 2 * 60 * 1000;
const MAX_FILE_SIZE = 25 * 1024 * 1024;
const ALLOWED_EXTENSIONS = new Set([
  '.csv', '.doc', '.docx', '.jpeg', '.jpg', '.pdf', '.png', '.rtf', '.txt', '.xls', '.xlsx',
]);

// Archived files are sealed with AES-256-GCM: MAGIC | iv(12) | tag(16) | ciphertext.
// The key is the legal key (security/legalKey.js), the same one that seals the sensitive database columns.
// shortcut: a file is read whole into memory (25 MB cap), upgrade to streams if the cap is raised.
const MAGIC = Buffer.from('FXE1');
let migrated = false;

function getStorageDirectory() {
  if (!app?.getPath) throw new Error('مساحة تخزين مستندات القضايا غير متاحة');
  return path.resolve(app.getPath('userData'), 'case-documents');
}

function seal(plain) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getLegalKey(), iv);
  const body = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([MAGIC, iv, cipher.getAuthTag(), body]);
}

/** The file's real bytes. A file written before encryption existed (no magic) is returned as it is. */
function readPlain(filePath) {
  const raw = fs.readFileSync(filePath);
  if (raw.length < 32 || !raw.subarray(0, 4).equals(MAGIC)) return raw;
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', getLegalKey(), raw.subarray(4, 16));
    decipher.setAuthTag(raw.subarray(16, 32));
    return Buffer.concat([decipher.update(raw.subarray(32)), decipher.final()]);
  } catch {
    throw new Error('تعذر فك تشفير المستند: الملف تالف أو تم العبث به');
  }
}

/** Seals, once per run, any archived file saved in plain form before encryption was added. */
function migratePlaintextFiles() {
  if (migrated) return;
  migrated = true;
  const root = getStorageDirectory();
  if (!fs.existsSync(root)) return;
  for (const dir of fs.readdirSync(root, { withFileTypes: true })) {
    if (!dir.isDirectory()) continue;
    for (const name of fs.readdirSync(path.join(root, dir.name))) {
      const file = path.join(root, dir.name, name);
      try {
        const raw = fs.readFileSync(file);
        if (raw.length >= 32 && raw.subarray(0, 4).equals(MAGIC)) continue;
        const tmp = `${file}.tmp`;
        fs.writeFileSync(tmp, seal(raw));
        fs.renameSync(tmp, file);
      } catch {
        // One unreadable file must not stop the others; it stays as it was and opens as before.
      }
    }
  }
}

function ensureStoredPath(filePath) {
  const root = getStorageDirectory();
  const absolutePath = path.resolve(filePath);
  const relativePath = path.relative(root, absolutePath);
  if (!relativePath || relativePath.startsWith('..') || path.isAbsolute(relativePath)) {
    throw new Error('مسار المستند المؤرشف غير صالح');
  }
  const realPath = fs.realpathSync(absolutePath);
  const realRelativePath = path.relative(fs.realpathSync(root), realPath);
  if (!realRelativePath || realRelativePath.startsWith('..') || path.isAbsolute(realRelativePath)) {
    throw new Error('مسار المستند المؤرشف غير صالح');
  }
  return realPath;
}

function resolveDocumentPath(filePath) {
  const absolutePath = path.resolve(filePath);
  const root = getStorageDirectory();
  const relativePath = path.relative(root, absolutePath);
  if (!relativePath || relativePath.startsWith('..') || path.isAbsolute(relativePath)) return absolutePath;
  return ensureStoredPath(absolutePath);
}

function isManagedPath(filePath) {
  const absolutePath = path.resolve(filePath);
  const relativePath = path.relative(getStorageDirectory(), absolutePath);
  return Boolean(relativePath) && !relativePath.startsWith('..') && !path.isAbsolute(relativePath);
}

function copyIntoArchive(sourcePath, caseId) {
  const parsedCaseId = Number(caseId);
  if (!Number.isSafeInteger(parsedCaseId) || parsedCaseId < 1) {
    throw new Error('معرف القضية غير صالح');
  }
  if (typeof sourcePath !== 'string' || !sourcePath.trim()) {
    throw new Error('اختر ملفًا لإضافته إلى الأرشيف');
  }
  const extension = path.extname(sourcePath).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(extension)) throw new Error('نوع الملف غير مدعوم للأرشفة');

  migratePlaintextFiles();
  const stat = fs.statSync(sourcePath);
  if (!stat.isFile() || stat.size < 1 || stat.size > MAX_FILE_SIZE) {
    throw new Error('يجب أن يكون الملف غير فارغ وألا يتجاوز 25 ميجابايت');
  }

  const directory = path.join(getStorageDirectory(), `case-${parsedCaseId}`);
  fs.mkdirSync(directory, { recursive: true });
  const storedPath = path.join(directory, `${crypto.randomUUID()}${extension}`);
  const plain = isManagedPath(sourcePath) ? readPlain(sourcePath) : fs.readFileSync(sourcePath);
  fs.writeFileSync(storedPath, seal(plain), { flag: 'wx' });
  return { file_path: storedPath, file_size: plain.length };
}

function getVersions(documentId) {
  if (!Number.isSafeInteger(Number(documentId)) || Number(documentId) < 1) {
    throw new Error('معرف المستند غير صالح');
  }
  const document = casesRepository.getDocumentById(documentId);
  if (!document) throw new Error('المستند غير موجود');
  return casesRepository.getDocumentVersions(documentId);
}

async function openDocument(documentId, version = null) {
  if (!Number.isSafeInteger(Number(documentId)) || Number(documentId) < 1) {
    throw new Error('معرف المستند غير صالح');
  }
  const document = casesRepository.getDocumentById(documentId);
  if (!document) throw new Error('المستند غير موجود');
  const archivedVersion = version == null
    ? null
    : casesRepository.getDocumentVersion(documentId, Number(version));
  if (version != null && !archivedVersion) throw new Error('نسخة المستند غير موجودة');
  const targetPath = resolveDocumentPath(archivedVersion?.file_path || document.file_path);
  if (!fs.existsSync(targetPath)) throw new Error('الملف المؤرشف غير موجود على الجهاز');
  // Never hand the system an executable: only the document types the archive accepts are opened.
  if (!ALLOWED_EXTENSIONS.has(path.extname(targetPath).toLowerCase())) throw new Error('نوع الملف مش مسموح بفتحه من الأرشيف');
  migratePlaintextFiles();
  // The viewer gets a short-lived plain copy; the archive itself stays sealed.
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fox-case-'));
  const tempFile = path.join(tempDir, `${crypto.randomUUID()}${path.extname(targetPath).toLowerCase()}`);
  fs.writeFileSync(tempFile, readPlain(targetPath), { mode: 0o600 });
  const cleanup = setTimeout(() => fs.rmSync(tempDir, { recursive: true, force: true }), OPEN_COPY_LIFETIME_MS);
  cleanup.unref?.();
  const openError = await shell.openPath(tempFile);
  if (openError) {
    fs.rmSync(tempDir, { recursive: true, force: true });
    throw new Error(`تعذر فتح المستند: ${openError}`);
  }
  return { opened: true };
}

function downloadDocument(documentId, destinationPath, version = null) {
  if (!Number.isSafeInteger(Number(documentId)) || Number(documentId) < 1) {
    throw new Error('معرف المستند غير صالح');
  }
  const document = casesRepository.getDocumentById(documentId);
  if (!document) throw new Error('المستند غير موجود');
  const archivedVersion = version == null
    ? null
    : casesRepository.getDocumentVersion(documentId, Number(version));
  if (version != null && !archivedVersion) throw new Error('نسخة المستند غير موجودة');
  const sourcePath = resolveDocumentPath(archivedVersion?.file_path || document.file_path);
  if (!fs.existsSync(sourcePath)) throw new Error('الملف المؤرشف غير موجود على الجهاز');
  if (typeof destinationPath !== 'string' || !destinationPath.trim()) {
    throw new Error('مسار حفظ التنزيل غير صالح');
  }
  migratePlaintextFiles();
  fs.writeFileSync(destinationPath, readPlain(sourcePath));
  return { saved: true, path: destinationPath };
}

function createDocument(data) {
  const storedFile = copyIntoArchive(data.source_path, data.case_id);
  try {
    return casesRepository.createDocument({
      ...data,
      file_path: storedFile.file_path,
      file_size: storedFile.file_size,
    });
  } catch (error) {
    fs.unlinkSync(storedFile.file_path);
    throw error;
  }
}

function updateDocument(id, data) {
  if (!Number.isSafeInteger(Number(id)) || Number(id) < 1) {
    throw new Error('معرف المستند غير صالح');
  }
  const existing = casesRepository.getDocumentById(id);
  if (!existing) throw new Error('المستند غير موجود');
  const updateData = { ...data };
  if (typeof data.title === 'string') updateData.title = data.title.trim();
  let newFile = null;
  if (data.source_path) {
    newFile = copyIntoArchive(data.source_path, existing.case_id);
    updateData.versionFile = {
      ...newFile,
      uploaded_by: data.uploaded_by || null,
    };
  }
  try {
    const updated = casesRepository.updateDocument(id, updateData);
    if (!updated) throw new Error('المستند غير موجود');
    return updated;
  } catch (error) {
    if (newFile && fs.existsSync(newFile.file_path)) fs.unlinkSync(newFile.file_path);
    throw error;
  }
}

function restoreVersion(documentId, version, userId) {
  if (!Number.isSafeInteger(Number(documentId)) || Number(documentId) < 1
    || !Number.isSafeInteger(Number(version)) || Number(version) < 1) {
    throw new Error('معرف المستند أو النسخة غير صالح');
  }
  const document = casesRepository.getDocumentById(documentId);
  const archivedVersion = casesRepository.getDocumentVersion(documentId, Number(version));
  if (!document || !archivedVersion) throw new Error('نسخة المستند غير موجودة');
  const sourcePath = resolveDocumentPath(archivedVersion.file_path);
  if (!fs.existsSync(sourcePath)) throw new Error('ملف النسخة غير موجود على الجهاز');
  const restored = copyIntoArchive(sourcePath, document.case_id);
  try {
    return casesRepository.updateDocument(documentId, {
      versionFile: { ...restored, uploaded_by: userId || null },
    });
  } catch (error) {
    fs.unlinkSync(restored.file_path);
    throw error;
  }
}

function deleteDocument(documentId) {
  if (!Number.isSafeInteger(Number(documentId)) || Number(documentId) < 1) {
    throw new Error('معرف المستند غير صالح');
  }
  const result = casesRepository.deleteDocument(documentId);
  if (!result.changes) throw new Error('المستند غير موجود');
  for (const filePath of new Set(result.files)) {
    if (!isManagedPath(filePath)) continue;
    const storedPath = ensureStoredPath(filePath);
    if (fs.existsSync(storedPath)) fs.unlinkSync(storedPath);
  }
  return { deleted: true };
}

module.exports = {
  migratePlaintextFiles,
  createDocument,
  updateDocument,
  deleteDocument,
  getVersions,
  openDocument,
  downloadDocument,
  restoreVersion,
};
