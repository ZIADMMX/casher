import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import SettingsPage from '../../src/pages/SettingsPage.jsx';

const saveSettings = vi.fn();
let settings;
let profileKey;

vi.mock('../../src/contexts/SettingsContext.jsx', () => ({
  useSettings: () => ({ settings, saveSettings, uploadLogo: vi.fn(), backupDatabase: vi.fn(), restoreDatabase: vi.fn() }),
}));
vi.mock('../../src/contexts/BusinessProfileContext.jsx', () => ({
  useBusinessProfile: () => ({ configuration: { profile: { key: profileKey } } }),
}));
vi.mock('../../src/components/Modal.jsx', () => ({ default: ({ children }) => <div>{children}</div> }));
// The cards have their own tests; here they are only markers for where they land.
vi.mock('../../src/components/settings/PrinterSettingsCard.jsx', () => ({ default: () => <div>كارت الطابعة</div> }));
vi.mock('../../src/components/settings/AddonsSettingsCard.jsx', () => ({ default: () => <div>كارت الإضافات</div> }));
vi.mock('../../src/components/settings/RestaurantSettingsCard.jsx', () => ({ default: () => <div>كارت المطعم</div> }));
vi.mock('../../src/components/settings/LoyaltySettingsCard.jsx', () => ({ default: () => <div>كارت الولاء</div> }));
vi.mock('../../src/components/settings/ReturnPolicySettingsCard.jsx', () => ({ default: () => <div>كارت المرتجعات</div> }));
vi.mock('../../src/components/settings/CloudSyncSettingsCard.jsx', () => ({ default: () => <div>كارت المزامنة</div> }));
vi.mock('../../src/components/settings/EInvoiceSettingsCard.jsx', () => ({ default: () => <div>كارت الفاتورة الإلكترونية</div> }));
vi.mock('../../src/components/settings/PrivacyPolicyCard.jsx', () => ({ default: () => <div>كارت الخصوصية</div> }));
vi.mock('../../src/components/settings/EulaCard.jsx', () => ({ default: () => <div>كارت العقد</div> }));
vi.mock('../../src/components/settings/LicenseCertificateCard.jsx', () => ({ default: () => <div>كارت الترخيص</div> }));
vi.mock('../../src/components/settings/ExternalBackupCard.jsx', () => ({ default: () => <div>كارت النسخ الخارجي</div> }));

beforeEach(() => {
  profileKey = 'retail';
  settings = { store_name: 'كافيه الزهراء', store_tagline: '', store_phone: '', store_address: '', store_logo: '', receipt_footer: '', receipt_paper_size: '80mm' };
  saveSettings.mockReset().mockResolvedValue({ success: true });
  Element.prototype.scrollIntoView = vi.fn();
});

describe('SettingsPage', () => {
  it('lists every section in the nav and puts each card under its section', () => {
    render(<SettingsPage />);
    const nav = screen.getByRole('navigation', { name: 'أقسام الإعدادات' });
    for (const label of ['الهوية والفاتورة', 'الطباعة والدرج', 'الولاء والمرتجعات', 'الإضافات', 'النسخ الاحتياطي', 'الربط والمزامنة', 'الفاتورة الإلكترونية', 'الترخيص والقانوني']) {
      expect(nav).toHaveTextContent(label);
    }
    expect(screen.getByRole('region', { name: 'الطباعة والدرج' })).toHaveTextContent('كارت الطابعة');
    expect(screen.getByRole('region', { name: 'الولاء والمرتجعات' })).toHaveTextContent('كارت المرتجعات');
    expect(screen.getByRole('region', { name: 'الترخيص والقانوني' })).toHaveTextContent('كارت العقد');
    expect(screen.queryByText('كارت المطعم')).not.toBeInTheDocument();
  });

  it('shows the kitchen card only for a restaurant', () => {
    profileKey = 'cafe_restaurant';
    render(<SettingsPage />);
    expect(screen.getByRole('region', { name: 'الطباعة والدرج' })).toHaveTextContent('كارت المطعم');
  });

  it('a law firm gets no printing, loyalty, add-ons or receipt preview', () => {
    profileKey = 'law_firm';
    render(<SettingsPage />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('إعدادات مكتب المحاماة');
    const nav = screen.getByRole('navigation', { name: 'أقسام الإعدادات' });
    expect(nav).not.toHaveTextContent('الطباعة والدرج');
    expect(nav).not.toHaveTextContent('الإضافات');
    expect(screen.queryByLabelText('معاينة الفاتورة')).not.toBeInTheDocument();
  });

  it('clicking a nav item scrolls to that section and marks it current', () => {
    render(<SettingsPage />);
    const item = screen.getByRole('button', { name: 'الطباعة والدرج' });
    fireEvent.click(item);
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
    expect(item).toHaveAttribute('aria-current', 'true');
  });

  it('save is off until something changes, the preview follows the form, and saving sends the identity fields', async () => {
    render(<SettingsPage />);
    const save = screen.getByRole('button', { name: 'حفظ التغييرات' });
    expect(save).toBeDisabled();
    expect(screen.getByText('كل التغييرات محفوظة')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('اسم المحل التجاري'), { target: { value: 'مخبز النور' } });
    expect(screen.getByText('فيه تغييرات غير محفوظة')).toBeInTheDocument();
    expect(screen.getByLabelText('معاينة الفاتورة')).toHaveTextContent('مخبز النور');

    fireEvent.click(save);
    await waitFor(() => expect(saveSettings).toHaveBeenCalledWith(expect.objectContaining({ store_name: 'مخبز النور' })));
    expect(Object.keys(saveSettings.mock.calls[0][0]).sort()).toEqual(['receipt_footer', 'store_address', 'store_logo', 'store_name', 'store_phone', 'store_tagline']);
  });

  it('undo puts the saved values back', () => {
    render(<SettingsPage />);
    fireEvent.change(screen.getByLabelText('اسم المحل التجاري'), { target: { value: 'غلط' } });
    fireEvent.click(screen.getByRole('button', { name: 'تراجع' }));
    expect(screen.getByLabelText('اسم المحل التجاري')).toHaveValue('كافيه الزهراء');
    expect(screen.getByText('كل التغييرات محفوظة')).toBeInTheDocument();
  });

  it('the preview badge follows the paper width setting', () => {
    settings.receipt_paper_size = '58mm';
    render(<SettingsPage />);
    expect(screen.getByLabelText('معاينة الفاتورة')).toHaveTextContent('58mm');
  });
});
