import { useCallback, useEffect, useState } from 'react';
import * as aiApi from '../api/ai.js';
import { openWhatsapp } from '../utils/whatsapp.js';
import '../styles/recommendations.css';

const URGENCY = { critical: 'عاجل', warning: 'قريبًا', moderate: 'متوسط', safe: 'آمن' };
const SEVERITY = { danger: 'خطير', warning: 'تحذير', info: 'معلومة' };
const INSIGHT_SEVERITY = { critical: 'عاجل', warning: 'مهم', info: 'فرصة' };
const TABS = [
  { key: 'smart', label: 'الأولويات الذكية' },
  { key: 'reorder', label: 'ماذا أشتري' },
  { key: 'dead', label: 'أصناف راكدة' },
  { key: 'anomalies', label: 'تنبيهات غير معتادة' },
];

const money = (n) => Number(n || 0).toLocaleString('ar-EG', { maximumFractionDigits: 2 });
const variantName = (r) => [r.productName, r.size, r.color].filter(Boolean).join(' - ');

// Read-only: every number comes from the ai:* handlers; nothing here writes.
function RecommendationsPage({ sectorKey = 'retail', onNavigate }) {
  const [tab, setTab] = useState('smart');
  const [data, setData] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  // UI-only preference: the owner's own number for the daily summary. Sending stays a manual tap in WhatsApp.
  const [ownerPhone, setOwnerPhone] = useState(() => localStorage.getItem('owner_whatsapp') || '');

  const sendDigest = async () => {
    try {
      const { text } = await aiApi.getOwnerDigest({ sectorKey });
      openWhatsapp(ownerPhone, text);
    } catch (err) {
      setError(err.message || 'تعذر تجهيز الملخص');
    }
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [reorder, dead, anomalies, smart] = await Promise.all([
        aiApi.getPurchaseSuggestions(),
        aiApi.getDeadStockReport(),
        aiApi.getSalesAnomalies(),
        aiApi.getSmartInsights({ sectorKey }),
      ]);
      setData({ reorder, dead, anomalies, smart });
      setError('');
    } catch (err) {
      setError(err.message || 'تعذر تحميل التوصيات');
    } finally {
      setLoading(false);
    }
  }, [sectorKey]);

  useEffect(() => { load(); }, [load]);

  const { reorder, dead, anomalies, smart } = data;
  const smartSupported = smart ? smart.supported : true;
  const tabs = smartSupported ? TABS : TABS.filter((t) => t.key !== 'smart');
  const activeTab = !smartSupported && tab === 'smart' ? 'reorder' : tab;
  const counts = {
    smart: smart?.summary?.count,
    reorder: reorder?.totalItemsToReorder,
    dead: dead?.totalDeadVariants,
    anomalies: anomalies?.anomaliesCount,
  };

  return (
    <section className="rec-page">
      <header className="rec-header">
        <div>
          <h1>التوصيات الذكية</h1>
          <p>اقتراحات محسوبة من مبيعاتك ومخزونك الفعلي. للاطلاع فقط ولا تغيّر أي بيانات.</p>
        </div>
        <div className="rec-actions">
          <input
            className="rec-phone" inputMode="tel" placeholder="رقم واتساب صاحب المحل" aria-label="رقم واتساب صاحب المحل"
            value={ownerPhone}
            onChange={(e) => { setOwnerPhone(e.target.value); localStorage.setItem('owner_whatsapp', e.target.value); }}
          />
          <button type="button" className="primary-btn" onClick={sendDigest} disabled={!ownerPhone.trim()}>ملخص اليوم على واتساب</button>
          <button type="button" className="primary-btn" onClick={load} disabled={loading}>
            {loading ? 'جارٍ التحديث...' : 'تحديث'}
          </button>
        </div>
      </header>

      {error && <p className="rec-error" role="alert">{error}</p>}

      <div className="rec-tabs" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={activeTab === t.key}
            className={`rec-tab${activeTab === t.key ? ' is-active' : ''}`}
            onClick={() => setTab(t.key)}
          >
            {t.label}{counts[t.key] != null ? ` (${counts[t.key]})` : ''}
          </button>
        ))}
      </div>

      {!loading && activeTab === 'smart' && smart && (
        <>
          <p className="rec-summary">
            قيمة ما على المحك: <strong>{money(smart.summary.totalImpactEGP)}</strong>
            {' · '}كل بند محسوب من توقع الطلب على مبيعاتك الفعلية، والثقة بتقل لما بيانات الصنف تكون قليلة.
          </p>
          {smart.insights.length === 0 && <p className="rec-empty">مفيش حاجة محتاجة تدخّل دلوقتي.</p>}
          <ul className="rec-insights">
            {smart.insights.map((i) => (
              <li key={i.id} className={`rec-insight rec-insight--${i.severity}`}>
                <div className="rec-insight-head">
                  <span className={`rec-badge rec-badge--${i.severity}`}>{INSIGHT_SEVERITY[i.severity]}</span>
                  <strong>{i.title}</strong>
                </div>
                <p>{i.why}</p>
                <div className="rec-insight-foot">
                  <span>الأثر التقديري: {money(i.impactEGP)} · الثقة {Math.round(i.confidence * 100)}%</span>
                  {i.action && onNavigate && (
                    <button type="button" className="primary-btn" onClick={() => onNavigate(i.action.page)}>{i.action.label}</button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      {!loading && activeTab === 'reorder' && reorder && (
        <>
          <p className="rec-summary">ميزانية الشراء التقديرية: <strong>{money(reorder.totalEstimatedBudget)}</strong></p>
          <RecTable
            empty="لا توجد أصناف تحتاج إعادة طلب الآن."
            head={['الصنف', 'المتاح', 'المبيع يوميًا', 'يكفي (يوم)', 'الكمية المقترحة', 'التكلفة', 'المورد', 'الأولوية']}
            rows={reorder.suggestions.map((s) => [
              variantName(s), s.currentStock, s.avgDailySales, s.daysRemaining,
              s.suggestedQuantity, money(s.estimatedCost), s.supplierName,
              <span key="u" className={`rec-badge rec-badge--${s.urgency}`}>{URGENCY[s.urgency] || s.urgency}</span>,
            ])}
          />
        </>
      )}

      {!loading && activeTab === 'dead' && dead && (
        <>
          <p className="rec-summary">
            رأس مال محبوس: <strong>{money(dead.totalTiedCapital)}</strong>
            {' · '}تكلفة تخزين سنوية تقديرية: <strong>{money(dead.estimatedHoldingCostPerYear)}</strong>
          </p>
          <RecTable
            empty="لا توجد أصناف راكدة."
            head={['الصنف', 'الكمية', 'رأس المال', 'أيام بلا بيع', 'الحالة']}
            rows={dead.items.map((r) => [
              variantName(r), r.stockQuantity, money(r.tiedCapital), r.daysSinceLastSale, r.tierLabel,
            ])}
          />
        </>
      )}

      {!loading && activeTab === 'anomalies' && anomalies && (
        <RecTable
          empty="لا توجد عمليات غير معتادة."
          head={['النوع', 'التفاصيل', 'الخطورة']}
          rows={anomalies.anomalies.map((a) => [
            a.title, a.description,
            <span key="s" className={`rec-badge rec-badge--${a.severity}`}>{SEVERITY[a.severity] || a.severity}</span>,
          ])}
        />
      )}

      {loading && <p className="rec-summary">جارٍ التحميل...</p>}
    </section>
  );
}

function RecTable({ head, rows, empty }) {
  if (!rows.length) return <p className="rec-empty">{empty}</p>;
  return (
    <div className="rec-table-wrap">
      <table className="rec-table">
        <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((cells, i) => (
            <tr key={i}>{cells.map((c, j) => <td key={j}>{c}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default RecommendationsPage;
