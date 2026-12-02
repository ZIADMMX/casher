const mockHandlers = new Map();

jest.mock('electron', () => ({ dialog: { showOpenDialog: jest.fn() } }));
jest.mock('../../electron/handlers/safeHandle', () => ({
  safeHandle: jest.fn((channel, handler) => mockHandlers.set(channel, handler)),
}));
jest.mock('../../electron/services/auth.service', () => ({
  getCurrentSession: jest.fn(() => ({ id: 7 })),
  requireAdmin: jest.fn(),
}));
jest.mock('../../electron/services/crm.service', () => ({}));
jest.mock('../../electron/services/customers.service', () => ({}));
jest.mock('../../electron/services/excel.util', () => ({}));
jest.mock('../../electron/services/export.service', () => ({}));
jest.mock('../../electron/services/crmAttachments.service', () => ({
  removeRecordAttachments: jest.fn(),
  getAttachments: jest.fn(),
}));
jest.mock('../../electron/services/dailyMessages.service', () => ({}));
jest.mock('../../electron/services/crmQuotes.service', () => ({}));
jest.mock('../../electron/services/crmMerge.service', () => ({}));
jest.mock('../../electron/services/crmCalendar.service', () => ({}));
jest.mock('../../electron/repositories/crm/audit', () => ({ recordAudit: jest.fn() }));
jest.mock('../../electron/services/crmAdvanced.service', () => ({
  getNotes: jest.fn(),
  getTags: jest.fn(),
  getAuditLog: jest.fn(),
  setConsent: jest.fn(),
  updateLeadStatus: jest.fn(),
  setCustomFieldValues: jest.fn(),
  getCustomFieldValues: jest.fn(),
  reorderCustomFields: jest.fn(),
  deleteCustomField: jest.fn(),
  anonymizeCustomer: jest.fn(() => ({ ok: true })),
}));

const authService = require('../../electron/services/auth.service');
const advancedCRM = require('../../electron/services/crmAdvanced.service');
const { registerCRMHandlers } = require('../../electron/handlers/crm.handler');

const call = (channel, ...args) => mockHandlers.get(channel)({}, ...args);

describe('crm handler', () => {
  beforeAll(() => registerCRMHandlers());
  beforeEach(() => jest.clearAllMocks());

  test.each([
    'crm:getNotes', 'crm:getTags', 'crm:getAttachments', 'crm:getAuditLog',
    'crm:reorderCustomFields', 'crm:getCustomFieldValues', 'crm:setConsent',
    'crm:updateLeadStatus', 'crm:setCustomFieldValues',
  ])('%s with no payload reaches the service instead of throwing a TypeError', (channel) => {
    expect(() => call(channel)).not.toThrow(TypeError);
  });

  test('setConsent passes the current user id', () => {
    call('crm:setConsent', { customerId: 3, email_consent: 1 });
    expect(advancedCRM.setConsent).toHaveBeenCalledWith(3, { email_consent: 1 }, 7);
  });

  test('anonymize and field deletion require an admin', () => {
    authService.requireAdmin.mockImplementationOnce(() => { throw new Error('admin only'); });
    expect(() => call('crm:anonymizeCustomer', 3)).toThrow('admin only');
    expect(advancedCRM.anonymizeCustomer).not.toHaveBeenCalled();

    authService.requireAdmin.mockImplementationOnce(() => { throw new Error('admin only'); });
    expect(() => call('crm:deleteCustomField', 1)).toThrow('admin only');
    expect(advancedCRM.deleteCustomField).not.toHaveBeenCalled();
  });
});
