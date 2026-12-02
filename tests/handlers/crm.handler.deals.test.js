const mockHandlers = new Map();
const mockDialog = { showOpenDialog: jest.fn() };

jest.mock('electron', () => ({ dialog: mockDialog }));
jest.mock('../../electron/handlers/safeHandle', () => ({
  safeHandle: jest.fn((channel, handler) => mockHandlers.set(channel, handler)),
}));
jest.mock('../../electron/services/auth.service', () => ({
  getCurrentSession: jest.fn(() => ({ id: 7 })),
  requireAdmin: jest.fn(),
}));
jest.mock('../../electron/services/crm.service', () => ({
  createOpportunity: jest.fn(() => 1),
  getAllOpportunities: jest.fn(() => []),
  updateOpportunityStage: jest.fn(),
  getAllCampaigns: jest.fn(() => []),
  createCampaign: jest.fn(),
  getCampaignAudience: jest.fn(() => []),
  createCampaignReminders: jest.fn(() => ({ createdCount: 0 })),
  getCrmReport: jest.fn(() => ({ leads: {} })),
}));
jest.mock('../../electron/services/customers.service', () => ({}));
jest.mock('../../electron/services/excel.util', () => ({ readTableFile: jest.fn() }));
jest.mock('../../electron/services/export.service', () => ({}));
jest.mock('../../electron/services/crmAttachments.service', () => ({}));
jest.mock('../../electron/services/dailyMessages.service', () => ({}));
jest.mock('../../electron/repositories/crm/audit', () => ({ recordAudit: jest.fn() }));
jest.mock('../../electron/services/crmAdvanced.service', () => ({
  createOpportunity: jest.fn(() => 51),
  moveOpportunity: jest.fn(),
  assignOpportunity: jest.fn(),
  saveStaleOpportunityRule: jest.fn(),
  importLeads: jest.fn(() => ({ imported: 2, skipped: 0, duplicates: 1, errors: [] })),
}));
jest.mock('../../electron/services/crmQuotes.service', () => ({
  getQuotes: jest.fn(() => []),
  getQuote: jest.fn(),
  withQuoteSummary: jest.fn((list) => list),
  createQuote: jest.fn(),
  searchItems: jest.fn(() => []),
  previewQuote: jest.fn(),
  printQuote: jest.fn(),
  setStatus: jest.fn(),
  convertToSale: jest.fn(),
}));
jest.mock('../../electron/services/crmMerge.service', () => ({ findDuplicates: jest.fn(() => []), preview: jest.fn(), merge: jest.fn() }));
jest.mock('../../electron/services/crmReports.service', () => ({
  getReport: jest.fn(() => ({ leads: {} })),
  printReport: jest.fn(),
  reportRows: jest.fn(() => [{ a: 1 }]),
}));
jest.mock('../../electron/services/crmCalendar.service', () => ({ getCalendar: jest.fn(() => ({ days: [] })) }));

const authService = require('../../electron/services/auth.service');
const crmService = require('../../electron/services/crm.service');
const advancedCRM = require('../../electron/services/crmAdvanced.service');
const quotes = require('../../electron/services/crmQuotes.service');
const crmMerge = require('../../electron/services/crmMerge.service');
const crmCalendar = require('../../electron/services/crmCalendar.service');
const crmReports = require('../../electron/services/crmReports.service');
const { readTableFile } = require('../../electron/services/excel.util');
const { registerCRMHandlers } = require('../../electron/handlers/crm.handler');

const call = (channel, ...args) => mockHandlers.get(channel)({}, ...args);

describe('crm handler: deals', () => {
  beforeAll(() => registerCRMHandlers());
  beforeEach(() => jest.clearAllMocks());

  test.each([
    ['crm:createAdvancedOpportunity', 'createOpportunity'],
    ['crm:moveOpportunity', 'moveOpportunity'],
    ['crm:assignOpportunity', 'assignOpportunity'],
    ['crm:saveStaleOpportunityRule', 'saveStaleOpportunityRule'],
  ])('%s forwards the payload and the logged-in user', (channel, method) => {
    const payload = { opportunity_id: 3 };
    call(channel, payload);
    expect(advancedCRM[method]).toHaveBeenCalledWith(payload, 7);
  });

  test('moving a deal with no payload reaches the service, which rejects it, instead of a TypeError', () => {
    advancedCRM.moveOpportunity.mockImplementationOnce((data) => {
      if (!data) throw new Error('بيانات نقل الصفقة غير صحيح');
    });
    expect(() => call('crm:moveOpportunity')).toThrow('بيانات');
  });

  test('the legacy stage update passes id, stage and user, and tolerates a missing payload', () => {
    call('crm:updateOpportunityStage', { id: 4, stage: 'won' });
    expect(crmService.updateOpportunityStage).toHaveBeenCalledWith(4, 'won', 7);
    expect(() => call('crm:updateOpportunityStage')).not.toThrow(TypeError);
  });

  test('listing deals passes the filters through untouched', () => {
    call('crm:getAllOpportunities', { stage: 'won' });
    expect(crmService.getAllOpportunities).toHaveBeenCalledWith({ stage: 'won' });
  });

  test('the report channel passes the period to the report service', () => {
    expect(call('crm:getReports', { from: '2026-12-01', to: '2026-12-31' })).toEqual({ leads: {} });
    expect(crmReports.getReport).toHaveBeenCalledWith({ from: '2026-12-01', to: '2026-12-31' });
    call('crm:printReport', { from: 'a', to: 'b' });
    expect(crmReports.printReport).toHaveBeenCalledWith({ from: 'a', to: 'b' });
  });
});

describe('crm handler: campaigns', () => {
  beforeAll(() => registerCRMHandlers());
  beforeEach(() => jest.clearAllMocks());

  test('each campaign channel calls its service method with the id or data it was given', () => {
    call('crm:getCampaigns');
    call('crm:createCampaign', { name: 'حملة' });
    call('crm:getCampaignAudience', 3);
    call('crm:createCampaignReminders', 3);
    expect(crmService.getAllCampaigns).toHaveBeenCalled();
    expect(crmService.createCampaign).toHaveBeenCalledWith({ name: 'حملة' });
    expect(crmService.getCampaignAudience).toHaveBeenCalledWith(3);
    expect(crmService.createCampaignReminders).toHaveBeenCalledWith(3);
  });

  test('a service error reaches the caller unchanged', () => {
    crmService.createCampaignReminders.mockImplementationOnce(() => { throw new Error('الحملة غير موجودة'); });
    expect(() => call('crm:createCampaignReminders', 9)).toThrow('الحملة غير موجودة');
  });
});

describe('crm handler: lead import', () => {
  beforeAll(() => registerCRMHandlers());
  beforeEach(() => jest.clearAllMocks());

  test('cancelling the file dialog imports nothing', async () => {
    mockDialog.showOpenDialog.mockResolvedValue({ canceled: true, filePaths: [] });
    expect(await call('crm:importLeads')).toEqual({ canceled: true });
    expect(readTableFile).not.toHaveBeenCalled();
    expect(advancedCRM.importLeads).not.toHaveBeenCalled();
  });

  test('an empty selection is treated as cancelled', async () => {
    mockDialog.showOpenDialog.mockResolvedValue({ canceled: false, filePaths: [] });
    expect(await call('crm:importLeads')).toEqual({ canceled: true });
  });

  test('the chosen file is read and its rows go to the service with the user, duplicates included in the result', async () => {
    mockDialog.showOpenDialog.mockResolvedValue({ canceled: false, filePaths: ['C:/leads.xlsx'] });
    readTableFile.mockResolvedValue([{ name: 'ليد' }]);
    const result = await call('crm:importLeads');
    expect(mockDialog.showOpenDialog).toHaveBeenCalledWith(expect.objectContaining({ properties: ['openFile'] }));
    expect(readTableFile).toHaveBeenCalledWith('C:/leads.xlsx');
    expect(advancedCRM.importLeads).toHaveBeenCalledWith([{ name: 'ليد' }], 7);
    expect(result).toEqual({ canceled: false, imported: 2, skipped: 0, duplicates: 1, errors: [] });
  });

  test('an unreadable file is reported, not swallowed', async () => {
    mockDialog.showOpenDialog.mockResolvedValue({ canceled: false, filePaths: ['C:/bad.xlsx'] });
    readTableFile.mockRejectedValue(new Error('الملف تالف'));
    await expect(call('crm:importLeads')).rejects.toThrow('الملف تالف');
    expect(advancedCRM.importLeads).not.toHaveBeenCalled();
  });
});

describe('crm handler: quotes, merge and calendar', () => {
  beforeAll(() => registerCRMHandlers());
  beforeEach(() => jest.clearAllMocks());

  test('quote channels pass the user where the service records one', () => {
    call('crm:createQuote', { opportunity_id: 1 });
    call('crm:setQuoteStatus', { id: 2, status: 'sent' });
    call('crm:convertQuoteToSale', { quote_id: 2 });
    expect(quotes.createQuote).toHaveBeenCalledWith({ opportunity_id: 1 }, 7);
    expect(quotes.setStatus).toHaveBeenCalledWith(2, 'sent', 7);
    expect(quotes.convertToSale).toHaveBeenCalledWith({ quote_id: 2 }, 7);
    expect(() => call('crm:setQuoteStatus')).not.toThrow(TypeError);
  });

  test('item search, live preview and printing go to the quote service', () => {
    call('crm:searchQuoteItems', 'مكتب');
    call('crm:previewQuote', { items: [] });
    call('crm:printQuote', 4);
    expect(quotes.searchItems).toHaveBeenCalledWith('مكتب');
    expect(quotes.previewQuote).toHaveBeenCalledWith({ items: [] });
    expect(quotes.printQuote).toHaveBeenCalledWith(4);
  });

  test('finding duplicates and merging are admin only and never reach the service for a non-admin', () => {
    authService.requireAdmin.mockImplementation(() => { throw new Error('admin only'); });
    expect(() => call('crm:findDuplicates', 'customer')).toThrow('admin only');
    expect(() => call('crm:previewMerge', { kind: 'customer' })).toThrow('admin only');
    expect(crmMerge.preview).not.toHaveBeenCalled();
    expect(() => call('crm:mergeRecords', { kind: 'customer', keep_id: 1, drop_id: 2 })).toThrow('admin only');
    expect(crmMerge.findDuplicates).not.toHaveBeenCalled();
    expect(crmMerge.merge).not.toHaveBeenCalled();
    authService.requireAdmin.mockReset();

    call('crm:mergeRecords', { kind: 'customer', keep_id: 1, drop_id: 2 });
    expect(crmMerge.merge).toHaveBeenCalledWith({ kind: 'customer', keep_id: 1, drop_id: 2 }, 7);
  });

  test('the calendar channel passes the range to the service', () => {
    call('crm:getCalendar', { from: '2026-12-01', to: '2026-12-07' });
    expect(crmCalendar.getCalendar).toHaveBeenCalledWith({ from: '2026-12-01', to: '2026-12-07' });
  });
});
