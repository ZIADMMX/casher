import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import LegalKeyCard from '../../src/components/settings/LegalKeyCard.jsx';
import RestoreKeyPrompt from '../../src/components/settings/RestoreKeyPrompt.jsx';
import * as settingsApi from '../../src/api/settings.js';

vi.mock('../../src/api/settings.js', () => {
  const method = (fn) => Object.assign(fn, { isAvailable: () => true });
  return {
    getLegalKeyStatus: method(vi.fn()),
    exportLegalRecoveryKey: method(vi.fn()),
  };
});

describe('legal key card', () => {
  it('is hidden when the office has no legal data', async () => {
    settingsApi.getLegalKeyStatus.mockResolvedValue({ hasLegalData: false });
    const { container } = render(<LegalKeyCard />);
    await waitFor(() => expect(settingsApi.getLegalKeyStatus).toHaveBeenCalled());
    expect(container.textContent).toBe('');
  });

  it('warns while the key is not saved, asks for the password, then shows the key', async () => {
    settingsApi.getLegalKeyStatus.mockResolvedValue({ hasLegalData: true, keyReadable: true, exportedAt: null, keyId: 'abc' });
    settingsApi.exportLegalRecoveryKey.mockResolvedValue({ recoveryKey: 'FXR-AAAA-BBBB' });
    render(<LegalKeyCard />);
    expect(await screen.findByText('لسه ماتحفظش')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'عرض مفتاح الاسترداد' }));
    fireEvent.change(screen.getByLabelText('كلمة سر حسابك'), { target: { value: 'secret' } });
    fireEvent.click(screen.getByRole('button', { name: 'عرض المفتاح' }));

    expect(await screen.findByText('FXR-AAAA-BBBB')).toBeTruthy();
    expect(settingsApi.exportLegalRecoveryKey).toHaveBeenCalledWith('secret');
  });

  it('shows the error of a wrong password and no key', async () => {
    settingsApi.getLegalKeyStatus.mockResolvedValue({ hasLegalData: true, keyReadable: true, exportedAt: null });
    settingsApi.exportLegalRecoveryKey.mockRejectedValue(new Error('كلمة المرور غير صحيحة'));
    render(<LegalKeyCard />);
    fireEvent.click(await screen.findByRole('button', { name: 'عرض مفتاح الاسترداد' }));
    fireEvent.change(screen.getByLabelText('كلمة سر حسابك'), { target: { value: 'bad' } });
    fireEvent.click(screen.getByRole('button', { name: 'عرض المفتاح' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('كلمة المرور غير صحيحة');
    expect(screen.queryByText(/FXR-/)).toBeNull();
  });
});

describe('restore key prompt', () => {
  it('sends the typed key and shows a refusal', async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error('مفتاح الاسترداد ده مش بتاع النسخة المختارة'));
    render(<RestoreKeyPrompt onSubmit={onSubmit} onCancel={() => {}} />);
    expect(screen.getByRole('button', { name: 'استعادة' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('مفتاح الاسترداد'), { target: { value: ' FXR-1234 ' } });
    fireEvent.click(screen.getByRole('button', { name: 'استعادة' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('مش بتاع النسخة');
    expect(onSubmit).toHaveBeenCalledWith('FXR-1234');
  });
});
