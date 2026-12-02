import React from 'react';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import IdleLockScreen from '../../src/components/IdleLockScreen.jsx';
import useIdleLogout from '../../src/hooks/useIdleLogout.js';

describe('idle lock screen', () => {
  it('stays locked on a wrong password and opens on the right one', async () => {
    const onUnlock = vi.fn()
      .mockRejectedValueOnce(new Error('كلمة السر غير صحيحة'))
      .mockResolvedValueOnce(undefined);
    render(<IdleLockScreen username="sara" onUnlock={onUnlock} onLogout={() => {}} />);

    const input = screen.getByLabelText('كلمة السر');
    fireEvent.change(input, { target: { value: 'bad' } });
    fireEvent.click(screen.getByRole('button', { name: 'فتح' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('كلمة السر غير صحيحة');

    fireEvent.change(screen.getByLabelText('كلمة السر'), { target: { value: 'good' } });
    fireEvent.click(screen.getByRole('button', { name: 'فتح' }));
    await waitFor(() => expect(onUnlock).toHaveBeenLastCalledWith('good'));
    expect(onUnlock).toHaveBeenCalledTimes(2);
  });

  it('does not submit an empty password', () => {
    const onUnlock = vi.fn();
    render(<IdleLockScreen username="sara" onUnlock={onUnlock} onLogout={() => {}} />);
    expect(screen.getByRole('button', { name: 'فتح' })).toBeDisabled();
  });
});

describe('useIdleLogout', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('fires after the idle time and is pushed back by activity', () => {
    const onIdle = vi.fn();
    renderHook(() => useIdleLogout(true, 1, onIdle));
    act(() => { vi.advanceTimersByTime(50_000); });
    act(() => { window.dispatchEvent(new Event('mousedown')); });
    act(() => { vi.advanceTimersByTime(50_000); });
    expect(onIdle).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(11_000); });
    expect(onIdle).toHaveBeenCalledTimes(1);
  });

  it('does nothing when disabled or set to 0 minutes', () => {
    const onIdle = vi.fn();
    renderHook(() => useIdleLogout(false, 1, onIdle));
    renderHook(() => useIdleLogout(true, 0, onIdle));
    act(() => { vi.advanceTimersByTime(10 * 60_000); });
    expect(onIdle).not.toHaveBeenCalled();
  });
});
