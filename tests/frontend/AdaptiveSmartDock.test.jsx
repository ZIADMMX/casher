import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import AdaptiveSmartDock from '../../src/components/AdaptiveSmartDock.jsx';

describe('AdaptiveSmartDock Frontend Component', () => {
  beforeEach(() => {
    window.electronAPI = {
      trackAdaptiveEvent: vi.fn(),
      getAdaptiveRecommendations: vi.fn(async () => [
        { action: 'nav:products', type: 'predicted_next', confidence: 85 },
        { action: 'nav:reports', type: 'frecency_routine', confidence: 70 },
      ]),
    };
  });

  afterEach(() => {
    cleanup();
    delete window.electronAPI;
  });

  it('renders the floating dock badge and chips for recommendations', async () => {
    const onNavigate = vi.fn();
    render(
      <AdaptiveSmartDock
        activePage="pos"
        onNavigate={onNavigate}
        currentUser={{ id: 1, role: 'admin' }}
      />
    );

    // Dock badge
    expect(screen.getByText('المساعد الذكي')).toBeTruthy();
    expect(screen.getByText('Ctrl + J')).toBeTruthy();

    // Recommendation chip
    await waitFor(() => {
      expect(screen.getByText('المنتجات')).toBeTruthy();
      expect(screen.getByText('85%')).toBeTruthy();
    });

    // Clicking a recommendation navigates directly
    fireEvent.click(screen.getByText('المنتجات'));
    expect(onNavigate).toHaveBeenCalledWith('products');
  });

  it('opens command palette modal on shortcut or badge click', async () => {
    const onNavigate = vi.fn();
    render(
      <AdaptiveSmartDock
        activePage="today"
        onNavigate={onNavigate}
        currentUser={{ id: 1, role: 'admin' }}
      />
    );

    // Click dock badge to open modal
    fireEvent.click(screen.getByText('المساعد الذكي'));

    expect(screen.getByPlaceholderText(/ابحث عن صفحة/)).toBeTruthy();
    expect(screen.getByText('نظام التكيف الذكي يتعلم تلقائياً من وتيرة عملك')).toBeTruthy();
  });

  it('filters actions when typing in command palette search', async () => {
    const onNavigate = vi.fn();
    render(
      <AdaptiveSmartDock
        activePage="pos"
        onNavigate={onNavigate}
        currentUser={{ id: 1, role: 'admin' }}
      />
    );

    fireEvent.click(screen.getByText('المساعد الذكي'));

    const searchInput = screen.getByPlaceholderText(/ابحث عن صفحة/);
    fireEvent.change(searchInput, { target: { value: 'مورد' } });

    expect(screen.getByText('الموردين والمشتريات')).toBeTruthy();
    expect(screen.queryByText('الورديات وإغلاق الدرج')).toBeNull();
  });
});
