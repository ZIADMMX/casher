import { useCallback, useEffect, useState } from 'react';
import * as aiApi from '../api/ai.js';
import '../styles/recommendations.css';

const URGENCY = { critical: 'عاجل', warning: 'قريبًا', moderate: 'متوسط', safe: 'آمن' };
const SEVERITY = { danger: 'خطير', warning: 'تحذير', info: 'معلومة' };
const TABS = [
  { key: 'reorder', label: 'ماذا أشتري' },
  { key: 'dead', label: 'أصناف راكدة' },
  { key: 'anomalies', label: 'تنبيهات غير معتادة' },
];

const money = (n) => Number(n || 0).toLocaleString('ar-EG', { maximumFractionDigits: 2 });
const variantName = (r) => [r.productName, r.size, r.color].filter(Boolean).join(' - ');

// Read-only: every number comes from the ai:* handlers; nothing here writes.
function RecommendationsPage() {
  const [tab, setTab] = useState('reorder');
  const [data, setData] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [reorder, dead, anomalies] = await Promise.all([
        aiApi.getPurchaseSuggestions(),
        aiApi.getDeadStockReport(),
        aiApi.getSalesAnomalies(),
      ]);
      setData({ reorder, dead, anomalies });
      setError('');
    } catch (err) {
      setError(err.message || 'تعذر تحميل التوصيات');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const { reorder, dead, anomalies } = data;
  const counts = {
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
        <button type="button" className="primary-btn" onClick={load} disabled={loading}>
          {loading ? 'جارٍ التحديث...' : 'تحديث'}
        </button>
      </header>

      {error && <p className="rec-error" role="alert">{error}</p>}

      <div className="rec-tabs" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            className={`rec-tab${tab === t.key ? ' is-active' : ''}`}
            onClick={() => setTab(t.key)}
          >
            {t.label}{counts[t.key] != null ? ` (${counts[t.key]})` : ''}
          </button>
        ))}
      </div>

      {!loading && tab === 'reorder' && reorder && (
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

      {!loading && tab === 'dead' && dead && (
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

      {!loading && tab === 'anomalies' && anomalies && (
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
