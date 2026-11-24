import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import LanSyncBadge from '../../src/components/LanSyncBadge.jsx';
import * as useRealtimeSyncModule from '../../src/hooks/useRealtimeSync.js';

describe('LanSyncBadge (macOS Real-Time Synchronizer Pill)', () => {
  it('renders standalone mode correctly when offline or standalone', () => {
    vi.spyOn(useRealtimeSyncModule, 'default').mockReturnValue({
      isConnected: false,
      mode: 'idle',
      clientCount: 0,
    });

    render(<LanSyncBadge />);

    expect(screen.getByText('جهاز مستقل')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveClass('is-standalone');
  });

  it('renders master server badge with connected cashier terminals count', () => {
    vi.spyOn(useRealtimeSyncModule, 'default').mockReturnValue({
      isConnected: true,
      mode: 'master',
      clientCount: 3,
    });

    render(<LanSyncBadge />);

    expect(screen.getByText('خادم رئيسي (3 كاشير متصل)')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveClass('is-master');
  });

  it('renders remote cashier synchronized badge when connected to master', () => {
    vi.spyOn(useRealtimeSyncModule, 'default').mockReturnValue({
      isConnected: true,
      mode: 'client',
      clientCount: 0,
    });

    render(<LanSyncBadge />);

    expect(screen.getByText('متصل بالخادم ومتزامن لحظياً')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveClass('is-client');
  });
});
