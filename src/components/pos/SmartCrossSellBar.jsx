import { useEffect, useState, useMemo } from 'react';
import '../../styles/macosIntelligenceWidgets.css';
import * as aiApi from '../../api/ai.js';

// Minimalist, crisp SVG icons (zero emojis)
function SparkleSvg({ size = 16, className = '' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M12 2l2.4 7.2L22 12l-7.6 2.8L12 22l-2.4-7.2L2 12l7.6-2.8z" />
    </svg>
  );
}

function PlusSvg({ size = 14, className = '' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <line x1="12" y1="5" x2="12" y2="19" />
      <line x1="5" y1="12" x2="19" y2="12" />
    </svg>
  );
}

export default function SmartCrossSellBar({ cart = [], onAddToCart }) {
  const [recommendations, setRecommendations] = useState([]);
  const [isLoading, setIsLoading] = useState(false);

  // Extract cart variant/product IDs
  const cartIds = useMemo(() => {
    return cart.map((item) => Number(item.variant_id || item.variantId || item.id)).filter(Boolean);
  }, [cart]);

  useEffect(() => {
    let isCancelled = false;

    async function loadRecommendations() {
      if (cartIds.length === 0) {
        setRecommendations([]);
        return;
      }

      try {
        if (aiApi.getCrossSellRecommendations.isAvailable()) {
          setIsLoading(true);
          const recs = await aiApi.getCrossSellRecommendations({
            cartVariantIds: cartIds,
            limit: 2,
          });
          if (!isCancelled && Array.isArray(recs)) {
            setRecommendations(recs);
          }
        }
      } catch (err) {
        console.debug('[CrossSellBar] Suppressed fetch error:', err);
      } finally {
        if (!isCancelled) setIsLoading(false);
      }
    }

    // Debounce lookup slightly on rapid barcode scans
    const timer = setTimeout(loadRecommendations, 120);
    return () => {
      isCancelled = true;
      clearTimeout(timer);
    };
  }, [cartIds]);

  if (cart.length === 0 || recommendations.length === 0) {
    return null;
  }

  const primaryRec = recommendations[0];

  const handleAdd = () => {
    if (!onAddToCart || !primaryRec) return;
    onAddToCart({
      id: primaryRec.targetVariantId,
      variantId: primaryRec.targetVariantId,
      variant_id: primaryRec.targetVariantId,
      name: primaryRec.name,
      productName: primaryRec.name,
      price: primaryRec.price,
      unitPrice: primaryRec.price,
      barcode: primaryRec.barcode || '',
    });
  };

  return (
    <div className="macos-cross-sell-container" role="region" aria-label="اقتراح ذكي للبيع المتقاطع">
      <div className="macos-cross-sell-card">
        <div className="macos-cross-sell-left">
          <div className="macos-icon-bubble">
            <SparkleSvg size={15} />
          </div>
          <div className="macos-cross-sell-meta">
            <span className="macos-cross-sell-title">{primaryRec.name}</span>
            <div className="macos-cross-sell-sub">
              <span className="macos-confidence-tag">
                {primaryRec.confidencePercent}% ارتباط
              </span>
              <span>{Number(primaryRec.price || 0).toFixed(2)} ج.م</span>
            </div>
          </div>
        </div>

        <button
          type="button"
          className="macos-btn-add"
          onClick={handleAdd}
          title={`إضافة ${primaryRec.name} إلى السلة`}
          aria-label={`إضافة ${primaryRec.name} إلى السلة`}
        >
          <PlusSvg size={13} />
          <span>إضافة</span>
        </button>
      </div>
    </div>
  );
}
