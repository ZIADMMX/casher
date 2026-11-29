const RESTAURANT_MODES = [
  { key: 'takeaway', label: 'سفري' },
  { key: 'dine_in', label: 'صالة' },
  { key: 'delivery', label: 'دليفري' },
];

export function getOrderModeLabel(sectorConfig, mode) {
  const features = sectorConfig?.features || {};
  const modes = features.tableService ? RESTAURANT_MODES : [];
  return modes.find((item) => item.key === mode)?.label || '';
}

/**
 * Segmented control for the sector's order modes: takeaway / dine-in / delivery for
 * restaurants. Renders nothing otherwise.
 */
export default function OrderModeToggle({ sectorConfig, activeOrderMode, onSelectOrderMode }) {
  const features = sectorConfig?.features || {};
  const modes = features.tableService ? RESTAURANT_MODES : null;
  if (!modes) return null;

  return (
    <div
      className="pos-order-modes-toggle"
      role="group"
      aria-label={features.tableService ? 'طريقة استلام الطلب' : 'نوع الخدمة'}
    >
      {modes.map((mode) => {
        const active = activeOrderMode === mode.key;
        return (
          <button
            key={mode.key}
            type="button"
            className={`order-mode-btn${active ? ' active' : ''}`}
            aria-pressed={active}
            onClick={() => onSelectOrderMode?.(mode.key)}
          >
            {mode.label}
          </button>
        );
      })}
    </div>
  );
}
