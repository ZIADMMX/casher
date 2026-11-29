import { useState, useEffect, useMemo, useRef } from 'react';
import useAdaptiveAssistant from '../hooks/useAdaptiveAssistant';
import '../styles/adaptiveDock.css';
import * as aiApi from '../api/ai.js';

// Action / Page Registry with metadata
const SYSTEM_ACTIONS = [
  { id: 'pos', title: 'نقطة البيع (الكاشير)', sub: 'إصدار فواتير بيع جديدة وسريعة', icon: '🛒', page: 'pos' },
  { id: 'products', title: 'المنتجات والأصناف', sub: 'إضافة وتعديل المنتجات والأسعار', icon: '📦', page: 'products' },
  { id: 'inventory', title: 'المستودعات والجرد', sub: 'تسويات المخزون وتحويلات الفروع', icon: '🏬', page: 'inventory' },
  { id: 'reports', title: 'التقارير والأرباح', sub: 'ملخص المبيعات، الضريبة، والوردية', icon: '📊', page: 'reports' },
  { id: 'suppliers', title: 'الموردين والمشتريات', sub: 'إدخال فواتير الشراء وسداد الدفعات', icon: '🚚', page: 'suppliers' },
  { id: 'customers', title: 'العملاء والمديونيات', sub: 'حسابات العملاء وكشف الحسابات', icon: '👥', page: 'customers' },
  { id: 'crm', title: 'مركز CRM والصفقات', sub: 'متابعة العملاء المحتملين والتذكيرات', icon: '💼', page: 'crm' },
  { id: 'shifts', title: 'الورديات وإغلاق الدرج', sub: 'تسليم الوردية وتقفيل الحسابات اليومية', icon: '⏳', page: 'shifts' },
  { id: 'settings', title: 'إعدادات النظام', sub: 'الربط، الفواتير الإلكترونية، والخيارات', icon: '⚙️', page: 'settings' },
  { id: 'today', title: 'لوحة مهام اليوم', sub: 'ملخص ومؤشرات العمل السريعة', icon: '📅', page: 'today' },
];

const ACTION_LABELS_MAP = {
  'nav:pos': { title: 'نقطة البيع', icon: '🛒', page: 'pos' },
  'nav:products': { title: 'المنتجات', icon: '📦', page: 'products' },
  'nav:inventory': { title: 'المستودعات والجرد', icon: '🏬', page: 'inventory' },
  'nav:reports': { title: 'التقارير المالية', icon: '📊', page: 'reports' },
  'nav:suppliers': { title: 'فواتير الشراء', icon: '🚚', page: 'suppliers' },
  'nav:customers': { title: 'العملاء والمديونيات', icon: '👥', page: 'customers' },
  'nav:crm': { title: 'مركز CRM', icon: '💼', page: 'crm' },
  'nav:shifts': { title: 'تقفيل الوردية', icon: '⏳', page: 'shifts' },
  'nav:settings': { title: 'الإعدادات', icon: '⚙️', page: 'settings' },
  'nav:today': { title: 'اليوم', icon: '📅', page: 'today' },
  'barcode:print': { title: 'طباعة الباركود', icon: '🏷️', page: 'products' },
  'inventory:audit': { title: 'جرد المخزون', icon: '📋', page: 'inventory' },
  'purchase:create': { title: 'فاتورة شراء', icon: '📝', page: 'suppliers' },
};

export default function AdaptiveSmartDock({ activePage, onNavigate, currentUser, sectorKey = 'retail' }) {
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [sectorProfile, setSectorProfile] = useState(null);

  const inputRef = useRef(null);
  const listRef = useRef(null);

  const { recommendations, track } = useAdaptiveAssistant({
    currentScreen: activePage,
    userId: currentUser?.id,
  });

  // Load sector tailored profile
  useEffect(() => {
    async function loadSectorProfile() {
      try {
        if (aiApi.getSectorIntelligenceProfile.isAvailable()) {
          const prof = await aiApi.getSectorIntelligenceProfile({ sectorKey });
          setSectorProfile(prof);
        }
      } catch (err) {
        console.debug('Failed to load sector profile:', err);
      }
    }
    loadSectorProfile();
  }, [sectorKey]);

  // Toggle Command Palette on Ctrl+J / Cmd+J
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      } else if (e.key === 'Escape' && paletteOpen) {
        setPaletteOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [paletteOpen]);

  // Focus input when palette opens
  useEffect(() => {
    if (paletteOpen) {
      setQuery('');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [paletteOpen]);

  // Map raw recommendations into readable display items + Sector-tailored suggestions
  const formattedRecommendations = useMemo(() => {
    const raw = recommendations
      .map((rec) => {
        const meta = ACTION_LABELS_MAP[rec.action] || {
          title: rec.action.replace('nav:', ''),
          icon: '⚡',
          page: rec.action.replace('nav:', ''),
        };
        return {
          ...rec,
          ...meta,
        };
      })
      .filter((item) => item.page !== activePage); // Don't recommend current active page

    // If no recent learned history or fewer than 3 recommendations, inject sector-tailored smart suggestions
    if (raw.length < 3 && sectorProfile?.quickSuggestions) {
      for (const s of sectorProfile.quickSuggestions) {
        if (s.action !== activePage && !raw.some((r) => r.page === s.action)) {
          raw.push({
            action: `sector:${s.id}`,
            page: s.action,
            title: s.title,
            icon: s.icon,
            confidence: 90,
            type: 'sector_tailored',
          });
        }
      }
    }

    return raw;
  }, [recommendations, activePage, sectorProfile]);

  // Filtered and sorted items for the Command Palette
  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();

    if (!q) {
      // Return curated list: Recommendations first, then all system actions
      const recList = formattedRecommendations.map((r) => ({
        ...r,
        isRecommendation: true,
      }));
      const otherActions = SYSTEM_ACTIONS.filter(
        (a) => !recList.some((r) => r.page === a.page)
      );
      return [...recList, ...otherActions];
    }

    const matched = SYSTEM_ACTIONS.filter(
      (a) => a.title.toLowerCase().includes(q) || a.sub.toLowerCase().includes(q)
    );
    return matched;
  }, [query, formattedRecommendations]);

  const handleSelect = (item) => {
    if (!item || !item.page) return;
    track(`shortcut:click:${item.page}`, 'navigation', item.page);
    onNavigate?.(item.page);
    setPaletteOpen(false);
  };

  // Keyboard navigation inside the palette
  const handleInputKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % Math.max(1, filteredItems.length));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + filteredItems.length) % Math.max(1, filteredItems.length));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (filteredItems[selectedIndex]) {
        handleSelect(filteredItems[selectedIndex]);
      }
    }
  };

  return (
    <>
      {/* Floating Bottom Adaptive Dock */}
      <div className="adaptive-dock-container" role="region" aria-label="شريط المساعد الذكي">
        <div
          className="adaptive-dock-badge"
          onClick={() => setPaletteOpen(true)}
          title="اضغط لفتح لوحة الأوامر الذكية (Ctrl + J)"
        >
          <span className="pulse-dot" />
          <span>{sectorProfile?.name ? `المساعد (${sectorProfile.name})` : 'المساعد الذكي'}</span>
        </div>

        {formattedRecommendations.length > 0 && (
          <div className="adaptive-dock-chips">
            {formattedRecommendations.slice(0, 3).map((item, idx) => (
              <button
                key={`${item.action}-${idx}`}
                type="button"
                className="adaptive-chip-btn"
                onClick={() => handleSelect(item)}
                title={`اقتراح مبني على نمط عملك (${item.confidence}% دقة)`}
              >
                <span>{item.icon}</span>
                <span>{item.title}</span>
                {item.confidence > 0 && (
                  <span className="adaptive-chip-confidence">{item.confidence}%</span>
                )}
              </button>
            ))}
          </div>
        )}

        <div
          className="adaptive-dock-shortcut"
          onClick={() => setPaletteOpen(true)}
        >
          Ctrl + J
        </div>
      </div>

      {/* Spotlight Command Palette Modal */}
      {paletteOpen && (
        <div className="adaptive-palette-overlay" onClick={() => setPaletteOpen(false)}>
          <div className="adaptive-palette-modal" onClick={(e) => e.stopPropagation()}>
            <div className="adaptive-palette-header">
              <span style={{ fontSize: '1.2rem' }}>⚡</span>
              <input
                ref={inputRef}
                type="text"
                className="adaptive-palette-search"
                placeholder="ابحث عن صفحة، إجراء سريع، أو اختصار مخصص..."
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSelectedIndex(0);
                }}
                onKeyDown={handleInputKeyDown}
              />
              <span className="adaptive-palette-esc">Esc</span>
            </div>

            <div className="adaptive-palette-list" ref={listRef}>
              {!query && formattedRecommendations.length > 0 && (
                <div className="adaptive-palette-section-title">
                  <span>⚡</span>
                  <span>مقترحات ذكية مخصصة لروتينك الآن</span>
                </div>
              )}

              {filteredItems.length === 0 ? (
                <div className="adaptive-palette-empty">لا توجد نتائج مطابقة لبحثك</div>
              ) : (
                filteredItems.map((item, index) => {
                  const isActive = index === selectedIndex;
                  return (
                    <div
                      key={item.id || item.action || index}
                      className={`adaptive-palette-item ${isActive ? 'active' : ''}`}
                      onClick={() => handleSelect(item)}
                      onMouseEnter={() => setSelectedIndex(index)}
                    >
                      <div className="adaptive-item-info">
                        <div className="adaptive-item-icon">{item.icon || '📌'}</div>
                        <div>
                          <div className="adaptive-item-title">{item.title}</div>
                          {item.sub && <div className="adaptive-item-sub">{item.sub}</div>}
                        </div>
                      </div>

                      <div className="adaptive-item-meta">
                        {item.confidence ? (
                          <span className="adaptive-badge-confidence">
                            {item.type === 'predicted_next' ? 'الخطوة التالية' : 'ملائم لروتينك'} {item.confidence}%
                          </span>
                        ) : (
                          <span style={{ fontSize: '0.75rem', color: '#6b7280' }}>انتقال</span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="adaptive-palette-footer">
              <div className="adaptive-footer-keys">
                <span>
                  <kbd>↑</kbd> <kbd>↓</kbd> للتنقل
                </span>
                <span>
                  <kbd>Enter</kbd> للاختيار
                </span>
                <span>
                  <kbd>Esc</kbd> للإغلاق
                </span>
              </div>
              <div>{sectorProfile?.name ? `نظام التكيف الذكي مهيأ لقطاع: ${sectorProfile.name}` : 'نظام التكيف الذكي يتعلم تلقائياً من وتيرة عملك'}</div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
