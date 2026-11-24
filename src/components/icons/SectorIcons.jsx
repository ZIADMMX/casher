// src/components/icons/SectorIcons.jsx
import React from 'react';

/**
 * SectorIcons.jsx
 * أيقونات SVG عالية الدقة ومتناسقة هندسياً لجميع قطاعات النظام (Vector Icons)
 */

export function RetailIcon({ size = 20, className = '' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
      <line x1="3" y1="6" x2="21" y2="6" />
      <path d="M16 10a4 4 0 0 1-8 0" />
    </svg>
  );
}

export function GroceryIcon({ size = 20, className = '' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <circle cx="9" cy="21" r="1" />
      <circle cx="20" cy="21" r="1" />
      <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
    </svg>
  );
}

export function CafeIcon({ size = 20, className = '' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M18 8h1a4 4 0 0 1 0 8h-1" />
      <path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z" />
      <line x1="6" y1="1" x2="6" y2="4" />
      <line x1="10" y1="1" x2="10" y2="4" />
      <line x1="14" y1="1" x2="14" y2="4" />
    </svg>
  );
}

export function MaintenanceIcon({ size = 20, className = '' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M12 5.5C10 3.5 6 3.5 5 7c-.8 3 1 5 1.7 8.2.4 2 .9 5.8 2.3 5.8 1.7 0 1.4-4.8 3-4.8s1.3 4.8 3 4.8c1.4 0 1.9-3.8 2.3-5.8C18 12 19.8 10 19 7c-1-3.5-5-3.5-7-1.5z" />
    </svg>
  );
}

export function GymIcon({ size = 20, className = '' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M18 10h3v4h-3M3 10h3v4H3M9 10h6v4H9z" />
      <path d="M6 14l-3 4M18 14l3 4M6 10L3 6M18 10l3-4" />
    </svg>
  );
}

export function SalonIcon({ size = 20, className = '' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <circle cx="6" cy="6" r="3" />
      <circle cx="6" cy="18" r="3" />
      <line x1="20" y1="4" x2="8.12" y2="15.88" />
      <line x1="14.47" y1="14.48" x2="20" y2="20" />
      <line x1="8.12" y1="8.12" x2="12" y2="12" />
    </svg>
  );
}

export function LawFirmIcon({ size = 20, className = '' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M12 3v18" />
      <path d="M4 7h16" />
      <path d="M4 7l3 7h-6l3-7z" />
      <path d="M20 7l3 7h-6l3-7z" />
      <path d="M9 21h6" />
    </svg>
  );
}

export function CustomSectorIcon({ size = 20, className = '' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <rect x="3" y="3" width="18" height="18" rx="3" />
      <path d="M12 8v8M8 12h8" />
    </svg>
  );
}

export function CartBagIcon({ size = 20, className = '' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <circle cx="9" cy="21" r="1" />
      <circle cx="20" cy="21" r="1" />
      <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
    </svg>
  );
}

export function getSectorSvgIcon(sectorKey, { size = 20, className = '' } = {}) {
  switch (sectorKey) {
    case 'retail': return <RetailIcon size={size} className={className} />;
    case 'grocery': return <GroceryIcon size={size} className={className} />;
    case 'cafe_restaurant': return <CafeIcon size={size} className={className} />;
    case 'maintenance': return <MaintenanceIcon size={size} className={className} />;
    case 'auto_workshop':
    case 'subscriptions_gym': return <GymIcon size={size} className={className} />;
    case 'salon_barbershop': return <SalonIcon size={size} className={className} />;
    case 'law_firm': return <LawFirmIcon size={size} className={className} />;
    default: return <CustomSectorIcon size={size} className={className} />;
  }
}
