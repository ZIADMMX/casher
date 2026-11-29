const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const mockRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-att-'));
jest.mock('electron', () => ({ app: { getPath: () => mockRoot }, shell: {} }));
jest.mock('../../electron/repositories/crmAdvanced.repository', () => ({
  recordExists: () => true,
  saveAttachment: jest.fn(() => 1),
}));

const { addAttachment } = require('../../electron/services/crmAttachments.service');
const { getPermissionForChannel } = require('../../electron/security/permissions');

const write = (name, bytes) => {
  const file = path.join(mockRoot, name);
  fs.writeFileSync(file, bytes);
  return file;
};

describe('crm attachments content check', () => {
  test('rejects an exe renamed to .pdf', () => {
    const file = write('fake.pdf', Buffer.from('MZ\x90\x00 not a pdf'));
    expect(() => addAttachment('lead', 1, file, 1)).toThrow('محتوى الملف لا يطابق نوعه');
  });

  test('rejects binary data named .txt', () => {
    const file = write('bin.txt', Buffer.from([0x68, 0x69, 0x00, 0x01]));
    expect(() => addAttachment('lead', 1, file, 1)).toThrow('محتوى الملف لا يطابق نوعه');
  });

  test('accepts a real pdf header and plain text', () => {
    expect(addAttachment('lead', 1, write('ok.pdf', Buffer.from('%PDF-1.7 body')), 1)).toBe(1);
    expect(addAttachment('lead', 1, write('ok.txt', 'hello'), 1)).toBe(1);
  });
});

describe('crm export permission', () => {
  test('bulk export needs reports.export, not just customers.view', () => {
    expect(getPermissionForChannel('crm:exportRecords', [])).toBe('reports.export');
    expect(getPermissionForChannel('crm:getLeads', [])).toBe('customers.view');
  });
});
